import {
  Injectable,
  Logger,
  BadRequestException,
  NotFoundException,
  InternalServerErrorException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { PayOSService } from '@/services/payos.service';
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
} from '@/dtos/booking-process.dto';
import {
  BookingStatus,
  PaymentStatus,
  RefundStatus,
} from '@/assets/enum/payment.enum';
import { TBBooking } from '@/entities/booking.entity';
import { TBPayment } from '@/entities/payment.entity';
import { Webhook } from '@payos/node';
import { UserService } from './user.service';
import { User } from '@dtos/user/user.dto';
import { Transactional, runOnTransactionCommit } from 'typeorm-transactional';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { NotificationType } from '@/assets/enum/notification.enum';
import { NotificationWriter } from '@/services/notification-writer.service';
import { calculateRefundPercentage } from '@/utils/refund.util';
@Injectable()
export class BookingProcessService {
  private readonly logger = new Logger(BookingProcessService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly bookingService: BookingService,
    private readonly paymentService: PaymentService,
    private readonly payOSService: PayOSService,
    private readonly userService: UserService,
    private readonly notificationWriter: NotificationWriter,
    private readonly events: EventEmitter2,
  ) {}

  // ─── Checkout Flow ──────────────────────────────
  public async getPaymentOwnerId(
    paymentOrOrderCode: number,
  ): Promise<number | null> {
    return await this.paymentService.getPaymentOwnerId(paymentOrOrderCode);
  }

  public async createCheckout(
    userId: number,
    payload: CheckoutPaymentRequestDto,
  ): Promise<CheckoutPaymentResponseDto> {
    // BƯỚC 1: Xử lý DB trong 1 Transaction ngắn (Tạo Payment tạm & Update Booking)
    const { booking, payment, buyer } = await this.prepareCheckoutData(
      userId,
      payload,
    );

    // BƯỚC 2: Transaction DB ĐÃ ĐÓNG! Bây giờ thoải mái gọi API PayOS (An toàn 100%)
    try {
      const payosResponse = await this.payOSService.createPaymentLink({
        orderCode: payment.id,
        amount: Number(payment.amount),
        description: booking.bookingCode.replace('-', '').substring(0, 25),
        buyerName: buyer.profile?.fullName || 'Khách hàng',
        buyerEmail: buyer.email,
        buyerPhone: buyer.profile?.phoneNumber || '',
        returnUrl: '',
        cancelUrl: '',
        items: [
          {
            name: `Thanh toán cọc (15%) - #${booking.bookingCode}`.substring(
              0,
              255,
            ),
            quantity: 1,
            price: Number(payment.amount),
          },
        ],
      });
      await this.paymentService.updatePaymentCheckoutDetails(
        payment.id,
        payosResponse.orderCode,
        payosResponse.qrCode,
      );

      return payosResponse;
    } catch (error) {
      this.logger.error('Error creating PayOS payment link:', error);
      if (error instanceof HttpException) {
        throw error;
      }
      throw new InternalServerErrorException(
        'Không thể kết nối với cổng thanh toán PayOS',
      );
    }
  }

  @Transactional()
  private async prepareCheckoutData(
    userId: number,
    payload: CheckoutPaymentRequestDto,
  ): Promise<{ booking: TBBooking; payment: TBPayment; buyer: User }> {
    const reference = await this.bookingService.findBooking({
      bookingCode: payload.bookingCode,
      userId,
    });
    const booking = await this.bookingService.lockBooking(reference.id);
    if (!booking || booking.userId !== userId) {
      throw new NotFoundException('Booking not found');
    }

    if (
      booking.status !== BookingStatus.CREATED &&
      booking.status !== BookingStatus.PENDING_PAYMENT
    ) {
      throw new BadRequestException(
        'Booking không ở trạng thái có thể thanh toán',
      );
    }

    const depositAmount = await this.paymentService.getBookingDeposit(booking);
    if (!depositAmount || depositAmount <= 0) {
      throw new BadRequestException('Số tiền đặt cọc không hợp lệ');
    }

    const buyer = await this.userService.getCurrentUser(userId);

    await this.bookingService.updateBookingStatus(
      booking.id,
      BookingStatus.PENDING_PAYMENT,
      payload.note,
    );

    const payment = await this.paymentService.createPayment(
      userId,
      booking,
      depositAmount,
    );

    // PayOS can call the webhook before createPaymentLink returns.
    payment.payosOrderCode = payment.id;
    await this.paymentService.savePayment(payment);
    return { booking, payment, buyer };
  }
  // ─── Webhook Flow ──────────────────────────────

