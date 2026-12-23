import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DataSource, In } from 'typeorm';
import {
  IsolationLevel,
  runOnTransactionCommit,
  Transactional,
} from 'typeorm-transactional';
import { UnlockRequestStatus } from '@/assets/enum/location.enum';
import { NotificationType } from '@/assets/enum/notification.enum';
import {
  BookingStatus,
  NoShowState,
  PayoutStatus,
} from '@/assets/enum/payment.enum';
import {
  OwnerApplicationStatus,
  OwnerRequestStatus,
  UserRole,
} from '@/assets/enum/user.enum';
import {
  OwnerRevocationPreviewDto,
  PayoutTotalsDto,
  RevokeOwnerResponseDto,
} from '@/dtos/admin/owner.dto';
import { TBBooking } from '@/entities/booking.entity';
import { TBLocation } from '@/entities/location/location.entity';
import { TBLocationUnlockRequest } from '@/entities/location/location_unlock_request.entity';
import { TBOwnerBankAccount } from '@/entities/owner_bank_account.entity';
import { TBOwnerPayout } from '@/entities/owner_payout.entity';
import { TBOwnerApplication } from '@/entities/user/owner_application.entity';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { NotificationWriter } from '@/services/notification-writer.service';

/**
 * Turns an owner back into a customer.
 *
 * Locks the user, then the places by id. createBooking locks the place first,
 * so a booking is either counted here or finds the place closed.
 */
