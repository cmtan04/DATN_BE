import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { IsolationLevel, Transactional } from 'typeorm-transactional';
import { NotificationType } from '@/assets/enum/notification.enum';
import {
  BookingStatus,
  NoShowState,
  PaymentStatus,
} from '@/assets/enum/payment.enum';
import type { NoShowDecisionDto } from '@/dtos/booking-closure.dto';
import { TBBooking } from '@/entities/booking.entity';
import { TBLocation } from '@/entities/location/location.entity';
import {
  canReportNoShow,
  CLOSURE_GRACE_MS,
  completedNotice,
  guestDeadline,
  STAY_END,
  stayEndOf,
} from '@/utils/booking-closure.util';
import { errorName } from '@/utils/db-error.util';
import { formatVnTime } from '@/utils/date.util';
import { getSupportZalo } from '@/utils/support.util';
import { BookingService } from './booking.service';
import { BookingProcessService } from './bookingProcess.service';
import { NotificationWriter } from './notification-writer.service';
import { PaymentService } from './payment.service';
import { TransactionEmailService } from './transaction-email.service';

const PAGE = 200;

/**
 * Ends bookings nobody ended. An owner gets a share of the deposit only after
 * reporting the no-show and only once the guest had 24 hours to disagree.
 *
 * Every write locks the booking in its first query under READ COMMITTED.
 */
@Injectable()
export class BookingClosureService {
  private readonly logger = new Logger(BookingClosureService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly bookings: BookingService,
    private readonly bookingProcess: BookingProcessService,
    private readonly payments: PaymentService,
    private readonly notifications: NotificationWriter,
    private readonly emails: TransactionEmailService,
  ) {}

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async reportNoShow(ownerId: number, bookingCode: string) {
    const booking = await this.lockByCode(bookingCode);
    const location = booking && (await this.findLocation(booking));
    if (!booking || location?.ownerId !== ownerId)
      throw new NotFoundException('Không tìm thấy đơn đặt phòng');
    if (!canReportNoShow(booking))
      throw new ConflictException(
        'Chỉ báo được khách không đến trong 24 giờ sau giờ trả phòng, khi khách chưa nhận phòng',
      );
    await this.markNoShow(booking, location.name, ownerId);
    return {
      bookingCode: booking.bookingCode,
      status: booking.status,
      noShowState: booking.noShowState,
      guestDeadline: guestDeadline(booking),
    };
  }

