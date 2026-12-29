import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import type {
  CreatePayosPaymentLinkResponse,
  PaymentLink,
} from '@/dtos/payment/payos.dto';
import { TBRefundRequest } from '@/entities/refund_request.entity';
import { signQrTicketToken } from '@/utils/qr-ticket.util';
import {
  Injectable,
  Inject,
  Logger,
  BadGatewayException,
  NotFoundException,
  HttpException,
} from '@nestjs/common';
import {
  HOLD_SLOT_TTL_MS,
  HoldSlotCacheService,
} from './hold-slot-cache.service';
import { DataSource } from 'typeorm';
import {
  PAYMENT_GATEWAY,
  PAYMENT_GATEWAY_TIMEOUT_MS,
  type IPaymentGateway,
} from '@/common/interfaces/payment-gateway.interface';
import {
  PaymentService,
  PAYOS_WEBHOOK_TEST_ORDER_CODE,
} from '@/services/payment.service';
import { BookingService } from '@/services/booking.service';
import {
  CheckoutPaymentRequestDto,
  CheckoutPaymentResponseDto,
  CancelBookingRequestDto,
  CancelBookingResponseDto,
  UpdateRefundAccountDto,
} from '@/dtos/booking-process.dto';
import {
  BookingStatus,
  BookingType,
  NoShowState,
  PaymentStatus,
  RefundStatus,
} from '@/assets/enum/payment.enum';
import { TBBooking } from '@/entities/booking.entity';
import { TBPayment } from '@/entities/payment.entity';
import { Webhook } from '@payos/node';
import { UserService } from './user.service';
import { User } from '@dtos/user/user.dto';
import {
  IsolationLevel,
  Transactional,
  runOnTransactionCommit,
} from 'typeorm-transactional';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { NotificationType } from '@/assets/enum/notification.enum';
import { NotificationWriter } from '@/services/notification-writer.service';
import { TransactionEmailService } from '@/services/transaction-email.service';
import { maskAccount } from '@/utils/bank-transfer.util';
import { stayEndOf } from '@/utils/booking-closure.util';
import { addMinutes } from '@/utils/date.util';
import { errorName } from '@/utils/db-error.util';
import {
  calculateRefundPercentage,
  splitCancellationFee,
} from '@/utils/refund.util';
import { TBLocation } from '@/entities/location/location.entity';
import { TBOwnerBankAccount } from '@/entities/owner_bank_account.entity';
import { TBOwnerPayout } from '@/entities/owner_payout.entity';
import { appError } from '@common/errors/app-error';
type CancelActor = 'guest' | 'admin' | 'admin-upcoming';

/** A refund the guest has to complete with a bank account first. */
const WAITING_FOR_ACCOUNT = {
  bankBin: null,
  bankName: '',
  accountNumber: '',
  accountHolder: '',
  status: RefundStatus.NEEDS_BANK_INFO,
  // Keeps it out of approve-all until the guest has entered an account.
  needsReview: true,
};

/**
 * 'unrecorded': payOS has the money but we could not store it yet.
 * 'open': anything else that needs another look, such as a payment in progress.
 */
type LinkCheck = 'closed' | 'open' | 'unrecorded' | 'unreachable';

/**
 * Names one bank transfer. A webhook writes Vietnam time without a zone, the
 * payment link may add one: both must give the same key, or money counts twice.
 */
function paymentEventKey(orderCode: number, time: string): string {
  const hasZone = /(Z|[+-]\d{2}:?\d{2})$/.test(time);
  const instant = new Date(hasZone ? time : time.replace(' ', 'T') + '+07:00');
  const vnTime = Number.isNaN(instant.getTime())
    ? time
    : addMinutes(instant, 7 * 60)
        .toISOString()
        .slice(0, 19)
        .replace('T', ' ');
  return orderCode + '_' + vnTime;
}

@Injectable()
export class BookingProcessService {
  private readonly logger = new Logger(BookingProcessService.name);
  private readonly creatingLinks = new Map<
    string,
    Promise<CheckoutPaymentResponseDto>
  >();

  constructor(
    private readonly dataSource: DataSource,
    private readonly bookingService: BookingService,
    private readonly paymentService: PaymentService,
    @Inject(PAYMENT_GATEWAY) private readonly paymentGateway: IPaymentGateway,
    private readonly userService: UserService,
    private readonly notificationWriter: NotificationWriter,
    private readonly events: EventEmitter2,
    private readonly holdSlots: HoldSlotCacheService,
    private readonly config: ConfigService,
    private readonly emails: TransactionEmailService,
  ) {}

  // ─── Checkout Flow ──────────────────────────────
  public async getPaymentOwnerId(paymentId: number): Promise<number | null> {
    return await this.paymentService.getPaymentOwnerId(paymentId);
  }

  public async createCheckout(
    userId: number,
    payload: CheckoutPaymentRequestDto,
  ): Promise<CheckoutPaymentResponseDto> {
    const key = userId + ':' + payload.bookingCode;
    let checkout = this.creatingLinks.get(key);
    if (!checkout) {
      checkout = this.checkoutOnce(userId, payload, true).finally(() =>
        this.creatingLinks.delete(key),
      );
      this.creatingLinks.set(key, checkout);
    }
    return checkout;
  }