  public async handleWebhook(
    webhookBody: Webhook,
  ): Promise<{ message: string }> {
    try {
      const data = await this.payOSService.verifyWebhook(webhookBody);
      if (data.orderCode === PAYOS_WEBHOOK_TEST_ORDER_CODE) {
        return { message: 'Webhook test received successfully' };
      }

      const eventKey = data.orderCode + '_' + data.transactionDateTime;
      const payment = await this.paymentService.findPaymentByOrderCode(
        data.orderCode,
      );
      if (!payment) return { message: 'Payment not found, skipping' };

      const result = await this.processWebhookTransaction(
        eventKey,
        webhookBody.desc || 'payment_webhook',
        data.code === '00',
        payment,
      );
      if (result === 'duplicate')
        return { message: 'Webhook already processed' };
      if (result) this.paymentService.emitPaymentEvent(payment.id, result);
      return { message: 'Webhook processed successfully' };
    } catch (error) {
      this.logger.error('Could not process PayOS webhook');
      throw new HttpException(
        'Không thể xử lý webhook thanh toán',
        HttpStatus.BAD_REQUEST,
        { cause: error },
      );
    }
  }

  @Transactional()
  private async processWebhookTransaction(
    eventKey: string,
    description: string,
    isSuccess: boolean,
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
    if (!booking) throw new NotFoundException('Booking not found');

    if (await this.paymentService.findWebhookEvent(eventKey))
      return 'duplicate';
    const payment = await this.dataSource
      .getRepository(TBPayment)
      .findOneByOrFail({
        id: paymentReference.id,
        bookingId: booking.id,
      });
    const isPending =
      this.isAwaitingPayment(booking.status) &&
      payment.status === PaymentStatus.UNPAID;
    const wasSettled = [
      PaymentStatus.PAID,
      PaymentStatus.REFUND_PENDING,
      PaymentStatus.REFUNDED,
    ].includes(payment.status);
    const lateSuccess = isSuccess && !isPending && !wasSettled;
    await this.paymentService.createAndSaveWebhookEvent(
      eventKey,
      lateSuccess
        ? 'verified_late_payment_requires_reconciliation'
        : description,
    );
    if (!isPending) {
      if (lateSuccess)
        this.logger.warn(
          'Late PayOS success recorded for booking ' + booking.id,
        );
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
    await this.bookingService.updateBookingStatus(
      booking.id,
      bookingStatus,
      isSuccess ? undefined : 'Thanh toán thất bại',
    );

    if (isSuccess) {
      const inserted = await this.notificationWriter.stage(
        [
          {
            userId: booking.userId,
            type: NotificationType.PAYMENT_SUCCEEDED,
            eventKey: 'payment:' + payment.id + ':succeeded',
            title: 'Thanh toán thành công',
            message: 'Đặt phòng của bạn đã được xác nhận.',
          },
        ],
        booking.userId,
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
      await this.bookingService.restoreBookingAvailabilities(booking);
    }

    return {
      paymentId: payment.id,
      bookingId: booking.id,
      paymentStatus,
      bookingStatus,
    };
  }

  public async cancelBooking(
    payload: CancelBookingRequestDto,
    userId: number,
  ): Promise<CancelBookingResponseDto> {
    const reference = await this.bookingService.findBooking({
      bookingCode: payload.bookingCode,
      userId,
    });
    const { response, cancelOrderCode } = await this.cancelLocked(
      reference.id,
      payload,
    );
    if (cancelOrderCode) {
      try {
        await this.payOSService.cancelPaymentLink(
          cancelOrderCode,
          payload.reason || 'Khách hàng hủy đặt phòng',
        );
      } catch {
        this.logger.warn(
          'Could not cancel PayOS link for booking ' + reference.id,
        );
      }
    }
    return response;
  }

  @Transactional()
  private async cancelLocked(
    id: number,
    payload: CancelBookingRequestDto,
  ): Promise<{ response: CancelBookingResponseDto; cancelOrderCode?: number }> {
    const booking = await this.bookingService.lockBooking(id);
    if (!booking) throw new NotFoundException('Booking not found');
    this.bookingService.validateBookingCanBeCancelled(booking.status);
    const payments = this.dataSource.getRepository(TBPayment);
    const paidPayment = await payments.findOneBy({
      bookingId: id,
      status: PaymentStatus.PAID,
    });
    const payment =
      paidPayment ??
      (await payments.findOne({
        where: { bookingId: id },
        order: { id: 'DESC' },
      }));
    const isPaid =
      booking.status === BookingStatus.CONFIRMED ||
      payment?.status === PaymentStatus.PAID;

    if (isPaid) this.bookingService.validateBankDetails(payload);
    const refundPercentage = isPaid
      ? calculateRefundPercentage(booking.startDate)
      : 0;
    const totalAmount = Number(booking.totalAmount || 0);
    const refundAmount = Math.round((totalAmount * refundPercentage) / 100);
    const cancellationFee = isPaid ? totalAmount - refundAmount : 0;
    const paymentStatus =
      refundPercentage > 0
        ? PaymentStatus.REFUND_PENDING
        : PaymentStatus.CANCELLED;
    await this.bookingService.updateBookingStatus(
      booking.id,
      BookingStatus.CANCELLED,
      payload.reason || 'Hủy bởi người dùng',
    );
    if (payment)
      await this.paymentService.updatePaymentStatus(
        { id: payment.id },
        paymentStatus,
      );
    await this.bookingService.restoreBookingAvailabilities(booking);

    const refundRequest = isPaid
      ? await this.paymentService.createAndSaveRefundRequest({
          userId: booking.userId,
          bookingId: booking.id,
          paymentId: payment?.id ?? 0,
          totalAmount,
          refundAmount,
          cancellationFee,
          refundPercentage,
          bankName: payload.bankName,
          accountNumber: payload.accountNumber,
          accountHolder: payload.accountHolder,
          reason: payload.reason,
          status: RefundStatus.PENDING,
        })
      : null;
    const hasRefund = refundRequest !== null && refundAmount > 0;
    const items = await this.notificationWriter.bookingNotifications(
      NotificationType.BOOKING_CANCELLED,
      booking,
      this.dataSource.manager,
      hasRefund,
    );
    if (hasRefund) {
      const admins = await this.notificationWriter.activeAdminIds();
      items.push(
        ...admins.map((userId) => ({
          userId,
          type: NotificationType.REFUND_REQUESTED,
          eventKey: 'refund-request:' + refundRequest.id + ':pending',
          title: 'Có yêu cầu hoàn tiền',
          message: 'Một yêu cầu hoàn tiền đang chờ xử lý.',
        })),
      );
    }
    await this.notificationWriter.stage(items, booking.userId);

    return {
      cancelOrderCode: isPaid
        ? undefined
        : (payment?.payosOrderCode ?? undefined),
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
          : isPaid
            ? 'Hủy đặt phòng thành công. Đơn không thuộc diện hoàn tiền.'
            : 'Hủy đặt phòng thành công.',
      },
    };
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async handleExpiredBookings(): Promise<void> {
    const cutoff = new Date(Date.now() - 17 * 60 * 1000);
    const candidates = await this.bookingService.findExpiredBookings(cutoff);
    for (const candidate of candidates) {
      try {
        await this.expireSingleBooking(candidate.id, cutoff);
      } catch {
        this.logger.error('Could not expire booking ' + candidate.id);
      }
    }
  }

  @Transactional()
  private async expireSingleBooking(id: number, cutoff: Date): Promise<void> {
    const booking = await this.bookingService.lockBooking(id, true);
    if (
      !booking ||
      !this.isAwaitingPayment(booking.status) ||
      booking.createdAt >= cutoff
    ) {
      return;
    }
    const hasPaidAttempt = await this.dataSource
      .getRepository(TBPayment)
      .exists({
        where: { bookingId: id, status: PaymentStatus.PAID },
      });
    if (hasPaidAttempt) return;

    await this.bookingService.updateBookingStatus(
      id,
      BookingStatus.CANCELLED,
      'Hết hạn thời gian thanh toán',
    );
    await this.paymentService.updatePaymentStatus(
      { bookingId: id, status: PaymentStatus.UNPAID },
      PaymentStatus.EXPIRED,
    );
    await this.bookingService.restoreBookingAvailabilities(booking);
    const items = await this.notificationWriter.bookingNotifications(
      NotificationType.HOLD_EXPIRED,
      booking,
    );
    await this.notificationWriter.stage(items, booking.userId);
  }

  private isAwaitingPayment(status: BookingStatus): boolean {
    return (
      status === BookingStatus.CREATED ||
      status === BookingStatus.PENDING_PAYMENT
    );
  }
}
