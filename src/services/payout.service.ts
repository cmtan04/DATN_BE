import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { DataSource, In } from 'typeorm';
import { IsolationLevel, Transactional } from 'typeorm-transactional';
import { NotificationType } from '@/assets/enum/notification.enum';
import {
  BankTransferKind,
  BankTransferStatus,
  BookingStatus,
  PayoutStatus,
} from '@/assets/enum/payment.enum';
import {
  ConfirmPayoutDto,
  PayoutsQueryDto,
  ReleasePayoutDto,
  SetBankAccountDto,
} from '@/dtos/payout.dto';
import { TBBankTransfer } from '@/entities/bank_transfer.entity';
import { TBBooking } from '@/entities/booking.entity';
import { TBLocation } from '@/entities/location/location.entity';
import { TBOwnerBankAccount } from '@/entities/owner_bank_account.entity';
import {
  PayoutHistoryEntry,
  TBOwnerPayout,
} from '@/entities/owner_payout.entity';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBUserProfile } from '@/entities/user/user_profile.entity';
import { NotificationWriter } from '@/services/notification-writer.service';
import { TransactionEmailService } from '@/services/transaction-email.service';
import {
  fingerprintOf,
  isAutomatic,
  latestTransfers,
  lockKeyOf,
  maskAccount as mask,
  mayActFor,
} from '@/utils/bank-transfer.util';
import {
  noShowBookingIds,
  ownerNoShowStats,
} from '@/utils/booking-closure.util';
import { isDuplicateKey } from '@/utils/db-error.util';
import { assertIsOwner } from '@/utils/owner.util';
import { getBankNameByBin } from '@/utils/vietqr-bank.util';

type BankFields = Pick<
  TBOwnerBankAccount,
  'bankBin' | 'accountNumber' | 'accountHolder'
>;

const sameAccount = (
  a: { [K in keyof BankFields]: string | null },
  b: BankFields | null,
): boolean =>
  b !== null &&
  a.bankBin === b.bankBin &&
  a.accountNumber === b.accountNumber &&
  a.accountHolder === b.accountHolder;

/**
 * Pays owners their share of late-cancellation fees.
 *
 * claim() copies the owner's bank account into the payout BEFORE any money
 * moves; the admin transfers to that copy. A later account change therefore
 * never alters where a running transfer is recorded as going. Claims do not
 * expire: only the admin knows whether the money already left the bank.
 *
 * Every write below locks its row in the first query under READ COMMITTED.
 * claim() locks payout then account; an account change locks the user, whom
 * claim() never locks, then the account, so the two cannot deadlock.
 */
