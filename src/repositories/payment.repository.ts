import type { CreatePayosPaymentLinkResponse } from '@/dtos/payment/payos.dto';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  EntityManager,
  FindOptionsWhere,
  In,
  IsNull,
  MoreThan,
  Not,
  Repository,
} from 'typeorm';
import { TBPayment } from '@/entities/payment.entity';
import { TBLocation } from '@/entities/location/location.entity';
import { TBBooking } from '@/entities/booking.entity';
import { TBPayosWebhookEvent } from '@/entities/payos-webhook-event.entity';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBUserProfile } from '@/entities/user/user_profile.entity';
import {
  BookingStatus,
  PaymentMethod,
  PaymentStatus,
} from '@/assets/enum/payment.enum';
import { TBRefundRequest } from '@/entities/refund_request.entity';

const CURRENCY = 'vnd';

export interface BuyerProfileInfo {
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string;
}

const LINK_CHECK_DAYS = 30;

@Injectable()
export class PaymentRepository {
  constructor(
    @InjectRepository(TBPayment)
    private readonly paymentRepository: Repository<TBPayment>,
    @InjectRepository(TBLocation)
    private readonly locationRepository: Repository<TBLocation>,
    @InjectRepository(TBBooking)
    private readonly bookingRepository: Repository<TBBooking>,
    @InjectRepository(TBPayosWebhookEvent)
    private readonly webhookEventRepository: Repository<TBPayosWebhookEvent>,
    @InjectRepository(TBUserDefault)
    private readonly userRepository: Repository<TBUserDefault>,
    @InjectRepository(TBUserProfile)
    private readonly userProfileRepository: Repository<TBUserProfile>,
    @InjectRepository(TBRefundRequest)
    private readonly refundRequestRepository: Repository<TBRefundRequest>,
  ) {}

  async findPayments(where: FindOptionsWhere<TBPayment>): Promise<TBPayment[]> {
    return this.paymentRepository.find({ where, order: { id: 'DESC' } });
  }

  async findPaymentByBookingId(bookingId: number) {
    return await this.paymentRepository.findOne({ where: { bookingId } });
  }

  async findPaymentOwnerId(paymentId: number): Promise<number | null> {
    const payment = await this.paymentRepository.findOne({
      where: { id: paymentId },
      select: ['id', 'userId'],
    });
    return payment?.userId ?? null;
  }

  public async findBookingByCodeAndUser(
    bookingCode: string,
    userId: number,
    manager?: EntityManager,
  ): Promise<TBBooking | null> {
    const repo = manager
      ? manager.getRepository(TBBooking)
      : this.bookingRepository;
    return await repo.findOne({
      where: { bookingCode: bookingCode.trim().toUpperCase(), userId },
    });
  }

  public async findBookingById(
    bookingId: number,
    manager?: EntityManager,
  ): Promise<TBBooking | null> {
    const repo = manager
      ? manager.getRepository(TBBooking)
      : this.bookingRepository;
    return await repo.findOne({ where: { id: bookingId } });
  }

  public async findBookingByIdAndUser(
    bookingId: number,
    userId: number,
    manager?: EntityManager,
  ): Promise<TBBooking | null> {
    const repo = manager
      ? manager.getRepository(TBBooking)
      : this.bookingRepository;
    return await repo.findOne({ where: { id: bookingId, userId } });
  }

  public async findExistingUnpaidPayment(
    bookingId: number,
    manager?: EntityManager,
  ): Promise<TBPayment | null> {
    const repo = manager
      ? manager.getRepository(TBPayment)
      : this.paymentRepository;
    return await repo.findOne({
      where: {
        bookingId,
        status: PaymentStatus.UNPAID,
      },
      order: { id: 'DESC' },
    });
  }

  public async findLocationById(
    locationId: number,
    manager?: EntityManager,
  ): Promise<TBLocation | null> {
    const repo = manager
      ? manager.getRepository(TBLocation)
      : this.locationRepository;
    return await repo.findOne({ where: { id: locationId } });
  }

  public async getBuyerProfileInfo(
    userId: number,
    manager?: EntityManager,
  ): Promise<BuyerProfileInfo> {
    const userRepo = manager
      ? manager.getRepository(TBUserDefault)
      : this.userRepository;
    const profileRepo = manager
      ? manager.getRepository(TBUserProfile)
      : this.userProfileRepository;

    const user = await userRepo.findOne({ where: { id: userId } });
    let userProfile: TBUserProfile | null = null;

    if (user?.userProfileId) {
      userProfile = await profileRepo.findOne({
        where: { id: user.userProfileId },
      });
    }

    return {
      buyerName: userProfile?.fullName || '',
      buyerEmail: user?.email || '',
      buyerPhone: userProfile?.phoneNumber || '',
    };
  }

