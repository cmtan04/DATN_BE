import type { CreatePayosPaymentLinkResponse } from '@/dtos/payment/payos.dto';
import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { EntityManager, DataSource, FindOptionsWhere } from 'typeorm';
import {
  BookingStatus,
  BookingType,
  PaymentStatus,
} from '@/assets/enum/payment.enum';
import { PaymentRepository } from '@/repositories/payment.repository';
import { PaymentPricingService } from '@/services/payment-pricing.service';
import { TBPayment } from '@/entities/payment.entity';
import { TBBooking } from '@/entities/booking.entity';
import { TBRefundRequest } from '@/entities/refund_request.entity';
import { MailService } from '@/services/mail.service';
import { escapeHtml } from '@/services/transaction-email.service';
import { formatVnTime } from '@/utils/date.util';

export const PAYOS_WEBHOOK_TEST_ORDER_CODE = 123;

@Injectable()
export class PaymentService {
  constructor(
    private readonly paymentRepository: PaymentRepository,
    private readonly pricingService: PaymentPricingService,
    private readonly mailService: MailService,
    private readonly eventEmitter: EventEmitter2,
    private readonly dataSource: DataSource,
  ) {}

  // ─── Lookup methods (wrap repo) ──────────────────────────────

  public async findPayments(
    where: FindOptionsWhere<TBPayment>,
  ): Promise<TBPayment[]> {
    return this.paymentRepository.findPayments(where);
  }

  public async findExistingUnpaidPayment(
    bookingId: number,
  ): Promise<TBPayment | null> {
    return await this.paymentRepository.findExistingUnpaidPayment(bookingId);
  }

  public async getPaymentOwnerId(paymentId: number): Promise<number | null> {
    return await this.paymentRepository.findPaymentOwnerId(paymentId);
  }

  /**
   * Tìm payment theo bookingId
   * @param bookingId
   * @returns
   */
  public async findPaymentByBookingId(bookingId: number): Promise<TBPayment> {
    const payment =
      await this.paymentRepository.findPaymentByBookingId(bookingId);
    if (!payment) {
      throw new NotFoundException('Payment not found');
    }
    return payment;
  }

  /**
   * Tìm payment theo orderCode
   * @param orderCode
   * @returns
   */
  public async findPaymentByOrderCode(
    orderCode: number,
  ): Promise<TBPayment | null> {
    return await this.paymentRepository.findPaymentByOrderCode(orderCode);
  }

  public async findBookingByCodeAndUser(
    bookingCode: string,
    userId: number,
  ): Promise<TBBooking | null> {
    return await this.paymentRepository.findBookingByCodeAndUser(
      bookingCode,
      userId,
    );
  }

  public async findBookingById(bookingId: number): Promise<TBBooking | null> {
    return await this.paymentRepository.findBookingById(bookingId);
  }

  // ─── Write methods (wrap repo) ──────────────────────────────

  public async updatePaymentStatus(
    where: FindOptionsWhere<TBPayment>,
    status: PaymentStatus,
  ): Promise<void> {
    try {
      await this.paymentRepository.updatePayment(where, status);
    } catch {
      throw new InternalServerErrorException('Error updating payment status');
    }
  }

  public async savePayment(
    payment: TBPayment,
    manager?: EntityManager,
  ): Promise<TBPayment> {
    return await this.paymentRepository.savePayment(payment, manager);
  }

  public async tryInsertWebhookEvent(
    payosEventKey: string,
    type: string,
    manager?: EntityManager,
    details: { paymentId?: number; amount?: number } = {},
  ): Promise<boolean> {
    return this.paymentRepository.tryInsertWebhookEvent(
      payosEventKey,
      type,
      manager,
      details,
    );
  }

  public async updatePaymentCheckoutDetails(
    paymentId: number,
    checkoutDetails: CreatePayosPaymentLinkResponse,
  ): Promise<void> {
    await this.paymentRepository.updatePaymentCheckoutDetails(
      paymentId,
      checkoutDetails,
    );
  }

  public async findPendingLinkClosures(
    bookingId?: number,
  ): Promise<TBPayment[]> {
    return this.paymentRepository.findPendingLinkClosures(bookingId);
  }

  public async markLinkOpen(paymentId: number): Promise<void> {
    await this.paymentRepository.markLinkOpen(paymentId);
  }

  public async markLinkClosed(paymentId: number): Promise<void> {
    await this.paymentRepository.markLinkClosed(paymentId);
  }

  // ─── Business logic methods ──────────────────

  public async getBookingDeposit(booking: TBBooking): Promise<number> {
    if (booking.quotedDepositAmount != null) return booking.quotedDepositAmount;
    // Legacy bookings could store a client-supplied total. Use server pricing for those rows.
    const location = await this.paymentRepository.findLocationById(
      booking.locationId,
    );

    if (!location) {
      throw new NotFoundException('Địa điểm không tồn tại');
    }

    const calculatedTotal = this.pricingService.calculateLocationAmount(
      Number(location.price),
      booking.startDate,
      booking.endDate,
      booking.roomNumber,
      {
        bookingType: booking.bookingType,
        hourlyPrice: location.hourlyPrice,
        nightlyPrice: location.nightlyPrice,
        startTime: booking.startTime,
        endTime: booking.endTime,
      },
    );
    return Math.round(calculatedTotal);
  }

