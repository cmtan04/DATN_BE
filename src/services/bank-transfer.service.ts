import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DataSource, In, IsNull, LessThan, MoreThan } from 'typeorm';
import { IsolationLevel, Transactional } from 'typeorm-transactional';
import { NotificationType } from '@/assets/enum/notification.enum';
import {
  BankTransferKind,
  BankTransferStatus,
  PayoutStatus,
  RefundStatus,
} from '@/assets/enum/payment.enum';
import {
  type IPayoutGateway,
  PAYOUT_GATEWAY,
  PayoutRejectedError,
  type PayoutResult,
  type PayoutState,
  PayoutUnknownError,
} from '@/common/interfaces/payout-gateway.interface';
import {
  ApproveAllDto,
  ApproveRefundDto,
  ResolveTransferDto,
} from '@/dtos/transfer.dto';
import { TBBankTransfer } from '@/entities/bank_transfer.entity';
import { TBOwnerBankAccount } from '@/entities/owner_bank_account.entity';
import { TBOwnerPayout } from '@/entities/owner_payout.entity';
import { TBRefundRequest } from '@/entities/refund_request.entity';
import { AdminModerationService } from '@/services/admin/admin-moderation.service';
import { NotificationWriter } from '@/services/notification-writer.service';
import { PayoutService } from '@/services/payout.service';
import {
  ACCOUNT_NUMBER,
  fingerprintOf,
  lockKeyOf,
  maskAccount,
  type TransferTarget,
} from '@/utils/bank-transfer.util';
import { noShowBookingIds } from '@/utils/booking-closure.util';
import { isDuplicateKey } from '@/utils/db-error.util';
import { findRefundBank, getBankNameByBin } from '@/utils/vietqr-bank.util';

export const MAX_SENDS = 5;
export const MAX_BATCH = 200;
export const RESEND_AFTER_MS = 2 * 60_000;
export const OVERDUE_MS = 24 * 60 * 60_000;
const CHECKS_PER_RUN = 100;

const { QUEUED, SENDING, SENT, SUCCEEDED, FAILED } = BankTransferStatus;
const OPEN = [QUEUED, SENDING, SENT];

type Alert = 'unsent' | 'stuck' | 'mismatch' | 'failed' | 'name';
type SkipReason =
  | 'BANK_UNKNOWN'
  | 'BANK_UNSUPPORTED'
  | 'ACCOUNT_INVALID'
  | 'NO_BANK_ACCOUNT'
  | 'NO_SHOW_REVIEW';
type Ready = TransferTarget & { bankBin: string };

const isReady = (target: TransferTarget): target is Ready =>
  target.bankBin !== null;

const plainName = (name: string): string =>
  name
    .normalize('NFD')
    .replace(/[^\p{L}\p{N}]/gu, '')
    .toUpperCase()
    .replaceAll('Đ', 'D');

const outcomesOf = (results: PayoutResult[]): PayoutState[] =>
  results.flatMap(({ state, transactions }) =>
    transactions.length ? transactions.map((row) => row.state) : [state],
  );

/**
 * Moves money after an admin approves it, and never twice.
 *
 * - Approving only writes a QUEUED row. `lockKey` is unique and stays set until
 *   the transfer is known to have FAILED, so the database itself refuses a
 *   second transfer for the same source.
 * - SENDING is committed before the gateway is called. After any error the
 *   transfer is looked up by our reference; it is only called FAILED when the
 *   gateway clearly refused the first request or reports a failure.
 * - What stays unknown is left to an admin (resolve), who is only believed
 *   when the gateway does not say otherwise.
 *
 * Lock order everywhere: source row, then transfer row.
 */
@Injectable()
export class BankTransferService {
  private readonly logger = new Logger(BankTransferService.name);
  private ticking = false;

  constructor(
    private readonly dataSource: DataSource,
    @Inject(PAYOUT_GATEWAY) private readonly gateway: IPayoutGateway,
    private readonly refunds: AdminModerationService,
    private readonly payouts: PayoutService,
    private readonly notifications: NotificationWriter,
  ) {}