  private async checkoutOnce(
    userId: number,
    payload: CheckoutPaymentRequestDto,
    allowReplacement: boolean,
  ): Promise<CheckoutPaymentResponseDto> {
    const returnUrl = this.paymentRedirectUrl('PAYOS_RETURN_URL');
    const cancelUrl = this.paymentRedirectUrl('PAYOS_CANCEL_URL');
    const { booking, payment } = await this.prepareCheckoutData(
      userId,
      payload,
    );
    const holdExpiresAt = this.assertActiveHold(booking);
    const details =
      payment.checkoutDetails ??
      (await this.createCheckoutLink(
        booking,
        payment,
        allowReplacement,
        returnUrl,
        cancelUrl,
      ));
    if (!details) return this.checkoutOnce(userId, payload, false);
    return {
      ...details,
      paymentId: payment.id,
      depositAmount: Number(payment.amount),
      holdExpiresAt,
    };
  }

  private errorCodeOf(error: unknown): string | null {
    if (!(error instanceof HttpException)) return null;
    const res = error.getResponse();
    if (
      typeof res === 'object' &&
      res !== null &&
      'code' in res &&
      typeof (res as { code?: unknown }).code === 'string'
    ) {
      return (res as { code: string }).code;
    }
    return null;
  }

  private async releaseUnusedCheckoutAttempt(
    bookingId: number,
    payment: TBPayment,
  ): Promise<void> {
    if (await this.retireUnpaidAttempt(bookingId, payment)) {
      await this.paymentService.markLinkClosed(payment.id);
    }
  }

  private async createCheckoutLink(
    booking: TBBooking,
    payment: TBPayment,
    allowReplacement: boolean,
    returnUrl: string,
    cancelUrl: string,
  ): Promise<CreatePayosPaymentLinkResponse | null> {
    const [latest] = await this.paymentService.findPayments({ id: payment.id });
    if (latest?.checkoutDetails && latest.status === PaymentStatus.UNPAID)
      return latest.checkoutDetails;
    if (!latest || latest.checkoutClaimId !== payment.checkoutClaimId)
      throw appError('PAYMENT_LINK_CREATING');
    let buyer: User;
    let holdExpiresAt: Date;
    try {
      buyer = await this.userService.getCurrentUser(booking.userId);
      holdExpiresAt = this.assertActiveHold(booking);
    } catch (error) {
      await this.releaseUnusedCheckoutAttempt(booking.id, payment);
      throw error;
    }
    const orderCode = payment.payosOrderCode ?? payment.id;
    let details: CreatePayosPaymentLinkResponse;
    try {
      details = await this.paymentGateway.createPaymentLink({
        orderCode,
        amount: Number(payment.amount),
        description: booking.bookingCode
          .replace(/[^A-Za-z0-9]/g, '')
          .slice(0, 9),
        buyerName: buyer.profile?.fullName || 'Khách hàng',
        buyerEmail: buyer.email,
        buyerPhone: buyer.profile?.phoneNumber || '',
        returnUrl,
        cancelUrl,
        expiredAt: Math.floor(holdExpiresAt.getTime() / 1000),
        items: [
          {
            name: 'Thanh toán cọc (15%)',
            quantity: 1,
            price: Number(payment.amount),
          },
        ],
      });
    } catch (error) {
      // Another instance may have registered the same PayOS order code.
      const [current] = await this.paymentService.findPayments({
        id: payment.id,
      });
      if (current?.checkoutDetails && current.status === PaymentStatus.UNPAID)
        return current.checkoutDetails;
      const code = this.errorCodeOf(error);
      if (
        code === 'PAYMENT_GATEWAY_REJECTED' ||
        code === 'PAYMENT_GATEWAY_UNAUTHORIZED' ||
        code === 'PAYMENT_GATEWAY_FORBIDDEN'
      ) {
        await this.releaseUnusedCheckoutAttempt(booking.id, payment);
        throw error;
      }
      if (
        allowReplacement &&
        (await this.retireUnrecoverableLink(booking.id, payment, orderCode))
      )
        return null;
      if (error instanceof HttpException) throw error;
      throw appError('PAYMENT_GATEWAY_UNREACHABLE', undefined, {
        cause: error,
      });
    }
    const result = await this.finalizeCheckout(booking.id, payment, details);
    if (result === 'stale') throw appError('PAYMENT_LINK_CREATING');
    if (result === 'closed') {
      await this.paymentService.markLinkOpen(payment.id);
      await this.closePaymentLink(
        payment,
        orderCode,
        'Đơn đặt phòng không còn giữ chỗ',
      );
      throw appError('BOOKING_HOLD_LOST');
    }
    return details;
  }