  public async createPayment(
    userId: number,
    booking: TBBooking,
    depositAmount?: number,
    manager?: EntityManager,
  ): Promise<TBPayment> {
    const repo = manager
      ? manager.getRepository(TBPayment)
      : this.dataSource.getRepository(TBPayment);
    const pendingPayment: Partial<TBPayment> = {
      userId,
      bookingId: booking.id,
      amount: depositAmount,
      status: PaymentStatus.UNPAID,
    };
    const payment = await repo.save({ ...pendingPayment });
    if (payment.id !== PAYOS_WEBHOOK_TEST_ORDER_CODE) return payment;

    // The dashboard uses 123 for signed test callbacks. It must stay unassigned.
    await repo.delete(payment.id);
    return await repo.save(pendingPayment);
  }

  @OnEvent('payment.succeeded', { async: true })
  public async handlePaymentSucceeded(bookingId: number): Promise<void> {
    const booking = await this.findBookingById(bookingId);
    if (booking) await this.sendConfirmationEmailAsync(booking);
  }

  private async sendConfirmationEmailAsync(booking: TBBooking): Promise<void> {
    try {
      const userEmail = await this.paymentRepository.findUserEmail(
        booking.userId,
      );
      if (!userEmail) return;

      const location = await this.paymentRepository.findLocationById(
        booking.locationId,
      );
      const locationName = escapeHtml(location?.name ?? 'Unknown Location');

      const deposit = await this.getBookingDeposit(booking);
      const vnd = (amount: number) => amount.toLocaleString('vi-VN') + ' VND';

      const [arrival, departure] =
        booking.bookingType === BookingType.HOURLY &&
        booking.startTime &&
        booking.endTime
          ? [booking.startTime, booking.endTime].map(formatVnTime)
          : [booking.startDate, booking.endDate].map((date) =>
              new Date(date).toLocaleDateString('vi-VN'),
            );

      const htmlContent = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #ddd; border-radius: 10px;">
          <h2 style="color: #4caf50; text-align: center;">ĐẶT PHÒNG THÀNH CÔNG</h2>
          <p>Xin chào,</p>
          <p>Cảm ơn bạn đã đặt phòng qua hệ thống của chúng tôi. Dưới đây là thông tin chi tiết về đặt phòng của bạn:</p>
          <ul style="list-style-type: none; padding: 0;">
            <li style="margin-bottom: 10px;"><b>Mã đặt phòng:</b> <span style="color: #1a73e8;">${booking.bookingCode}</span></li>
            <li style="margin-bottom: 10px;"><b>Địa điểm:</b> ${locationName}</li>
            <li style="margin-bottom: 10px;"><b>Số lượng phòng:</b> ${booking.roomNumber}</li>
            <li style="margin-bottom: 10px;"><b>Thời gian nhận phòng:</b> ${arrival}</li>
            <li style="margin-bottom: 10px;"><b>Thời gian trả phòng:</b> ${departure}</li>
            <li style="margin-bottom: 10px;"><b>Tổng tiền phòng:</b> ${vnd(booking.totalAmount)}</li>
            <li style="margin-bottom: 10px;"><b>Đã thanh toán (tiền cọc):</b> ${vnd(deposit)}</li>
            <li style="margin-bottom: 10px;"><b>Còn lại trả tại cơ sở:</b> ${vnd(Math.max(0, booking.totalAmount - deposit))}</li>
          </ul>
          <p>Nếu bạn có bất kỳ câu hỏi nào, vui lòng liên hệ với bộ phận hỗ trợ của chúng tôi.</p>
          <p style="color: #5f6368; font-size: 13px; text-align: center; margin-top: 30px;">Cảm ơn bạn đã sử dụng dịch vụ!</p>
        </div>
      `;

      await this.mailService.sendMail(
        userEmail,
        '[StayHub] Xác nhận đặt phòng thành công',
        htmlContent,
      );
    } catch {
      console.error(
        'Could not send confirmation email for booking ' + booking.id,
      );
    }
  }

  /**
   * Emit SSE event cho realtime payment status update.
   */
  public emitPaymentEvent(
    paymentId: number,
    data: {
      paymentId: number;
      bookingId: number;
      paymentStatus: PaymentStatus;
      bookingStatus: BookingStatus;
    },
  ): void {
    this.eventEmitter.emit(`payment.${paymentId}`, data);
  }

  async createAndSaveRefundRequest(
    refundRequest: Partial<TBRefundRequest>,
  ): Promise<TBRefundRequest> {
    try {
      return await this.paymentRepository.createAndSaveRefundRequest(
        refundRequest,
      );
    } catch {
      throw new InternalServerErrorException('Lỗi khi tạo yêu cầu hoàn tiền');
    }
  }
}