  // ─── Views ──────────────────────────────

  public async getBalance() {
    const account = await this.readBalance();
    return {
      configured: this.gateway.channel !== null,
      balance: account?.balance ?? null,
      accountNumberMasked: account && maskAccount(account.accountNumber),
    };
  }

  public async getTransfers(kind: BankTransferKind, sourceId: number) {
    const rows = await this.dataSource.manager.find(TBBankTransfer, {
      where: { kind, sourceId },
      order: { attempt: 'DESC' },
    });
    return rows.map((row) => ({
      id: row.id,
      attempt: row.attempt,
      referenceId: row.referenceId,
      status: row.status,
      amount: row.amount,
      bankName: getBankNameByBin(row.bankBin),
      accountNumberMasked: maskAccount(row.accountNumber),
      accountHolder: row.accountHolder,
      gatewayId: row.gatewayId,
      bankReference: row.bankReference,
      recipientName: row.recipientName,
      needsResolution:
        row.alertedAt !== null && [SENDING, SENT].includes(row.status),
      errorMessage: row.errorMessage,
      approvedBy: row.approvedBy,
      resolvedBy: row.resolvedBy,
      resolveNote: row.resolveNote,
      createdAt: row.createdAt,
      completedAt: row.completedAt,
    }));
  }

  public async preview(kind: BankTransferKind) {
    const { ready, skipped } = await this.findCandidates(kind);
    const batch = ready.slice(0, MAX_BATCH);
    const account = await this.readBalance();
    return {
      ids: batch.map(({ id }) => id),
      fingerprint: fingerprintOf(batch),
      count: batch.length,
      totalAmount: batch.reduce((sum, { amount }) => sum + amount, 0),
      balance: account?.balance ?? null,
      configured: this.gateway.channel !== null,
      remaining: ready.length - batch.length,
      items: batch.map((row) => ({
        id: row.id,
        amount: row.amount,
        bankName: getBankNameByBin(row.bankBin),
        accountNumberMasked: maskAccount(row.accountNumber),
        accountHolder: row.accountHolder,
      })),
      skipped,
    };
  }

  // ─── Approval ──────────────────────────────

  public async approveRefund(
    id: number,
    adminId: number,
    dto: ApproveRefundDto,
  ) {
    await this.assertMayStart(BankTransferKind.REFUND, [id]);
    const transferId = await this.queueRefund(id, adminId, dto);
    this.sendSoon([transferId]);
    return { id, status: RefundStatus.PROCESSING };
  }

  public async approvePayout(id: number, adminId: number, fingerprint: string) {
    await this.assertMayStart(BankTransferKind.OWNER_PAYOUT, [id]);
    const transferId = await this.queuePayout(id, adminId, fingerprint);
    this.sendSoon([transferId]);
    return { id, status: PayoutStatus.PROCESSING };
  }