@Injectable()
export class OwnerRevocationService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly notifications: NotificationWriter,
    private readonly events: EventEmitter2,
  ) {}

  public async preview(userId: number): Promise<OwnerRevocationPreviewDto> {
    const user = await this.dataSource.manager.findOneBy(TBUserDefault, {
      id: userId,
    });
    this.assertOwner(user);
    return this.check(userId);
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async revoke(
    userId: number,
    reason: string,
    adminId: number,
  ): Promise<RevokeOwnerResponseDto> {
    const manager = this.dataSource.manager;
    const user = await manager.findOne(TBUserDefault, {
      where: { id: userId },
      lock: { mode: 'pessimistic_write' },
    });
    this.assertOwner(user);

    // Read first: locking by ownerId, which has no index, would also wait for
    // the places of other owners.
    const places = await manager.find(TBLocation, {
      select: { id: true },
      where: { ownerId: userId },
    });
    const placeIds = places.map(({ id }) => id);
    if (placeIds.length)
      await manager.find(TBLocation, {
        select: { id: true },
        where: { id: In(placeIds) },
        order: { id: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });

    const blockers = await this.check(userId);
    if (!blockers.canRevoke)
      throw new ConflictException({
        statusCode: 409,
        error: 'Conflict',
        message: this.explain(blockers),
        blockers,
      });

    const now = new Date();
    const tokenVersion = (user.tokenVersion ?? 0) + 1;
    await manager.update(TBUserDefault, userId, {
      userRole: UserRole.USER,
      ownerRequestStatus: OwnerRequestStatus.NONE,
      isApplyingForOwner: false,
      tokenVersion,
    });
    await manager.update(
      TBOwnerApplication,
      { userId, status: OwnerApplicationStatus.APPROVED },
      {
        status: OwnerApplicationStatus.REVOKED,
        rejectReason: reason,
        reviewedBy: adminId,
        reviewedAt: now,
      },
    );
    if (placeIds.length) {
      await manager.update(TBLocation, placeIds, { isActive: false });
      await manager.update(
        TBLocationUnlockRequest,
        { locationId: In(placeIds), status: UnlockRequestStatus.PENDING },
        {
          status: UnlockRequestStatus.REJECTED,
          rejectReason: 'Vai trò Chủ cơ sở đã bị gỡ.',
          decidedBy: adminId,
          decidedAt: now,
        },
      );
    }

    const owed = blockers.payoutsWithoutAccount.amount;
    await this.notifications.stage(
      [
        {
          userId,
          type: NotificationType.OWNER_APPLICATION_DECIDED,
          audience: 'client',
          eventKey: `owner-role:${userId}:revoked:${tokenVersion}`,
          title: 'Vai trò Chủ cơ sở đã bị gỡ',
          message:
            `Bạn không còn là Chủ cơ sở. Lý do: ${reason}` +
            (owed
              ? `\nBạn còn ${owed} VND chưa nhận vì chưa khai báo tài khoản ngân hàng. Vui lòng liên hệ quản trị viên.`
              : ''),
        },
      ],
      userId,
    );
    runOnTransactionCommit(() => {
      this.events.emit('session.revoked', { userId });
    });
    return {
      id: userId,
      userRole: UserRole.USER,
      hiddenLocations: blockers.activeLocations,
    };
  }

  private assertOwner(
    user: TBUserDefault | null,
  ): asserts user is TBUserDefault {
    if (!user) throw new NotFoundException('Không tìm thấy tài khoản');
    if (Number(user.userRole) !== Number(UserRole.OWNER))
      throw new BadRequestException('Tài khoản này không phải Chủ cơ sở');
  }

  /**
   * Bookings before payouts, one after the other: cancelling closes a booking
   * and creates its payout at once, so the reverse order could miss both.
   */
  private async check(userId: number): Promise<OwnerRevocationPreviewDto> {
    const manager = this.dataSource.manager;
    const openBookings = await manager
      .createQueryBuilder(TBBooking, 'b')
      // Not a join: that would leave out the bookings of deleted places.
      .where(
        'b.locationId IN (SELECT l.id FROM tb_location l WHERE l.ownerId = :userId)',
        { userId },
      )
      .andWhere(
        `(b.status IN (:...open)
          OR (b.status = :noShow AND NOT (b.noShowState <=> :closed)))`,
        {
          open: [
            BookingStatus.CREATED,
            BookingStatus.PENDING_PAYMENT,
            BookingStatus.CONFIRMED,
            BookingStatus.CHECKED_IN,
          ],
          noShow: BookingStatus.NO_SHOW,
          closed: NoShowState.CLOSED,
        },
      )
      .getCount();

    const payouts = await manager.find(TBOwnerPayout, {
      select: { id: true, amount: true, status: true },
      where: {
        ownerId: userId,
        status: In([
          PayoutStatus.PENDING,
          PayoutStatus.FAILED,
          PayoutStatus.PROCESSING,
        ]),
      },
    });
    const hasAccount = await manager.existsBy(TBOwnerBankAccount, {
      ownerId: userId,
    });
    const total = (rows: TBOwnerPayout[]): PayoutTotalsDto => ({
      count: rows.length,
      amount: rows.reduce((sum, { amount }) => sum + amount, 0),
    });
    const running = payouts.filter(
      ({ status }) => status === PayoutStatus.PROCESSING,
    );
    const unpaid = payouts.filter(
      ({ status }) => status !== PayoutStatus.PROCESSING,
    );
    const payable = hasAccount ? unpaid : [];
    return {
      canRevoke: !openBookings && !running.length && !payable.length,
      openBookings,
      processingPayouts: total(running),
      payablePayouts: total(payable),
      payoutsWithoutAccount: total(hasAccount ? [] : unpaid),
      activeLocations: await manager.countBy(TBLocation, {
        ownerId: userId,
        isActive: true,
      }),
    };
  }

  private explain({
    openBookings,
    processingPayouts,
    payablePayouts,
  }: OwnerRevocationPreviewDto): string {
    const left = [
      openBookings && `${openBookings} đơn chưa kết thúc`,
      processingPayouts.count &&
        `${processingPayouts.count} khoản chi trả đang chuyển`,
      payablePayouts.count && `${payablePayouts.count} khoản chi trả chưa trả`,
    ].filter(Boolean);
    return `Chưa thể gỡ vai trò: còn ${left.join(', ')}.`;
  }
}