  /** Accepted after the deadline too, as long as nothing was settled yet. */
  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async claimArrival(userId: number, bookingCode: string, note: string) {
    const booking = await this.lockByCode(bookingCode);
    if (!booking || booking.userId !== userId)
      throw new NotFoundException('Không tìm thấy đơn đặt phòng');
    if (booking.noShowState !== NoShowState.WAITING_GUEST) {
      const zalo = getSupportZalo();
      throw new ConflictException(
        'Đơn này không còn chờ bạn phản hồi' +
          (zalo ? `. Vui lòng liên hệ hỗ trợ qua Zalo: ${zalo}` : ''),
      );
    }
    booking.noShowState = NoShowState.DISPUTED;
    booking.arrivalNote = note;
    await this.dataSource.manager.save(booking);

    const admins = await this.notifications.activeAdminIds();
    await this.notifications.stage(
      admins.map((adminId) => ({
        userId: adminId,
        type: NotificationType.NO_SHOW_DISPUTED,
        audience: 'cms',
        eventKey: `booking:${booking.id}:no-show-disputed`,
        title: 'Khách báo đã đến ở',
        message: `Đơn ${booking.bookingCode} bị ghi nhận là khách không đến nhưng khách báo đã đến. Vui lòng xem và kết luận.`,
      })),
    );
    return {
      bookingCode: booking.bookingCode,
      status: booking.status,
      noShowState: booking.noShowState,
    };
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async decide(
    id: number,
    adminId: number,
    { guestStayed, note }: NoShowDecisionDto,
  ) {
    const booking = await this.bookings.lockBooking(id);
    if (!booking) throw new NotFoundException('Không tìm thấy đơn đặt phòng');
    if (booking.noShowState !== NoShowState.DISPUTED)
      throw new ConflictException('Đơn này không có tranh chấp cần kết luận');
    booking.noShowDecidedBy = adminId;
    booking.noShowDecisionNote = note;
    const location = await this.findLocation(booking);
    if (guestStayed) {
      booking.noShowState = null;
      await this.complete(booking, location?.name ?? '');
    } else await this.settle(booking);

    const verdict = guestStayed ? 'khách đã đến ở' : 'khách không đến';
    for (const userId of new Set([booking.userId, location?.ownerId]))
      if (userId)
        await this.notifications.stage(
          [
            {
              userId,
              type: NotificationType.NO_SHOW_DECIDED,
              audience: userId === booking.userId ? 'client' : 'cms',
              eventKey: `booking:${booking.id}:no-show-decided`,
              title: 'Đã có kết luận về đơn đặt phòng',
              message: `Quản trị viên kết luận ${verdict} với đơn ${booking.bookingCode}. Lý do: ${note}`,
              bookingCode:
                userId === booking.userId ? booking.bookingCode : null,
            },
          ],
          userId,
        );
    return {
      id: booking.id,
      status: booking.status,
      noShowState: booking.noShowState,
    };
  }

  // ─── Every minute ──────────────────────────────

  public async closeDueBookings(): Promise<void> {
    const due = new Date(Date.now() - CLOSURE_GRACE_MS);
    let lastId = 0;
    for (;;) {
      const page = await this.dataSource.manager
        .createQueryBuilder(TBBooking, 'b')
        .select('b.id')
        .where('b.id > :lastId', { lastId })
        .andWhere(
          `((b.status IN (:...open) AND ${STAY_END} <= :due)
            OR (b.status = :noShow AND b.noShowState = :waiting AND b.noShowAt <= :due))`,
          {
            open: [BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN],
            noShow: BookingStatus.NO_SHOW,
            waiting: NoShowState.WAITING_GUEST,
            due,
          },
        )
        .orderBy('b.id')
        .take(PAGE)
        .getMany();
      for (const { id } of page)
        try {
          await this.closeOne(id, due);
        } catch (error) {
          this.logger.error(
            `Could not close booking ${id}: ${errorName(error)}`,
          );
        }
      if (page.length < PAGE) return;
      lastId = page[page.length - 1].id;
    }
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  private async closeOne(id: number, due: Date): Promise<void> {
    const booking = await this.bookings.lockBooking(id);
    if (!booking) return;
    // Another server or a person may have been faster than this lock.
    if (booking.noShowState === NoShowState.WAITING_GUEST) {
      if (booking.noShowAt && booking.noShowAt <= due)
        await this.settle(booking);
      return;
    }
    if (stayEndOf(booking) > due) return;
    const locationName = async () =>
      (await this.findLocation(booking))?.name ?? '';
    if (booking.status === BookingStatus.CONFIRMED)
      await this.markNoShow(booking, await locationName(), null);
    else if (booking.status === BookingStatus.CHECKED_IN)
      await this.complete(booking, await locationName());
  }

  // ─── Transitions; the caller holds the booking lock ──────────────────────

  private async markNoShow(
    booking: TBBooking,
    locationName: string,
    ownerId: number | null,
  ): Promise<void> {
    booking.status = BookingStatus.NO_SHOW;
    booking.noShowState = NoShowState.WAITING_GUEST;
    booking.noShowAt = new Date();
    booking.noShowBy = ownerId;
    await this.dataSource.manager.save(booking);

    const title = 'Đơn được ghi nhận là khách không đến';
    const message =
      `${ownerId ? 'Chủ cơ sở báo' : 'Hệ thống ghi nhận'} bạn không đến ở ${locationName} (đơn ${booking.bookingCode}). ` +
      `Nếu bạn đã đến, vui lòng mở lịch sử đặt phòng và chọn "Tôi đã đến" trước ${formatVnTime(guestDeadline(booking)!)}.`;
    await this.notifications.stage(
      [
        {
          userId: booking.userId,
          type: NotificationType.BOOKING_NO_SHOW,
          audience: 'client',
          eventKey: `booking:${booking.id}:no-show`,
          title,
          message,
          bookingCode: booking.bookingCode,
        },
      ],
      booking.userId,
    );
    // Not for automatic ones: the first run closes every old booking at once.
    if (ownerId)
      this.emails.stage({
        userId: booking.userId,
        subject: `[StayHub] ${title}`,
        lines: [message],
      });
  }

  private async settle(booking: TBBooking): Promise<void> {
    booking.noShowState = NoShowState.CLOSED;
    await this.dataSource.manager.save(booking);
    if (!booking.noShowBy) return;
    const [paid] = await this.payments.findPayments({
      bookingId: booking.id,
      status: PaymentStatus.PAID,
    });
    if (paid)
      await this.bookingProcess.createOwnerPayout(
        booking,
        Number(paid.amount),
        true,
      );
  }

  private async complete(
    booking: TBBooking,
    locationName: string,
  ): Promise<void> {
    booking.status = BookingStatus.COMPLETED;
    // Not now: revenue belongs to the day the guest was to leave.
    booking.checkedOutAt = stayEndOf(booking);
    await this.dataSource.manager.save(booking);
    await this.notifications.stage(
      [completedNotice(booking, locationName)],
      booking.userId,
    );
  }

  private lockByCode(code: string): Promise<TBBooking | null> {
    return this.dataSource.manager.findOne(TBBooking, {
      where: { bookingCode: code.trim().toUpperCase() },
      lock: { mode: 'pessimistic_write' },
    });
  }

  private findLocation({ locationId }: TBBooking): Promise<TBLocation | null> {
    return this.dataSource.manager.findOne(TBLocation, {
      select: { id: true, ownerId: true, name: true },
      where: { id: locationId },
      withDeleted: true,
    });
  }
}