  public async approveAll(
    kind: BankTransferKind,
    adminId: number,
    dto: ApproveAllDto,
  ) {
    await this.assertMayStart(kind, dto.ids);
    const account = await this.readBalance();
    if (!account)
      throw new ServiceUnavailableException(
        'Không đọc được số dư kênh chi. Chưa khoản nào được duyệt.',
      );
    const { transferIds, totalAmount } = await this.queueAll(
      kind,
      adminId,
      dto,
      account.balance,
    );
    this.sendSoon(transferIds);
    return { approved: transferIds.length, totalAmount };
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  private async queueRefund(
    id: number,
    adminId: number,
    dto: ApproveRefundDto,
  ): Promise<number> {
    const refund = await this.refunds.lockRefund(id);
    if (![RefundStatus.PENDING, RefundStatus.FAILED].includes(refund.status))
      throw new ConflictException(
        'Yêu cầu này không ở trạng thái chờ duyệt hoặc chuyển tiền lỗi',
      );
    const { target, reason } = this.refundTarget(refund);
    this.assertSeen([target], dto.fingerprint);
    if (reason === 'ACCOUNT_INVALID')
      throw new BadRequestException('Số tài khoản không hợp lệ');
    if (reason === 'BANK_UNSUPPORTED')
      throw new BadRequestException('Ngân hàng này không nhận chuyển khoản');
    if (target.bankBin && dto.bankBin)
      throw new BadRequestException(
        'Ngân hàng đã xác định, không thể chọn ngân hàng khác',
      );
    const bankBin = target.bankBin ?? dto.bankBin;
    if (!bankBin)
      throw new BadRequestException('Vui lòng chọn ngân hàng nhận tiền');
    return this.queue(
      BankTransferKind.REFUND,
      refund,
      { ...target, bankBin },
      adminId,
    );
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  private async queuePayout(
    id: number,
    adminId: number,
    fingerprint: string,
  ): Promise<number> {
    const payout = await this.payouts.lockPayout(id);
    if (![PayoutStatus.PENDING, PayoutStatus.FAILED].includes(payout.status))
      throw new ConflictException(
        'Khoản này không ở trạng thái chờ chi hoặc chuyển tiền lỗi',
      );
    const [target] = await this.payoutTargets([payout], true);
    if (!target)
      throw new ConflictException('Chủ cơ sở chưa khai báo tài khoản');
    this.assertSeen([target], fingerprint);
    return this.queue(BankTransferKind.OWNER_PAYOUT, payout, target, adminId);
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  private async queueAll(
    kind: BankTransferKind,
    adminId: number,
    dto: ApproveAllDto,
    balance: number,
  ) {
    const manager = this.dataSource.manager;
    const isRefund = kind === BankTransferKind.REFUND;
    const lock = {
      where: { id: In(dto.ids) },
      order: { id: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    } as const;
    const sources: (TBRefundRequest | TBOwnerPayout)[] = isRefund
      ? await manager.find(TBRefundRequest, lock)
      : await manager.find(TBOwnerPayout, lock);
    const targets = isRefund
      ? (sources as TBRefundRequest[])
          .map((row) => this.refundTarget(row))
          .filter(({ reason }) => !reason)
          .map(({ target }) => target)
          .filter(isReady)
      : await this.payoutTargets(
          (await this.splitPayouts(sources as TBOwnerPayout[])).normal,
          true,
        );
    // Both enums use the same text for "waiting for approval".
    const waiting = sources.every(
      ({ status }) => String(status) === String(RefundStatus.PENDING),
    );
    if (!waiting || targets.length !== dto.ids.length)
      throw new ConflictException(
        'Danh sách đã thay đổi. Vui lòng xem lại trước khi duyệt.',
      );
    this.assertSeen(targets, dto.fingerprint);

    const totalAmount = targets.reduce((sum, { amount }) => sum + amount, 0);
    const reserved =
      (await manager.sum(TBBankTransfer, 'amount', {
        status: In([QUEUED, SENDING]),
      })) ?? 0;
    const missing = totalAmount + Number(reserved) - balance;
    if (missing > 0)
      throw new ConflictException(
        `Số dư kênh chi không đủ, còn thiếu ${missing} VND. Chưa khoản nào được duyệt.`,
      );

    const transferIds: number[] = [];
    for (const source of sources) {
      const target = targets.find(({ id }) => id === source.id)!;
      transferIds.push(await this.queue(kind, source, target, adminId));
    }
    return { transferIds, totalAmount };
  }

  /** The source row is locked by the caller. */
  private async queue(
    kind: BankTransferKind,
    source: TBRefundRequest | TBOwnerPayout,
    target: Ready,
    adminId: number,
  ): Promise<number> {
    const manager = this.dataSource.manager;
    const attempt =
      (await manager.count(TBBankTransfer, {
        where: { kind, sourceId: source.id },
      })) + 1;
    const idempotencyKey = randomUUID();
    const prefix = kind === BankTransferKind.REFUND ? 'RF' : 'OP';
    let transfer: TBBankTransfer;
    try {
      transfer = await manager.save(TBBankTransfer, {
        kind,
        sourceId: source.id,
        attempt,
        lockKey: lockKeyOf(kind, source.id),
        // Random part: another database on this channel may also have RF-1-1.
        referenceId: `${prefix}-${source.id}-${attempt}-${idempotencyKey.slice(0, 8)}`,
        idempotencyKey,
        amount: target.amount,
        bankBin: target.bankBin,
        accountNumber: target.accountNumber,
        accountHolder: target.accountHolder,
        status: QUEUED,
        approvedBy: adminId,
        // Not CURRENT_TIMESTAMP: that follows the time zone of the database.
        createdAt: new Date(),
      });
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      throw new ConflictException('Khoản này đã có lệnh chuyển tiền');
    }
    if (kind === BankTransferKind.REFUND)
      await this.refunds.startRefundTransfer(
        source as TBRefundRequest,
        target.bankBin,
      );
    else
      await this.payouts.startTransfer(
        source as TBOwnerPayout,
        target,
        adminId,
      );
    return transfer.id;
  }

  // ─── Sending and following up ──────────────────────────────

  /** Runs every minute. */
  public async tick(): Promise<void> {
    if (this.ticking) return;
    this.ticking = true;
    try {
      const rows = await this.dataSource.manager.find(TBBankTransfer, {
        where: [
          { status: In([QUEUED, SENT]) },
          {
            status: SENDING,
            sentAt: LessThan(new Date(Date.now() - RESEND_AFTER_MS)),
          },
        ],
        order: { lastCheckedAt: 'ASC', id: 'ASC' },
        take: CHECKS_PER_RUN,
      });
      await this.advanceAll(rows.map(({ id }) => id));
    } finally {
      this.ticking = false;
    }
  }

  /** Not awaited by the request; the scheduler picks up whatever is left. */
  private sendSoon(ids: number[]): void {
    void this.advanceAll(ids);
  }

  private async advanceAll(ids: number[]): Promise<void> {
    for (const id of ids) {
      try {
        await this.advance(id);
      } catch (error) {
        const reason = error instanceof Error ? error.name : 'unknown';
        this.logger.error(`Transfer ${id}: step failed (${reason})`);
        if (error instanceof PayoutUnknownError && error.rateLimited) return;
      }
    }
  }

  public async advance(id: number): Promise<void> {
    const row = await this.dataSource.manager.findOne(TBBankTransfer, {
      where: { id },
    });
    if (!row || !OPEN.includes(row.status)) return;
    await this.touch(row);
    const overdue = Date.now() - row.createdAt.getTime() > OVERDUE_MS;

    // Another channel cannot tell us anything about this transfer.
    if (this.isForeign(row)) return this.alert(row, 'stuck');
    if (row.status === QUEUED) {
      if (this.gateway.channel) await this.send(row);
      else if (overdue) await this.alert(row, 'unsent');
      return;
    }
    if (
      row.status === SENDING &&
      row.sentAt &&
      Date.now() - row.sentAt.getTime() < RESEND_AFTER_MS
    )
      return;

    let results: PayoutResult[];
    try {
      results = await this.lookUp(row);
      if (results.length) await this.apply(row, results);
    } catch (error) {
      if (overdue) await this.alert(row, 'stuck');
      throw error;
    }
    if (overdue) await this.alert(row, 'stuck');
    if (results.length || overdue || row.alertedAt) return;
    if (row.sendCount >= MAX_SENDS) return this.alert(row, 'stuck');
    await this.send(row);
  }

  private async send(row: TBBankTransfer): Promise<void> {
    const label = await this.labelOf(row);
    // Committed before the call, and only one process can win it.
    const sentAt = new Date();
    const sendCount = row.sendCount + 1;
    const { affected } = await this.dataSource.manager.update(
      TBBankTransfer,
      {
        id: row.id,
        status: row.status,
        sendCount: row.sendCount,
        alertedAt: IsNull(),
      },
      { status: SENDING, sendCount, sentAt, channel: this.gateway.channel },
    );
    if (!affected) return;
    try {
      const result = await this.gateway.create({
        referenceId: row.referenceId,
        idempotencyKey: row.idempotencyKey,
        amount: row.amount,
        description: `STAYHUB ${label} ${row.sourceId}`.slice(0, 25),
        bankBin: row.bankBin,
        accountNumber: row.accountNumber,
      });
      await this.apply(row, await this.withTwins(row, sendCount, result));
    } catch (error) {
      const results = await this.gateway.findByReference(row.referenceId);
      if (results.length) await this.apply(row, results);
      else if (error instanceof PayoutRejectedError && sendCount === 1)
        await this.fail(row, sendCount, error.message);
      else throw error;
    }
  }

  private async lookUp(row: TBBankTransfer): Promise<PayoutResult[]> {
    return row.gatewayId
      ? this.withTwins(
          row,
          row.sendCount,
          await this.gateway.get(row.gatewayId),
        )
      : this.gateway.findByReference(row.referenceId);
  }

  /** After a resend, one failure proves nothing about the other request. */
  private async withTwins(
    row: TBBankTransfer,
    sendCount: number,
    result: PayoutResult,
  ): Promise<PayoutResult[]> {
    if (sendCount < 2 || !outcomesOf([result]).includes('FAILED'))
      return [result];
    const all = await this.gateway.findByReference(row.referenceId);
    return all.length > 1 ? all : [result];
  }

  /** Records what the gateway says about a transfer. */
  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  private async apply(
    { id, kind, sourceId }: TBBankTransfer,
    results: PayoutResult[],
  ): Promise<void> {
    await this.lockSource(kind, sourceId);
    const row = await this.lockTransfer(id);
    if (!OPEN.includes(row.status)) return;
    const [result] = results;
    if (
      results.length > 1 ||
      result.referenceId !== row.referenceId ||
      (row.gatewayId && row.gatewayId !== result.id)
    )
      return this.alert(row, 'mismatch');

    row.gatewayId = result.id;
    row.status = SENT;
    const [transaction] = result.transactions;
    if (transaction) {
      row.recipientName = transaction.recipientName?.slice(0, 100) ?? null;
      row.bankReference = transaction.bankReference?.slice(0, 100) ?? null;
    }
    await this.dataSource.manager.save(row);
    if (
      result.transactions.length > 1 ||
      (transaction &&
        (transaction.amount !== row.amount ||
          transaction.bankBin !== row.bankBin ||
          transaction.accountNumber !== row.accountNumber))
    )
      return this.alert(row, 'mismatch');

    const [state] = outcomesOf(results);
    if (state === 'SUCCEEDED') {
      await this.succeed(row, result.id, row.approvedBy);
      if (
        row.recipientName &&
        plainName(row.recipientName) !== plainName(row.accountHolder)
      )
        await this.alert(row, 'name');
    } else if (state === 'FAILED') {
      await this.close(
        row,
        transaction?.errorMessage || 'Ngân hàng từ chối lệnh chuyển tiền',
        row.approvedBy,
      );
      await this.alert(row, 'failed');
    }
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  private async fail(
    { id, kind, sourceId }: TBBankTransfer,
    sendCount: number,
    message: string,
  ): Promise<void> {
    await this.lockSource(kind, sourceId);
    const row = await this.lockTransfer(id);
    if (row.status !== SENDING || row.sendCount !== sendCount) return;
    await this.close(row, message, row.approvedBy);
    await this.alert(row, 'failed');
  }

  private async succeed(
    row: TBBankTransfer,
    reference: string,
    adminId: number,
  ): Promise<void> {
    row.status = SUCCEEDED;
    row.completedAt = new Date();
    await this.dataSource.manager.save(row);
    if (row.kind === BankTransferKind.REFUND)
      await this.refunds.completeRefund(
        await this.refunds.lockRefund(row.sourceId),
        adminId,
        reference,
      );
    else await this.payouts.completeTransfer(row.sourceId, adminId, reference);
  }

  /** No money moved: free the source for another decision. */
  private async close(
    row: TBBankTransfer,
    message: string,
    adminId: number,
  ): Promise<void> {
    row.status = FAILED;
    row.lockKey = null;
    row.errorMessage = message
      .replaceAll(row.accountNumber, '****')
      .slice(0, 500);
    row.completedAt = new Date();
    await this.dataSource.manager.save(row);
    if (row.kind === BankTransferKind.REFUND)
      await this.refunds.failRefundTransfer(row.sourceId);
    else
      await this.payouts.failTransfer(row.sourceId, adminId, row.errorMessage);
  }

  // ─── Admin decisions on unclear transfers ──────────────────────────────

  public async resolve(id: number, adminId: number, dto: ResolveTransferDto) {
    const row = await this.findTransfer(id);
    if (![SENDING, SENT].includes(row.status) || !row.alertedAt)
      throw new ConflictException(
        'Chỉ kết luận được lệnh chưa rõ kết quả và đã được cảnh báo',
      );
    if (this.isForeign(row))
      throw new ConflictException(
        'Lệnh này thuộc kênh chi khác. Hãy khôi phục khóa cũ để kiểm tra.',
      );
    const outcomes = outcomesOf(await this.lookUpOr503(row));
    const agreed =
      dto.outcome === 'SENT'
        ? !outcomes.length || outcomes.includes('SUCCEEDED')
        : outcomes.length
          ? outcomes.every((state) => state === 'FAILED')
          : !row.gatewayId &&
            row.sentAt !== null &&
            Date.now() - row.sentAt.getTime() > OVERDUE_MS;
    if (!agreed)
      throw new ConflictException(
        outcomes.length
          ? 'Kết luận trái với trạng thái trên payOS. Vui lòng kiểm tra lại.'
          : 'Chưa đủ căn cứ là tiền chưa được chuyển. Hãy đợi đủ 24 giờ từ lần gửi cuối hoặc liên hệ payOS.',
      );
    await this.applyDecision(row, adminId, dto);
    return { id, status: dto.outcome === 'SENT' ? SUCCEEDED : FAILED };
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  private async applyDecision(
    seen: TBBankTransfer,
    adminId: number,
    dto: ResolveTransferDto,
  ): Promise<void> {
    await this.lockSource(seen.kind, seen.sourceId);
    const row = await this.lockTransfer(seen.id);
    if (row.status !== seen.status || row.sendCount !== seen.sendCount)
      throw new ConflictException('Lệnh vừa thay đổi. Vui lòng tải lại.');
    row.resolvedBy = adminId;
    row.resolveNote = dto.note;
    if (dto.outcome === 'NOT_SENT')
      return this.close(row, 'Quản trị viên xác nhận chưa chuyển', adminId);
    const reference = dto.transferReference!;
    if (
      row.kind === BankTransferKind.REFUND &&
      (await this.dataSource.manager.exists(TBRefundRequest, {
        where: { transferReference: reference },
      }))
    )
      throw new ConflictException(
        'Mã giao dịch này đã được dùng cho một khoản khác',
      );
    await this.succeed(row, reference, adminId);
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async cancel(id: number, adminId: number) {
    const { kind, sourceId } = await this.findTransfer(id);
    await this.lockSource(kind, sourceId);
    const row = await this.lockTransfer(id);
    if (row.status !== QUEUED || row.sendCount !== 0)
      throw new ConflictException('Lệnh đã được gửi, không thể hủy');
    await this.close(row, 'Quản trị viên hủy trước khi gửi', adminId);
    return { id, status: FAILED };
  }

  // ─── Helpers ──────────────────────────────

  /** Gateway checks, outside any transaction. */
  private async assertMayStart(
    kind: BankTransferKind,
    sourceIds: number[],
  ): Promise<void> {
    if (!this.gateway.channel)
      throw new ServiceUnavailableException('Kênh chi chưa được cấu hình');
    for (const row of await this.findSentAndFailed(kind, sourceIds)) {
      // Without its channel, only a failure payOS itself reported is trusted.
      if (this.isForeign(row) ? row.resolvedBy : await this.isAlive(row))
        this.refuseAlive(row);
    }
  }

  /**
   * Before paying by hand. Only refuses on evidence: this is also the way out
   * when payOS is down or no longer configured.
   */
  public async assertNoLiveTransfer(
    kind: BankTransferKind,
    sourceId: number,
  ): Promise<void> {
    if (!this.gateway.channel) return;
    for (const row of await this.findSentAndFailed(kind, [sourceId]))
      if (!this.isForeign(row) && (await this.isAlive(row).catch(() => false)))
        this.refuseAlive(row);
  }

  /** Attempts considered failed, but which payOS may have received. */
  private findSentAndFailed(kind: BankTransferKind, sourceIds: number[]) {
    return this.dataSource.manager.find(TBBankTransfer, {
      where: {
        kind,
        sourceId: In(sourceIds),
        status: FAILED,
        sendCount: MoreThan(0),
      },
    });
  }

  private async isAlive(row: TBBankTransfer): Promise<boolean> {
    return outcomesOf(await this.lookUpOr503(row)).some(
      (state) => state !== 'FAILED',
    );
  }

  private refuseAlive({ referenceId }: TBBankTransfer): never {
    throw new ConflictException(
      `Lệnh cũ ${referenceId} có thể vẫn còn hiệu lực. Hãy kiểm tra trên payOS trước khi chuyển lại.`,
    );
  }

  private async lookUpOr503(row: TBBankTransfer): Promise<PayoutResult[]> {
    try {
      return await this.lookUp(row);
    } catch {
      throw new ServiceUnavailableException(
        'Không tra được payOS. Vui lòng thử lại sau.',
      );
    }
  }

  private isForeign(row: TBBankTransfer): boolean {
    return row.channel !== null && row.channel !== this.gateway.channel;
  }

  private async readBalance() {
    if (!this.gateway.channel) return null;
    return this.gateway.getBalance().catch(() => null);
  }

  private assertSeen(targets: TransferTarget[], fingerprint: string): void {
    if (fingerprintOf(targets) !== fingerprint)
      throw new ConflictException(
        'Số tiền hoặc tài khoản nhận đã thay đổi. Vui lòng xem lại trước khi duyệt.',
      );
  }

  private async findCandidates(kind: BankTransferKind) {
    const manager = this.dataSource.manager;
    const ready: Ready[] = [];
    const skipped: { id: number; reason: SkipReason }[] = [];
    const order = { createdAt: 'ASC', id: 'ASC' } as const;
    if (kind === BankTransferKind.REFUND) {
      const rows = await manager.find(TBRefundRequest, {
        where: { status: RefundStatus.PENDING },
        order,
      });
      for (const { target, reason } of rows.map((r) => this.refundTarget(r)))
        if (!reason && isReady(target)) ready.push(target);
        else skipped.push({ id: target.id, reason: reason ?? 'BANK_UNKNOWN' });
    } else {
      const rows = await manager.find(TBOwnerPayout, {
        where: { status: PayoutStatus.PENDING },
        order,
      });
      const { normal, noShow } = await this.splitPayouts(rows);
      for (const { id } of noShow)
        skipped.push({ id, reason: 'NO_SHOW_REVIEW' });
      ready.push(...(await this.payoutTargets(normal, false)));
      const ids = new Set(ready.map(({ id }) => id));
      for (const { id } of normal)
        if (!ids.has(id)) skipped.push({ id, reason: 'NO_BANK_ACCOUNT' });
    }
    return { ready, skipped };
  }

  private refundTarget(refund: TBRefundRequest): {
    target: TransferTarget;
    reason?: SkipReason;
  } {
    const target = this.refunds.refundTarget(refund);
    if (!ACCOUNT_NUMBER.test(target.accountNumber))
      return { target, reason: 'ACCOUNT_INVALID' };
    return { target, reason: findRefundBank(refund).problem };
  }

  /** An admin has to look at every no-show payout on its own. */
  private async splitPayouts(rows: TBOwnerPayout[]) {
    const ids = await noShowBookingIds(
      this.dataSource.manager,
      rows.map(({ bookingId }) => bookingId),
    );
    return {
      normal: rows.filter(({ bookingId }) => !ids.has(bookingId)),
      noShow: rows.filter(({ bookingId }) => ids.has(bookingId)),
    };
  }

  private async labelOf(row: TBBankTransfer): Promise<string> {
    if (row.kind === BankTransferKind.REFUND) return 'HOAN COC';
    const payouts = await this.dataSource.manager.findBy(TBOwnerPayout, {
      id: row.sourceId,
    });
    const { noShow } = await this.splitPayouts(payouts);
    return noShow.length ? 'KHONG DEN' : 'PHI HUY';
  }

  /** Payouts whose owner has no account are left out. */
  private async payoutTargets(
    payouts: TBOwnerPayout[],
    lock: boolean,
  ): Promise<Ready[]> {
    const accounts = await this.dataSource.manager.find(TBOwnerBankAccount, {
      where: { ownerId: In(payouts.map(({ ownerId }) => ownerId)) },
      order: { id: 'ASC' },
      ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });
    return payouts.flatMap(({ id, amount, ownerId }) => {
      const account = accounts.find((row) => row.ownerId === ownerId);
      if (!account) return [];
      const { bankBin, accountNumber, accountHolder } = account;
      return [{ id, amount, bankBin, accountNumber, accountHolder }];
    });
  }

  private async lockSource(kind: BankTransferKind, id: number): Promise<void> {
    if (kind === BankTransferKind.REFUND) await this.refunds.lockRefund(id);
    else await this.payouts.lockPayout(id);
  }

  private async lockTransfer(id: number): Promise<TBBankTransfer> {
    return this.dataSource.manager.findOneOrFail(TBBankTransfer, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
  }

  private async findTransfer(id: number): Promise<TBBankTransfer> {
    const row = await this.dataSource.manager.findOne(TBBankTransfer, {
      where: { id },
    });
    if (!row) throw new NotFoundException('Không tìm thấy lệnh chuyển tiền');
    return row;
  }

  private async touch(row: TBBankTransfer): Promise<void> {
    await this.dataSource.manager.update(
      TBBankTransfer,
      { id: row.id },
      { lastCheckedAt: new Date() },
    );
  }

  /** Repeats are harmless: one notice per admin, transfer and reason. */
  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  private async alert(row: TBBankTransfer, reason: Alert): Promise<void> {
    if (reason === 'stuck' || reason === 'mismatch') {
      // Loses against a resend that started meanwhile.
      const { affected } = await this.dataSource.manager.update(
        TBBankTransfer,
        { id: row.id, sendCount: row.sendCount, status: In(OPEN) },
        { alertedAt: row.alertedAt ?? new Date() },
      );
      if (!affected) return;
    }
    const source =
      row.kind === BankTransferKind.REFUND
        ? `hoàn cọc #${row.sourceId}`
        : `chi cho chủ cơ sở #${row.sourceId}`;
    const [title, detail] = {
      stuck: [
        'Lệnh chuyển tiền chưa rõ kết quả',
        'Hãy kiểm tra trên payOS rồi kết luận.',
      ],
      mismatch: [
        'Lệnh chuyển tiền lệch dữ liệu',
        'Dữ liệu trên payOS khác với bản đã duyệt. Hãy kiểm tra rồi kết luận.',
      ],
      failed: [
        'Chuyển tiền thất bại',
        `Lý do: ${row.errorMessage}. Bạn có thể duyệt lại hoặc chuyển tay.`,
      ],
      name: [
        'Tên người nhận không khớp',
        'Tiền đã chuyển nhưng tên chủ tài khoản khác tên đã khai. Hãy kiểm tra lại.',
      ],
      unsent: [
        'Lệnh chuyển tiền chưa gửi được',
        'Kênh chi chưa được cấu hình. Hãy khôi phục khóa hoặc hủy lệnh.',
      ],
    }[reason];
    const admins = await this.notifications.activeAdminIds();
    await this.notifications.stage(
      admins.map((userId) => ({
        userId,
        type: NotificationType.TRANSFER_ALERT,
        audience: 'cms',
        eventKey: `transfer:${row.id}:${reason}`,
        title,
        message: `Khoản ${source}, mã lệnh ${row.referenceId}. ${detail}`,
      })),
    );
  }
}