  private paymentRedirectUrl(
    key: 'PAYOS_RETURN_URL' | 'PAYOS_CANCEL_URL',
  ): string {
    const configured = this.config.get<string>(key)?.trim();
    const value =
      configured ||
      (this.config.get<string>('NODE_ENV') === 'production'
        ? ''
        : 'http://localhost:5173/');
    const url = URL.canParse(value) ? new URL(value) : null;
    if (
      !url ||
      !['https:', 'http:'].includes(url.protocol) ||
      url.username ||
      url.password
    ) {
      throw appError('COMMON_NOT_CONFIGURED', undefined, {
        cause: new Error('Invalid PayOS URL configuration: ' + key),
      });
    }
    return url.href;
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  private async prepareCheckoutData(
    userId: number,
    payload: CheckoutPaymentRequestDto,
  ): Promise<{ booking: TBBooking; payment: TBPayment }> {
    const reference = await this.bookingService.findBooking({
      bookingCode: payload.bookingCode,
      userId,
    });
    const booking = await this.bookingService.lockBooking(reference.id);
    if (!booking || booking.userId !== userId)
      throw appError('BOOKING_NOT_FOUND');
    if (!this.isAwaitingPayment(booking.status))
      throw appError('BOOKING_NOT_AWAITING_PAYMENT');
    this.assertActiveHold(booking);
    const existing = await this.paymentService.findExistingUnpaidPayment(
      booking.id,
    );
    if (existing) {
      if (!existing.checkoutDetails) {
        const leaseMs = 4 * PAYMENT_GATEWAY_TIMEOUT_MS;
        if (
          existing.updatedAt &&
          existing.updatedAt.getTime() > Date.now() - leaseMs
        ) {
          throw appError('PAYMENT_LINK_CREATING');
        }
        existing.updatedAt = new Date();
        existing.checkoutClaimId = randomUUID();
        await this.paymentService.savePayment(existing);
      }
      return { booking, payment: existing };
    }
    const [pendingClosure] = await this.paymentService.findPendingLinkClosures(
      booking.id,
    );
    if (pendingClosure) throw appError('PAYMENT_LINK_CLOSING');
    const depositAmount = await this.paymentService.getBookingDeposit(booking);
    if (depositAmount <= 0) throw appError('PAYMENT_DEPOSIT_INVALID');
    await this.bookingService.updateBookingStatus(
      booking.id,
      BookingStatus.PENDING_PAYMENT,
      payload.note || undefined,
    );
    const payment = await this.paymentService.createPayment(
      userId,
      booking,
      depositAmount,
    );
    // Assign the PayOS order before the provider can call back.
    payment.payosOrderCode = payment.id;
    payment.updatedAt = new Date();
    payment.checkoutClaimId = randomUUID();
    await this.paymentService.savePayment(payment);
    return { booking, payment };
  }

  private async retireUnrecoverableLink(
    bookingId: number,
    payment: TBPayment,
    orderCode: number,
  ): Promise<boolean> {
    let status: string;
    try {
      status = (await this.paymentGateway.retrievePaymentLink(orderCode))
        .status;
    } catch (error) {
      if (this.errorCodeOf(error) === 'PAYMENT_GATEWAY_NOT_FOUND') {
        await this.releaseUnusedCheckoutAttempt(bookingId, payment);
      }
      return false;
    }
    if (!['PENDING', 'CANCELLED', 'EXPIRED', 'FAILED'].includes(status))
      return false;
    // Fence the old attempt before cancelling remotely. A replacement must wait for linkClosedAt.
    if (!(await this.retireUnpaidAttempt(bookingId, payment))) return false;
    if (status === 'PENDING') {
      return this.closePaymentLink(
        payment,
        orderCode,
        'Tạo lại liên kết thanh toán',
      );
    }
    await this.paymentService.markLinkClosed(payment.id);
    return true;
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  private async retireUnpaidAttempt(
    bookingId: number,
    claim: TBPayment,
  ): Promise<boolean> {
    const booking = await this.bookingService.lockBooking(bookingId);
    if (!booking || !this.isAwaitingPayment(booking.status)) return false;
    const [payment] = await this.paymentService.findPayments({
      id: claim.id,
      bookingId,
      status: PaymentStatus.UNPAID,
    });
    if (
      !payment ||
      payment.checkoutDetails ||
      payment.checkoutClaimId !== claim.checkoutClaimId
    )
      return false;
    await this.paymentService.updatePaymentStatus(
      { id: claim.id },
      PaymentStatus.CANCELLED,
    );
    return true;
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  private async finalizeCheckout(
    bookingId: number,
    claim: TBPayment,
    details: CreatePayosPaymentLinkResponse,
  ): Promise<'saved' | 'closed' | 'stale'> {
    const booking = await this.bookingService.lockBooking(bookingId);
    const [payment] = await this.paymentService.findPayments({
      id: claim.id,
      bookingId,
    });
    if (!payment || payment.checkoutClaimId !== claim.checkoutClaimId)
      return 'stale';
    if (
      !booking ||
      booking.status === BookingStatus.CANCELLED ||
      (this.isAwaitingPayment(booking.status) &&
        this.holdDeadline(booking).getTime() <= Date.now())
    )
      return 'closed';
    const awaiting =
      this.isAwaitingPayment(booking.status) &&
      payment.status === PaymentStatus.UNPAID;
    const paid =
      booking.status === BookingStatus.CONFIRMED &&
      payment.status === PaymentStatus.PAID;
    if (!awaiting && !paid) return 'stale';
    await this.paymentService.updatePaymentCheckoutDetails(claim.id, details);
    return 'saved';
  }

  // ─── Webhook Flow ──────────────────────────────

  public async handleWebhook(
    webhookBody: Webhook,
  ): Promise<{ message: string }> {
    try {
      const data = await this.paymentGateway.verifyWebhook(webhookBody);
      if (data.orderCode === PAYOS_WEBHOOK_TEST_ORDER_CODE) {
        return { message: 'Webhook test received successfully' };
      }

      const payment = await this.paymentService.findPaymentByOrderCode(
        data.orderCode,
      );
      if (!payment) return { message: 'Payment not found, skipping' };

      const isNew = await this.applyTransaction(
        paymentEventKey(data.orderCode, data.transactionDateTime),
        webhookBody.desc || 'payment_webhook',
        data.code === '00',
        data.amount,
        payment,
      );
      return {
        message: isNew
          ? 'Webhook processed successfully'
          : 'Webhook already processed',
      };
    } catch (error) {
      // A failed payment update carries the database error as its cause.
      const { code } = ((error as Error | null)?.cause ?? error ?? {}) as {
        code?: unknown;
      };
      const reason =
        typeof code === 'string' && /^ER_[A-Z_]+$/.test(code)
          ? code
          : error instanceof Error
            ? error.name
            : 'unknown';
      this.logger.error('Could not process PayOS webhook: ' + reason);
      throw appError('PAYMENT_WEBHOOK_FAILED', undefined, { cause: error });
    }
  }

  /** Returns false when this transfer was handled before. */
  private async applyTransaction(
    ...args: Parameters<BookingProcessService['processWebhookTransaction']>
  ): Promise<boolean> {
    const result = await this.processWebhookTransaction(...args);
    if (result === 'duplicate') return false;
    if (result) this.paymentService.emitPaymentEvent(result.paymentId, result);
    return true;
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  private async processWebhookTransaction(
    eventKey: string,
    description: string,
    isSuccess: boolean,
    amount: number,
    paymentReference: TBPayment,
  ): Promise<
    | 'duplicate'
    | {
        paymentId: number;
        bookingId: number;
        paymentStatus: PaymentStatus;
        bookingStatus: BookingStatus;
      }
    | null
  > {
    // All transitions take the booking lock before reading/writing its payment.
    const booking = await this.bookingService.lockBooking(
      paymentReference.bookingId,
    );
    if (!booking) throw appError('BOOKING_NOT_FOUND');

    const [payment] = await this.paymentService.findPayments({
      id: paymentReference.id,
      bookingId: booking.id,
    });
    if (!payment) throw appError('PAYMENT_NOT_FOUND');
    const wasSettled = [
      PaymentStatus.PAID,
      PaymentStatus.REFUND_PENDING,
      PaymentStatus.REFUNDED,
    ].includes(payment.status);
    // Rooms stay reserved until the booking is closed, so money that beats the
    // expiry job still confirms it, even through an attempt we gave up on.
    const isPending =
      this.isAwaitingPayment(booking.status) &&
      (isSuccess
        ? !wasSettled && stayEndOf(booking).getTime() > Date.now()
        : payment.status === PaymentStatus.UNPAID);
    const lateSuccess = isSuccess && !isPending && !wasSettled;
    const duplicateSuccess = isSuccess && wasSettled;
    const amountMismatch = isSuccess && amount !== Number(payment.amount);
    const inserted = await this.paymentService.tryInsertWebhookEvent(
      eventKey,
      lateSuccess
        ? 'verified_late_payment_requires_reconciliation'
        : amountMismatch
          ? 'verified_amount_mismatch_requires_reconciliation'
          : duplicateSuccess
            ? 'verified_duplicate_payment_requires_reconciliation'
            : description,
      this.dataSource.manager,
      { paymentId: payment.id, amount },
    );
    if (!inserted) return 'duplicate';
    if (!isPending || amountMismatch) {
      if (lateSuccess)
        this.logger.warn(
          'Late PayOS success recorded for booking ' + booking.id,
        );
      if (isSuccess) {
        const refunded =
          lateSuccess &&
          !amountMismatch &&
          (await this.refundLatePayment(booking, payment));
        // The money is already in our account, so somebody has to act on it.
        const admins = await this.notificationWriter.activeAdminIds();
        await this.notificationWriter.stage(
          admins.map((userId) => ({
            userId,
            type: NotificationType.GENERAL,
            audience: 'cms',
            eventKey: 'payment:' + payment.id + ':reconcile:' + eventKey,
            title: 'Thanh toán cần đối soát',
            message:
              `Đơn ${booking.bookingCode}: PayOS báo đã nhận ${amount} VND, ` +
              `tiền cọc là ${Number(payment.amount)} VND. ` +
              (refunded
                ? 'Đơn đã đóng nên hệ thống đã tạo yêu cầu hoàn 100%, đang chờ khách nhập tài khoản. Không cần chuyển tay.'
                : lateSuccess
                  ? 'Tiền đến khi đơn không còn chờ thanh toán.'
                  : duplicateSuccess
                    ? 'Đơn đã được thanh toán trước đó.'
                    : 'Số tiền không khớp nên đơn chưa được xác nhận.'),
          })),
        );
      }
      return null;
    }

    const paymentStatus = isSuccess ? PaymentStatus.PAID : PaymentStatus.FAILED;
    const bookingStatus = isSuccess
      ? BookingStatus.CONFIRMED
      : BookingStatus.CANCELLED;
    await this.paymentService.updatePaymentStatus(
      { id: payment.id },
      paymentStatus,
    );
    await this.bookingService.updateBookingStatus(booking.id, bookingStatus);

    if (isSuccess && !booking.qrTicketToken) {
      const qrToken = signQrTicketToken({
        bookingId: booking.id,
        bookingCode: booking.bookingCode,
        userId: booking.userId,
        locationId: booking.locationId,
      });
      await this.dataSource.manager.update(
        TBBooking,
        { id: booking.id },
        { qrTicketToken: qrToken },
      );
    }

    runOnTransactionCommit(() => this.holdSlots.release(booking.id));
    if (isSuccess) {
      await this.paymentService.updatePaymentStatus(
        { bookingId: booking.id, status: PaymentStatus.UNPAID },
        PaymentStatus.CANCELLED,
      );
      const inserted = await this.notificationWriter.stage(
        [
          {
            userId: booking.userId,
            type: NotificationType.PAYMENT_SUCCEEDED,
            audience: 'client',
            eventKey: 'payment:' + payment.id + ':succeeded',
            title: 'Thanh toán thành công',
            message: 'Đặt phòng của bạn đã được xác nhận.',
            bookingCode: booking.bookingCode,
          },
        ],
        booking.userId,
      );
      const location = await this.dataSource.manager.findOne(TBLocation, {
        select: { ownerId: true },
        where: { id: booking.locationId },
      });
      if (location?.ownerId)
        await this.notificationWriter.stage(
          [
            {
              userId: location.ownerId,
              type: NotificationType.PAYMENT_SUCCEEDED,
              audience: 'cms',
              eventKey: 'payment:' + payment.id + ':succeeded:owner',
              title: 'Có đơn đặt phòng mới đã trả cọc',
              message: `Đơn ${booking.bookingCode} đã trả cọc và được xác nhận.`,
            },
          ],
          location.ownerId,
        );
      if (inserted) {
        runOnTransactionCommit(() => {
          void Promise.resolve()
            .then(() => this.events.emitAsync('payment.succeeded', booking.id))
            .catch(() =>
              this.logger.error(
                'Could not dispatch payment confirmation for booking ' +
                  booking.id,
              ),
            );
        });
      }
    } else {
      await this.bookingService.restoreBookingAvailabilities(
        booking,
        this.dataSource.manager,
      );
    }

    return {
      paymentId: payment.id,
      bookingId: booking.id,
      paymentStatus,
      bookingStatus,
    };
  }

  /**
   * The deposit reached us but the booking is closed: all of it goes back, once
   * the guest has entered an account. False when an admin has to look at it.
   */
  private async refundLatePayment(
    booking: TBBooking,
    payment: TBPayment,
  ): Promise<boolean> {
    // The whole stay passed while we were offline: nothing left to confirm.
    if (this.isAwaitingPayment(booking.status))
      await this.closeUnpaidBooking(booking);
    else if (booking.status !== BookingStatus.CANCELLED) return false;

    // PAID first: it records when the money arrived.
    for (const status of [PaymentStatus.PAID, PaymentStatus.REFUND_PENDING])
      await this.paymentService.updatePaymentStatus({ id: payment.id }, status);
    const amount = Number(payment.amount);
    await this.paymentService.createAndSaveRefundRequest({
      userId: booking.userId,
      bookingId: booking.id,
      paymentId: payment.id,
      totalAmount: amount,
      refundAmount: amount,
      cancellationFee: 0,
      refundPercentage: 100,
      ...WAITING_FOR_ACCOUNT,
      reason: 'Tiền cọc đến sau khi đơn đã đóng',
      adminNote: 'Tiền cọc đến sau khi đơn đã đóng nên được hoàn toàn bộ',
    });
    const title = 'Bạn được hoàn lại tiền cọc';
    const message =
      `Tiền cọc ${amount} VND của đơn ${booking.bookingCode} đến sau khi đơn đã đóng nên được hoàn toàn bộ. ` +
      'Vui lòng mở lịch sử đặt phòng và nhập tài khoản nhận tiền.';
    await this.notificationWriter.stage(
      [
        {
          userId: booking.userId,
          type: NotificationType.REFUND_BANK_INFO_REQUIRED,
          audience: 'client',
          eventKey: 'payment:' + payment.id + ':late-refund',
          title,
          message,
          bookingCode: booking.bookingCode,
        },
      ],
      booking.userId,
    );
    this.emails.stage({
      userId: booking.userId,
      subject: `[StayHub] ${title}`,
      lines: [message],
    });
    return true;
  }

  public async cancelBooking(
    payload: CancelBookingRequestDto,
    userId: number,
  ): Promise<CancelBookingResponseDto> {
    const reference = await this.bookingService.findBooking({
      bookingCode: payload.bookingCode,
      userId,
    });
    const { response, unpaid } = await this.cancelLocked(
      reference.id,
      userId,
      payload,
    );
    let allClosed = true;
    for (const attempt of unpaid) {
      if (attempt.payosOrderCode) {
        const closed = await this.closePaymentLink(
          attempt,
          attempt.payosOrderCode,
          payload.reason || 'Khách hàng hủy đặt phòng',
        );
        allClosed = allClosed && closed;
      }
    }
    if (!allClosed) throw appError('PAYMENT_LINK_NOT_CLOSED');
    return response;
  }

  /**
   * Not the guest's fault: the whole deposit goes back and the owner gets no
   * share. The guest enters the bank account afterwards (updateRefundAccount).
   */
  public async cancelByAdmin(
    id: number,
    adminId: number,
    reason: string,
    /** Locking a place: only stays that did not begin; payOS links later. */
    onlyUpcoming = false,
  ): Promise<CancelBookingResponseDto> {
    const { response, unpaid } = await this.cancelLocked(
      id,
      adminId,
      { reason },
      onlyUpcoming ? 'admin-upcoming' : 'admin',
    );
    // The scheduler retries links that stay open, so a failure is not an error.
    if (!onlyUpcoming)
      for (const payment of unpaid)
        if (payment.payosOrderCode)
          await this.closePaymentLink(payment, payment.payosOrderCode, reason);
    return response;
  }

  private assertMayCancel(
    booking: TBBooking | null,
    actorId: number,
    actor: CancelActor,
  ): asserts booking is TBBooking {
    const byAdmin = actor !== 'guest';
    if (!booking || (!byAdmin && booking.userId !== actorId))
      throw appError('BOOKING_NOT_FOUND');
    if (actor === 'admin') {
      const allowed =
        [
          BookingStatus.CREATED,
          BookingStatus.PENDING_PAYMENT,
          BookingStatus.CONFIRMED,
          BookingStatus.CHECKED_IN,
        ].includes(booking.status) ||
        (booking.status === BookingStatus.NO_SHOW &&
          booking.noShowState !== NoShowState.CLOSED);
      if (!allowed) throw appError('BOOKING_CLOSED');
      return;
    }
    if (actor === 'guest')
      this.bookingService.validateBookingCanBeCancelled(booking.status);
    else if (
      !this.isAwaitingPayment(booking.status) &&
      booking.status !== BookingStatus.CONFIRMED
    )
      throw appError('BOOKING_NOT_UPCOMING');
    if (stayEndOf(booking).getTime() <= Date.now())
      throw appError('BOOKING_PAST_CHECKOUT');
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  private async cancelLocked(
    id: number,
    actorId: number,
    payload: Partial<CancelBookingRequestDto>,
    actor: CancelActor = 'guest',
  ): Promise<{
    response: CancelBookingResponseDto;
    unpaid: TBPayment[];
  }> {
    const booking = await this.bookingService.lockBooking(id);
    this.assertMayCancel(booking, actorId, actor);
    const byAdmin = actor !== 'guest';
    const attempts = await this.paymentService.findPayments({ bookingId: id });
    const paidPayment = attempts.find(
      ({ status }) => status === PaymentStatus.PAID,
    );
    if (!this.isAwaitingPayment(booking.status) && !paidPayment) {
      throw appError('REFUND_DEPOSIT_NOT_FOUND');
    }
    const refundPercentage = !paidPayment
      ? 0
      : byAdmin
        ? 100
        : calculateRefundPercentage(
            booking.startDate,
            booking.bookingType === BookingType.HOURLY
              ? booking.startTime
              : null,
          );
    const totalAmount = Number(paidPayment?.amount ?? 0);
    const refundAmount = Math.round((totalAmount * refundPercentage) / 100);
    const cancellationFee = totalAmount - refundAmount;
    const refundAccount =
      refundPercentage === 0
        ? null
        : byAdmin
          ? WAITING_FOR_ACCOUNT
          : {
              ...this.bookingService.validateBankDetails(payload),
              status: RefundStatus.PENDING,
            };
    const unpaid = attempts.filter(
      ({ status }) => status === PaymentStatus.UNPAID,
    );
    const paymentStatus = paidPayment
      ? refundPercentage > 0
        ? PaymentStatus.REFUND_PENDING
        : PaymentStatus.PAID
      : PaymentStatus.CANCELLED;
    await this.bookingService.updateBookingStatus(
      booking.id,
      BookingStatus.CANCELLED,
    );
    await this.dataSource.manager.update(
      TBBooking,
      { id: booking.id },
      {
        cancelledBy: actorId,
        cancelReason: payload.reason?.slice(0, 500) || null,
        noShowState: null,
      },
    );
    if (unpaid.length) {
      await this.paymentService.updatePaymentStatus(
        { bookingId: id, status: PaymentStatus.UNPAID },
        PaymentStatus.CANCELLED,
      );
    }
    await this.bookingService.restoreBookingAvailabilities(
      booking,
      this.dataSource.manager,
    );
    runOnTransactionCommit(() => this.holdSlots.release(booking.id));
    let refundRequest: TBRefundRequest | null = null;
    if (paidPayment && refundAccount) {
      await this.paymentService.updatePaymentStatus(
        { id: paidPayment.id },
        PaymentStatus.REFUND_PENDING,
      );
      refundRequest = await this.paymentService.createAndSaveRefundRequest({
        userId: booking.userId,
        bookingId: booking.id,
        paymentId: paidPayment.id,
        totalAmount,
        refundAmount,
        cancellationFee,
        refundPercentage,
        ...refundAccount,
        reason: payload.reason,
        ...(byAdmin ? { adminNote: payload.reason } : {}),
      });
    }
    const hasRefund = refundRequest !== null;
    if (byAdmin)
      await this.announceAdminCancellation(
        booking,
        payload.reason ?? '',
        refundAmount,
      );
    const items = byAdmin
      ? []
      : await this.notificationWriter.bookingNotifications(
          NotificationType.BOOKING_CANCELLED,
          booking,
          this.dataSource.manager,
          hasRefund,
        );
    if (refundRequest && !byAdmin) {
      const refundId = refundRequest.id;
      const admins = await this.notificationWriter.activeAdminIds();
      items.push(
        ...admins.map((userId) => ({
          userId,
          type: NotificationType.REFUND_REQUESTED,
          audience: 'cms' as const,
          eventKey: 'refund-request:' + refundId + ':pending',
          title: 'Có yêu cầu hoàn tiền',
          message: 'Một yêu cầu hoàn tiền đang chờ xử lý.',
        })),
      );
    }
    if (items.length)
      await this.notificationWriter.stage(items, booking.userId);
    await this.createOwnerPayout(booking, cancellationFee);

    return {
      unpaid,
      response: {
        bookingCode: booking.bookingCode,
        bookingStatus: BookingStatus.CANCELLED,
        paymentStatus,
        refundAmount,
        cancellationFee,
        refundPercentage,
        refundRequestId: refundRequest?.id ?? null,
        message: hasRefund
          ? 'Hủy đặt phòng thành công. Yêu cầu hoàn tiền đang chờ xử lý.'
          : paidPayment
            ? 'Hủy đặt phòng thành công. Đơn không thuộc diện hoàn tiền.'
            : 'Hủy đặt phòng thành công.',
      },
    };
  }

  private async announceAdminCancellation(
    booking: TBBooking,
    reason: string,
    refundAmount: number,
  ): Promise<void> {
    const title = 'Đơn đặt phòng đã bị hủy';
    const eventKey = `booking:${booking.id}:cancelled`;
    const message =
      `Quản trị viên đã hủy đơn ${booking.bookingCode}. Lý do: ${reason}.` +
      (refundAmount
        ? ` Bạn được hoàn lại toàn bộ ${refundAmount} VND tiền cọc. Vui lòng mở lịch sử đặt phòng và nhập tài khoản nhận tiền.`
        : '');
    await this.notificationWriter.stage(
      [
        {
          userId: booking.userId,
          type: refundAmount
            ? NotificationType.REFUND_BANK_INFO_REQUIRED
            : NotificationType.BOOKING_CANCELLED,
          audience: 'client',
          eventKey,
          title,
          message,
          bookingCode: booking.bookingCode,
        },
      ],
      booking.userId,
    );
    this.emails.stage({
      userId: booking.userId,
      subject: `[StayHub] ${title}`,
      lines: [message],
    });
    const location = await this.dataSource.manager.findOne(TBLocation, {
      select: { ownerId: true },
      where: { id: booking.locationId },
      withDeleted: true,
    });
    if (!location?.ownerId) return;
    await this.notificationWriter.stage(
      [
        {
          userId: location.ownerId,
          type: NotificationType.BOOKING_CANCELLED,
          audience: 'cms',
          eventKey,
          title,
          message: `Quản trị viên đã hủy đơn ${booking.bookingCode}${refundAmount ? ' và hoàn cọc cho khách' : ''}. Lý do: ${reason}.`,
        },
      ],
      location.ownerId,
    );
  }

  /** Only while an admin asked for it: an approved transfer must not move. */
  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async updateRefundAccount(
    userId: number,
    payload: UpdateRefundAccountDto,
  ): Promise<{ bookingCode: string; refundStatus: RefundStatus }> {
    const manager = this.dataSource.manager;
    const { bookingCode } = payload;
    const booking = await manager.findOne(TBBooking, {
      select: { id: true },
      where: { bookingCode, userId },
    });
    const refund =
      booking &&
      (await manager.findOne(TBRefundRequest, {
        where: { bookingId: booking.id, userId },
        order: { id: 'DESC' },
        lock: { mode: 'pessimistic_write' },
      }));
    if (!refund) throw appError('REFUND_NOT_FOUND');
    if (refund.status !== RefundStatus.NEEDS_BANK_INFO)
      throw appError('REFUND_ACCOUNT_UPDATE_NOT_NEEDED');
    const account = this.bookingService.validateBankDetails(payload);
    Object.assign(refund, account, {
      status: RefundStatus.PENDING,
      adminNote: null,
      needsReview: false,
    });
    await manager.save(refund);

    const admins = await this.notificationWriter.activeAdminIds();
    const round = randomUUID();
    await this.notificationWriter.stage(
      admins.map((adminId) => ({
        userId: adminId,
        type: NotificationType.REFUND_REQUESTED,
        audience: 'cms',
        eventKey: `refund-request:${refund.id}:updated:${round}`,
        title: 'Khách đã cập nhật tài khoản nhận tiền hoàn',
        message: `Yêu cầu hoàn tiền #${refund.id} đang chờ duyệt lại.`,
      })),
    );
    this.emails.stage({
      userId,
      subject: '[StayHub] Tài khoản nhận tiền hoàn đã thay đổi',
      lines: [
        `Tiền hoàn của đơn ${bookingCode} sẽ được chuyển tới ${account.bankName} ${maskAccount(account.accountNumber)}.`,
        'Nếu không phải bạn thực hiện, hãy đổi mật khẩu và liên hệ quản trị viên ngay.',
      ],
    });
    return { bookingCode, refundStatus: RefundStatus.PENDING };
  }

  /** Half of what the guest does not get back belongs to the owner. */
  public async createOwnerPayout(
    booking: TBBooking,
    cancellationFee: number,
    noShow = false,
  ): Promise<void> {
    const { ownerShare } = splitCancellationFee(cancellationFee);
    if (ownerShare <= 0) return;
    const manager = this.dataSource.manager;
    const location = await manager.findOneOrFail(TBLocation, {
      select: { id: true, ownerId: true, name: true },
      where: { id: booking.locationId },
      withDeleted: true,
    });
    const { ownerId } = location;
    const payout = await manager.save(TBOwnerPayout, {
      bookingId: booking.id,
      ownerId,
      amount: ownerShare,
      history: [],
      createdAt: new Date(),
    });
    const hasAccount = await manager.exists(TBOwnerBankAccount, {
      where: { ownerId },
    });
    await this.notificationWriter.stage(
      [
        {
          userId: ownerId,
          type: NotificationType.OWNER_PAYOUT,
          audience: 'cms',
          eventKey: `payout:${payout.id}:created`,
          title: noShow
            ? 'Bạn được chia tiền cọc khách không đến'
            : 'Bạn được chia phí hủy phòng',
          message:
            `Đơn ${booking.bookingCode} tại ${location.name} ${noShow ? 'đã chốt là khách không đến' : 'đã bị hủy'}. ` +
            `Bạn sẽ nhận ${ownerShare} VND.` +
            (hasAccount
              ? ''
              : ' Hãy khai báo tài khoản ngân hàng để nhận tiền.'),
        },
      ],
      ownerId,
    );
  }

  async handleExpiredBookings(): Promise<void> {
    const now = new Date();
    const cutoff = new Date(now.getTime() - HOLD_SLOT_TTL_MS);
    const candidates = await this.bookingService.findExpiredBookings(
      cutoff,
      now,
    );
    // One timeout is enough: rooms must not wait while payOS is down. Money
    // found later by retryPaymentLinkClosures is refunded.
    let payosUp = true;
    for (const candidate of candidates) {
      try {
        if (payosUp) {
          const check = await this.collectBeforeExpiry(candidate.id);
          payosUp = check !== 'unreachable';
          // Paid: try again next minute, but do not block the room for ever.
          if (
            check === 'unrecorded' &&
            this.holdDeadline(candidate).getTime() > cutoff.getTime()
          )
            continue;
        }
        await this.expireSingleBooking(candidate.id, cutoff);
      } catch (error) {
        this.logger.error(
          `Could not expire booking ${candidate.id}: ${errorName(error)}`,
        );
      }
    }
  }

  /**
   * The webhook may be lost, so close the links at payOS and take what they
   * received before giving the room away.
   */
  private async collectBeforeExpiry(bookingId: number): Promise<LinkCheck> {
    const attempts = await this.paymentService.findPayments({
      bookingId,
      status: PaymentStatus.UNPAID,
    });
    for (const attempt of attempts) {
      if (!attempt.payosOrderCode || attempt.linkClosedAt) continue;
      const check = await this.checkPaymentLink(
        attempt,
        attempt.payosOrderCode,
        'Đơn đặt phòng đã hết hạn',
      );
      if (check === 'unrecorded' || check === 'unreachable') return check;
    }
    return 'closed';
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  private async expireSingleBooking(id: number, cutoff: Date): Promise<void> {
    const booking = await this.bookingService.lockBooking(id);
    if (
      !booking ||
      !this.isAwaitingPayment(booking.status) ||
      this.holdDeadline(booking).getTime() > cutoff.getTime() + HOLD_SLOT_TTL_MS
    ) {
      return;
    }
    const [paidAttempt] = await this.paymentService.findPayments({
      bookingId: id,
      status: PaymentStatus.PAID,
    });
    if (paidAttempt) return;
    await this.closeUnpaidBooking(booking);
  }

  /** The caller holds the booking lock. */
  private async closeUnpaidBooking(booking: TBBooking): Promise<void> {
    await this.bookingService.updateBookingStatus(
      booking.id,
      BookingStatus.CANCELLED,
    );
    await this.paymentService.updatePaymentStatus(
      { bookingId: booking.id, status: PaymentStatus.UNPAID },
      PaymentStatus.EXPIRED,
    );
    await this.bookingService.restoreBookingAvailabilities(
      booking,
      this.dataSource.manager,
    );
    runOnTransactionCommit(() => this.holdSlots.release(booking.id));
    const items = await this.notificationWriter.bookingNotifications(
      NotificationType.HOLD_EXPIRED,
      booking,
    );
    await this.notificationWriter.stage(items, booking.userId);
  }

  public async retryPaymentLinkClosures(): Promise<void> {
    const pending = await this.paymentService.findPendingLinkClosures();
    for (const payment of pending) {
      if (payment.payosOrderCode)
        await this.closePaymentLink(
          payment,
          payment.payosOrderCode,
          'Đơn đặt phòng đã đóng',
        );
    }
  }

  private async closePaymentLink(
    payment: TBPayment,
    orderCode: number,
    reason: string,
  ): Promise<boolean> {
    return (
      (await this.checkPaymentLink(payment, orderCode, reason)) === 'closed'
    );
  }

  /** Closes a link and handles money that came in without a webhook. */
  private async checkPaymentLink(
    payment: TBPayment,
    orderCode: number,
    reason: string,
  ): Promise<LinkCheck> {
    let link: PaymentLink | null;
    try {
      link =
        (await this.paymentGateway.cancelPaymentLink(orderCode, reason)) ??
        (await this.paymentGateway.retrievePaymentLink(orderCode));
    } catch (error) {
      if (!(error instanceof NotFoundException)) {
        this.logger.warn('PayOS did not answer about payment ' + payment.id);
        // Any other refusal concerns this link only, not the next one.
        return error instanceof BadGatewayException ? 'unreachable' : 'open';
      }
      link = null;
    }
    const transfers = link?.transactions ?? [];
    try {
      for (const { amount, transactionDateTime } of transfers)
        await this.applyTransaction(
          paymentEventKey(orderCode, transactionDateTime),
          'payment_link_check',
          true,
          amount,
          payment,
        );
      if (
        !link ||
        ['CANCELLED', 'EXPIRED', 'FAILED'].includes(link.status) ||
        (link.status === 'PAID' && transfers.length)
      ) {
        await this.paymentService.markLinkClosed(payment.id);
        return 'closed';
      }
    } catch (error) {
      this.logger.error(
        `Could not record money of payment ${payment.id}: ${errorName(error)}`,
      );
      return 'unrecorded';
    }
    this.logger.warn('Payment link closure pending for payment ' + payment.id);
    return link.status === 'PAID' ? 'unrecorded' : 'open';
  }

  private assertActiveHold(booking: TBBooking): Date {
    const deadline = this.holdDeadline(booking);
    if (deadline.getTime() <= Date.now()) {
      throw appError('BOOKING_HOLD_EXPIRED');
    }
    return deadline;
  }

  private holdDeadline(booking: TBBooking): Date {
    return (
      booking.holdExpiresAt ??
      new Date(booking.createdAt.getTime() + HOLD_SLOT_TTL_MS)
    );
  }

  private isAwaitingPayment(status: BookingStatus): boolean {
    return (
      status === BookingStatus.CREATED ||
      status === BookingStatus.PENDING_PAYMENT
    );
  }
}