@Injectable()
export class PayoutService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly notifications: NotificationWriter,
    private readonly emails: TransactionEmailService,
  ) {}

  // ─── Owner ──────────────────────────────

  public async getBankAccount(ownerId: number) {
    const account = await this.dataSource.manager.findOne(TBOwnerBankAccount, {
      where: { ownerId },
    });
    return account && this.toBankView(account);
  }

  public async setBankAccount(ownerId: number, dto: SetBankAccountDto) {
    // bcrypt is slow, so it runs before any lock is taken.
    const user = await this.dataSource.manager.findOne(TBUserDefault, {
      select: { id: true, password: true },
      where: { id: ownerId },
    });
    if (!user || !(await bcrypt.compare(dto.currentPassword, user.password)))
      throw new ForbiddenException('Mật khẩu hiện tại không đúng');
    return this.saveBankAccount(ownerId, {
      bankBin: dto.bankBin,
      accountNumber: dto.accountNumber,
      accountHolder: dto.accountHolder,
    });
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  private async saveBankAccount(ownerId: number, next: BankFields) {
    const manager = this.dataSource.manager;
    // Removing the role depends on whether an account exists, so take turns.
    await assertIsOwner(manager, ownerId, { lock: true });
    const current = await manager.findOne(TBOwnerBankAccount, {
      where: { ownerId },
      lock: { mode: 'pessimistic_write' },
    });
    const changedAt = new Date();
    const changed = !current || !sameAccount(current, next);
    if (!current) {
      try {
        await manager.insert(TBOwnerBankAccount, {
          ownerId,
          ...next,
          changedAt,
        });
      } catch (error) {
        if (!isDuplicateKey(error)) throw error;
        throw new ConflictException(
          'Tài khoản vừa được khai báo ở nơi khác. Vui lòng tải lại trang.',
        );
      }
    } else if (changed) {
      await manager.update(
        TBOwnerBankAccount,
        { id: current.id },
        { ...next, changedAt },
      );
    }

    const processing = await manager.find(TBOwnerPayout, {
      where: { ownerId, status: PayoutStatus.PROCESSING },
    });
    // Counts only transfers that still go to a different account.
    const elsewhere = processing.filter((payout) => !sameAccount(payout, next));
    if (changed) await this.announceChange(ownerId, next, changedAt, elsewhere);

    return {
      ...this.toBankView({
        ...next,
        changedAt: changed ? changedAt : current.changedAt,
      }),
      processingPayouts: elsewhere.length,
    };
  }

  private async announceChange(
    ownerId: number,
    next: BankFields,
    changedAt: Date,
    elsewhere: TBOwnerPayout[],
  ): Promise<void> {
    const account = `${getBankNameByBin(next.bankBin)} ${mask(next.accountNumber)}`;
    const note = elsewhere.length
      ? ` ${elsewhere.length} khoản đang chuyển vẫn theo tài khoản cũ.`
      : '';
    await this.notifications.stage(
      [
        {
          userId: ownerId,
          type: NotificationType.BANK_ACCOUNT_CHANGED,
          audience: 'cms',
          eventKey: `bank-account:${ownerId}:${changedAt.getTime()}`,
          title: 'Tài khoản nhận tiền đã thay đổi',
          message: `Tài khoản nhận tiền mới: ${account}.${note}`,
        },
      ],
      ownerId,
    );
    this.emails.stage({
      userId: ownerId,
      subject: '[StayHub] Tài khoản nhận tiền đã thay đổi',
      lines: [
        `Tài khoản nhận tiền của bạn vừa được đổi thành: ${account}.${note}`,
        'Nếu không phải bạn thực hiện, hãy đổi mật khẩu và liên hệ quản trị viên ngay.',
      ],
    });
    // An automatic transfer cannot be taken back, so there is nothing to tell.
    const transfers = await latestTransfers(
      this.dataSource.manager,
      BankTransferKind.OWNER_PAYOUT,
      elsewhere.map(({ id }) => id),
    );
    for (const payout of elsewhere) {
      if (!payout.claimedBy || isAutomatic(transfers.get(payout.id))) continue;
      await this.notifications.stage(
        [
          {
            userId: payout.claimedBy,
            type: NotificationType.BANK_ACCOUNT_CHANGED,
            audience: 'cms',
            eventKey: `payout:${payout.id}:v${payout.claimVersion}:bank-changed:${changedAt.getTime()}`,
            title: 'Chủ cơ sở vừa đổi tài khoản nhận tiền',
            message:
              `Khoản chi trả #${payout.id} đang chuyển theo tài khoản cũ. ` +
              'Nếu đã chuyển tiền, hãy xác nhận bình thường. ' +
              'Nếu chưa chuyển, hãy trả khoản về hàng chờ rồi bắt đầu lại.',
          },
        ],
        payout.claimedBy,
      );
    }
  }

  public async getOwnerPayouts(ownerId: number, query: PayoutsQueryDto) {
    if (query.status === PayoutStatus.FAILED)
      throw new BadRequestException('Trạng thái không hợp lệ');
    const { rows, meta } = await this.findPayouts(query, ownerId);
    const sums = await this.dataSource
      .getRepository(TBOwnerPayout)
      .createQueryBuilder('p')
      .select('p.status', 'status')
      .addSelect('SUM(p.amount)', 'amount')
      .where('p.ownerId = :ownerId', { ownerId })
      .groupBy('p.status')
      .getRawMany<{ status: PayoutStatus; amount: string }>();
    const sum = (status: PayoutStatus) =>
      Number(sums.find((row) => row.status === status)?.amount ?? 0);
    return {
      data: rows.map(({ payout, bookingCode, locationName }) => ({
        id: payout.id,
        bookingCode,
        locationName,
        amount: payout.amount,
        // A failed attempt is the admin's to fix; the owner is still waiting.
        status:
          payout.status === PayoutStatus.FAILED
            ? PayoutStatus.PENDING
            : payout.status,
        accountNumberMasked: payout.accountNumber && mask(payout.accountNumber),
        transferReference: payout.transferReference,
        paidAt: payout.paidAt,
        createdAt: payout.createdAt,
      })),
      meta,
      summary: {
        pendingAmount: sum(PayoutStatus.PENDING) + sum(PayoutStatus.FAILED),
        processingAmount: sum(PayoutStatus.PROCESSING),
        paidAmount: sum(PayoutStatus.PAID),
      },
    };
  }

  // ─── Admin ──────────────────────────────

  public async getAdminPayouts(query: PayoutsQueryDto) {
    const { rows, meta } = await this.findPayouts(query);
    return { data: rows.map((row) => this.toAdminRow(row)), meta };
  }

  public async getAdminPayout(id: number, adminId: number) {
    const { rows } = await this.findPayouts({}, undefined, id);
    if (!rows.length)
      throw new NotFoundException('Không tìm thấy khoản chi trả');
    const { payout } = rows[0];
    const visible =
      payout.status === PayoutStatus.PAID ||
      (payout.status === PayoutStatus.PROCESSING &&
        (await this.mayHandle(payout, adminId)));
    return {
      ...this.toAdminRow(rows[0]),
      bank:
        visible && payout.bankBin
          ? {
              bankBin: payout.bankBin,
              bankName: getBankNameByBin(payout.bankBin),
              accountNumber: payout.accountNumber,
              accountHolder: payout.accountHolder,
            }
          : null,
      history: await this.toHistoryView(payout.history),
    };
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async claim(id: number, adminId: number) {
    const payout = await this.lockPayout(id);
    await this.assertNotAutomatic(id);
    // A repeated click or a lost response: same claim, no new version.
    const resumed =
      payout.status === PayoutStatus.PROCESSING && payout.claimedBy === adminId;
    if (!resumed) {
      if (![PayoutStatus.PENDING, PayoutStatus.FAILED].includes(payout.status))
        throw new ConflictException(
          payout.status === PayoutStatus.PAID
            ? 'Khoản này đã được chuyển'
            : 'Khoản này đang được quản trị viên khác xử lý',
        );
      const account = await this.dataSource.manager.findOne(
        TBOwnerBankAccount,
        {
          where: { ownerId: payout.ownerId },
          lock: { mode: 'pessimistic_write' },
        },
      );
      if (!account)
        throw new ConflictException('Chủ cơ sở chưa khai báo tài khoản');
      await this.startTransfer(payout, account, adminId);
    }
    return { ...(await this.getAdminPayout(id, adminId)), resumed };
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async confirm(id: number, adminId: number, dto: ConfirmPayoutDto) {
    const payout = await this.lockPayout(id);
    const alreadyDone =
      payout.status === PayoutStatus.PAID &&
      payout.paidBy === adminId &&
      payout.claimVersion === dto.claimVersion &&
      payout.transferReference === dto.transferReference;
    if (alreadyDone) return this.getAdminPayout(id, adminId);

    await this.assertNotAutomatic(id);
    await this.assertCurrentClaim(payout, adminId, dto.claimVersion);
    await this.settle(payout, adminId, dto.transferReference);
    return this.getAdminPayout(id, adminId);
  }

  private async settle(
    payout: TBOwnerPayout,
    adminId: number,
    transferReference: string,
  ): Promise<void> {
    payout.status = PayoutStatus.PAID;
    payout.transferReference = transferReference;
    payout.paidBy = adminId;
    payout.paidAt = new Date();
    this.addHistory(payout, 'CONFIRM', adminId, payout.paidAt);
    try {
      await this.dataSource.manager.save(payout);
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      throw new ConflictException(
        'Mã giao dịch này đã được dùng cho một khoản khác',
      );
    }
    const noShow = await noShowBookingIds(this.dataSource.manager, [
      payout.bookingId,
    ]);
    await this.notifications.stage(
      [
        {
          userId: payout.ownerId,
          type: NotificationType.OWNER_PAYOUT,
          audience: 'cms',
          eventKey: `payout:${payout.id}:paid`,
          title: noShow.size
            ? 'Đã chuyển phần cọc khách không đến của bạn'
            : 'Đã chuyển phần phí hủy của bạn',
          message:
            `${payout.amount} VND đã được chuyển tới ` +
            `${getBankNameByBin(payout.bankBin ?? undefined)} ${mask(payout.accountNumber ?? '')}. ` +
            `Mã giao dịch: ${payout.transferReference}.`,
        },
      ],
      payout.ownerId,
    );
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async release(id: number, adminId: number, dto: ReleasePayoutDto) {
    const payout = await this.lockPayout(id);
    await this.assertNotAutomatic(id);
    await this.assertCurrentClaim(payout, adminId, dto.claimVersion);
    // A payout that failed before must not slip back into approve-all.
    const failedBefore = await this.dataSource.manager.exists(TBBankTransfer, {
      where: {
        kind: BankTransferKind.OWNER_PAYOUT,
        sourceId: id,
        status: BankTransferStatus.FAILED,
      },
    });
    await this.backToQueue(
      payout,
      failedBefore ? PayoutStatus.FAILED : PayoutStatus.PENDING,
      adminId,
      dto.reason,
    );
    return this.getAdminPayout(id, adminId);
  }

  // ─── Called by BankTransferService, inside its transaction ───────────────

  /** The payout row is locked by the caller. */
  public async startTransfer(
    payout: TBOwnerPayout,
    account: BankFields,
    adminId: number,
  ): Promise<void> {
    payout.status = PayoutStatus.PROCESSING;
    payout.claimVersion += 1;
    payout.claimedBy = adminId;
    payout.claimedAt = new Date();
    payout.bankBin = account.bankBin;
    payout.accountNumber = account.accountNumber;
    payout.accountHolder = account.accountHolder;
    this.addHistory(payout, 'CLAIM', adminId, payout.claimedAt);
    await this.dataSource.manager.save(payout);
  }

  public async completeTransfer(
    id: number,
    adminId: number,
    transferReference: string,
  ): Promise<void> {
    await this.settle(await this.lockRunning(id), adminId, transferReference);
  }

  public async failTransfer(
    id: number,
    adminId: number,
    reason: string,
  ): Promise<void> {
    await this.backToQueue(
      await this.lockRunning(id),
      PayoutStatus.FAILED,
      adminId,
      reason,
    );
  }

  private async lockRunning(id: number): Promise<TBOwnerPayout> {
    const payout = await this.lockPayout(id);
    if (payout.status !== PayoutStatus.PROCESSING)
      throw new ConflictException('Khoản này không ở trạng thái đang chuyển');
    return payout;
  }

  private async backToQueue(
    payout: TBOwnerPayout,
    status: PayoutStatus.PENDING | PayoutStatus.FAILED,
    adminId: number,
    reason: string,
  ): Promise<void> {
    // Recorded before the copy is cleared, so the next admin can see it.
    this.addHistory(payout, 'RELEASE', adminId, new Date(), reason);
    payout.status = status;
    payout.claimedBy = null;
    payout.claimedAt = null;
    payout.bankBin = null;
    payout.accountNumber = null;
    payout.accountHolder = null;
    await this.dataSource.manager.save(payout);
  }

  // ─── Helpers ──────────────────────────────

  private async assertNotAutomatic(id: number): Promise<void> {
    const lockKey = lockKeyOf(BankTransferKind.OWNER_PAYOUT, id);
    if (
      await this.dataSource.manager.exists(TBBankTransfer, {
        where: { lockKey },
      })
    )
      throw new ConflictException(
        'Khoản này đang được hoặc đã được chuyển tự động',
      );
  }

  public async lockPayout(id: number): Promise<TBOwnerPayout> {
    const payout = await this.dataSource.manager.findOne(TBOwnerPayout, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!payout) throw new NotFoundException('Không tìm thấy khoản chi trả');
    return payout;
  }

  private async assertCurrentClaim(
    payout: TBOwnerPayout,
    adminId: number,
    claimVersion: number,
  ): Promise<void> {
    if (payout.status !== PayoutStatus.PROCESSING)
      throw new ConflictException('Khoản này không ở trạng thái đang chuyển');
    if (!(await this.mayHandle(payout, adminId)))
      throw new ForbiddenException(
        'Khoản này đang được quản trị viên khác xử lý',
      );
    if (payout.claimVersion !== claimVersion)
      throw new ConflictException(
        'Màn hình đã cũ: khoản này đã được bắt đầu lại. Vui lòng tải lại.',
      );
  }

  /** The claimer, or anyone once the claimer can no longer act. */
  private async mayHandle(
    payout: TBOwnerPayout,
    adminId: number,
  ): Promise<boolean> {
    return mayActFor(this.dataSource.manager, payout.claimedBy, adminId);
  }

  private addHistory(
    payout: TBOwnerPayout,
    action: PayoutHistoryEntry['action'],
    adminId: number,
    at: Date,
    reason: string | null = null,
  ): void {
    payout.history = [
      ...payout.history,
      {
        action,
        claimVersion: payout.claimVersion,
        adminId,
        at: at.toISOString(),
        bankBin: payout.bankBin,
        accountNumber: payout.accountNumber,
        accountHolder: payout.accountHolder,
        reason,
      },
    ];
  }

  private toBankView(
    account: BankFields & Pick<TBOwnerBankAccount, 'changedAt'>,
  ) {
    return {
      bankBin: account.bankBin,
      bankName: getBankNameByBin(account.bankBin),
      accountNumberMasked: mask(account.accountNumber),
      accountHolder: account.accountHolder,
      changedAt: account.changedAt,
    };
  }

  private async toHistoryView(history: PayoutHistoryEntry[]) {
    const names = await this.findNames(history.map(({ adminId }) => adminId));
    return history.map(({ bankBin, accountNumber, ...entry }) => ({
      ...entry,
      adminName: names.get(entry.adminId)?.name ?? null,
      bankName: bankBin && getBankNameByBin(bankBin),
      accountNumberMasked: accountNumber && mask(accountNumber),
    }));
  }

  private async findNames(ids: number[]) {
    if (!ids.length) return new Map<number, { name: string; email: string }>();
    const users = await this.dataSource
      .getRepository(TBUserDefault)
      .createQueryBuilder('u')
      .withDeleted()
      .leftJoin(TBUserProfile, 'up', 'up.id = u.userProfileId')
      .select('u.id', 'id')
      .addSelect('u.email', 'email')
      .addSelect('up.fullName', 'name')
      .where('u.id IN (:...ids)', { ids })
      .getRawMany<{ id: number; email: string; name: string | null }>();
    return new Map(
      users.map(({ id, email, name }) => [id, { name: name ?? email, email }]),
    );
  }

  private async findPayouts(
    query: PayoutsQueryDto,
    ownerId?: number,
    id?: number,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const manager = this.dataSource.manager;
    const [payouts, total] = await manager.findAndCount(TBOwnerPayout, {
      where: {
        id,
        ownerId,
        status:
          ownerId && query.status === PayoutStatus.PENDING
            ? In([PayoutStatus.PENDING, PayoutStatus.FAILED])
            : query.status,
      },
      order: { createdAt: 'DESC', id: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    const bookings = await manager.find(TBBooking, {
      select: {
        id: true,
        bookingCode: true,
        locationId: true,
        status: true,
        arrivalNote: true,
      },
      where: { id: In(payouts.map(({ bookingId }) => bookingId)) },
      withDeleted: true,
    });
    const locations = await manager.find(TBLocation, {
      select: { id: true, name: true },
      where: { id: In(bookings.map(({ locationId }) => locationId)) },
      withDeleted: true,
    });
    const ownerIds = payouts.map((payout) => payout.ownerId);
    const accounts = await manager.find(TBOwnerBankAccount, {
      where: { ownerId: In(ownerIds) },
    });
    const owners = await this.findNames(ownerIds);
    const stats = ownerId ? null : await ownerNoShowStats(manager, ownerIds);
    const transfers = await latestTransfers(
      manager,
      BankTransferKind.OWNER_PAYOUT,
      payouts.map((payout) => payout.id),
    );
    return {
      rows: payouts.map((payout) => {
        const booking = bookings.find((row) => row.id === payout.bookingId);
        return {
          payout,
          bookingCode: booking?.bookingCode ?? null,
          locationName:
            locations.find((row) => row.id === booking?.locationId)?.name ??
            null,
          account:
            accounts.find((row) => row.ownerId === payout.ownerId) ?? null,
          owner: owners.get(payout.ownerId) ?? null,
          noShow: booking?.status === BookingStatus.NO_SHOW,
          guestReplied: Boolean(booking?.arrivalNote),
          stats: stats?.get(payout.ownerId),
          transfer: transfers.get(payout.id),
        };
      }),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  private toAdminRow({
    payout,
    bookingCode,
    account,
    owner,
    transfer,
    noShow,
    guestReplied,
    stats,
  }: Awaited<ReturnType<PayoutService['findPayouts']>>['rows'][number]) {
    // The account fixed for this payout, else the one it would go to now.
    const bank = payout.accountNumber ? payout : account;
    return {
      id: payout.id,
      bookingCode,
      ownerId: payout.ownerId,
      ownerName: owner?.name ?? null,
      ownerEmail: owner?.email ?? null,
      source: noShow ? 'NO_SHOW' : 'CANCELLATION',
      ...(noShow ? { guestReplied } : {}),
      ownerReportedNoShowCount: stats?.reportedNoShowCount ?? 0,
      ownerFinishedCount: stats?.finishedCount ?? 0,
      amount: payout.amount,
      status: payout.status,
      hasBankAccount: account !== null,
      bankAccountChangedAt: account?.changedAt ?? null,
      bankName: bank?.bankBin ? getBankNameByBin(bank.bankBin) : null,
      accountNumberMasked: bank?.accountNumber
        ? mask(bank.accountNumber)
        : null,
      accountHolder: bank?.accountHolder ?? null,
      automatic: isAutomatic(transfer),
      fingerprint:
        account &&
        fingerprintOf([
          {
            id: payout.id,
            amount: payout.amount,
            bankBin: account.bankBin,
            accountNumber: account.accountNumber,
            accountHolder: account.accountHolder,
          },
        ]),
      transferError:
        payout.status === PayoutStatus.FAILED
          ? (transfer?.errorMessage ?? null)
          : null,
      claimVersion: payout.claimVersion,
      claimedBy: payout.claimedBy,
      claimedAt: payout.claimedAt,
      bankAccountChangedSinceClaim:
        payout.status === PayoutStatus.PROCESSING &&
        !sameAccount(payout, account),
      transferReference: payout.transferReference,
      paidAt: payout.paidAt,
      createdAt: payout.createdAt,
    };
  }
}