  public async createPendingPaymentRecord(
    userId: number,
    booking: TBBooking,
    note?: string,
    depositAmount?: number,
    manager?: EntityManager,
  ): Promise<TBPayment> {
    const bookingRepo = manager
      ? manager.getRepository(TBBooking)
      : this.bookingRepository;
    const paymentRepo = manager
      ? manager.getRepository(TBPayment)
      : this.paymentRepository;

    const updateData: Partial<TBBooking> = {
      status: BookingStatus.PENDING_PAYMENT,
    };
    if (note) {
      updateData.note = note;
    }

    await bookingRepo.update({ id: booking.id }, updateData);
    booking.status = BookingStatus.PENDING_PAYMENT;

    const paymentToCreate = paymentRepo.create({
      userId,
      bookingId: booking.id,
      method: PaymentMethod.PAYOS,
      amount: depositAmount || 0,
      currency: CURRENCY,
      status: PaymentStatus.UNPAID,
    });

    return await paymentRepo.save(paymentToCreate);
  }

  async updatePaymentCheckoutDetails(
    paymentId: number,
    checkoutDetails: CreatePayosPaymentLinkResponse,
  ): Promise<void> {
    await this.paymentRepository.update(paymentId, {
      payosOrderCode: checkoutDetails.orderCode,
      qrCode: checkoutDetails.qrCode,
      checkoutDetails,
    });
  }

  /** payOS is asked every minute, so links it never settles are dropped. */
  async findPendingLinkClosures(bookingId?: number): Promise<TBPayment[]> {
    return this.paymentRepository.find({
      where: {
        bookingId,
        status: In([
          PaymentStatus.CANCELLED,
          PaymentStatus.FAILED,
          PaymentStatus.EXPIRED,
        ]),
        payosOrderCode: Not(IsNull()),
        linkClosedAt: IsNull(),
        createdAt: MoreThan(
          new Date(Date.now() - LINK_CHECK_DAYS * 86_400_000),
        ),
      },
      order: { id: 'ASC' },
    });
  }

  async markLinkOpen(paymentId: number): Promise<void> {
    await this.paymentRepository.update(paymentId, { linkClosedAt: null });
  }

  async markLinkClosed(paymentId: number): Promise<void> {
    await this.paymentRepository.update(
      { id: paymentId, linkClosedAt: IsNull() },
      { linkClosedAt: new Date() },
    );
  }

  public async findPaymentByOrderCode(
    orderCode: number,
    manager?: EntityManager,
  ): Promise<TBPayment | null> {
    const repo = manager
      ? manager.getRepository(TBPayment)
      : this.paymentRepository;
    return await repo.findOne({ where: { payosOrderCode: orderCode } });
  }

  public async savePayment(
    payment: TBPayment,
    manager?: EntityManager,
  ): Promise<TBPayment> {
    const repo = manager
      ? manager.getRepository(TBPayment)
      : this.paymentRepository;
    return await repo.save(payment);
  }

  async updatePayment(
    where: FindOptionsWhere<TBPayment>,
    status: PaymentStatus,
  ): Promise<void> {
    await this.paymentRepository.update(
      where,
      status === PaymentStatus.PAID
        ? { status, paidAt: new Date() }
        : { status },
    );
  }

  public async tryInsertWebhookEvent(
    payosEventKey: string,
    type: string,
    manager?: EntityManager,
    details: { paymentId?: number; amount?: number } = {},
  ): Promise<boolean> {
    const repo =
      manager?.getRepository(TBPayosWebhookEvent) ??
      this.webhookEventRepository;
    const result = await repo
      .createQueryBuilder()
      .insert()
      .values({ payosEventKey, type, ...details })
      .orIgnore()
      .updateEntity(false)
      .execute();
    return (result.raw as { affectedRows: number }).affectedRows === 1;
  }

  public async findUserEmail(
    userId: number,
    manager?: EntityManager,
  ): Promise<string | null> {
    const repo = manager
      ? manager.getRepository(TBUserDefault)
      : this.userRepository;
    const user = await repo.findOne({ where: { id: userId } });
    return user?.email || null;
  }

  async createAndSaveRefundRequest(
    refundRequest: Partial<TBRefundRequest>,
  ): Promise<TBRefundRequest> {
    return await this.refundRequestRepository.save(refundRequest);
  }
}
