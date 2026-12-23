import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, Not, Repository } from 'typeorm';
import { IsolationLevel, Transactional } from 'typeorm-transactional';
import { TBLocation } from '@/entities/location/location.entity';
import { TBLocationType } from '@/entities/location/location_type.entity';
import {
  ReviewReportStatus,
  TBReviewReport,
} from '@/entities/location/review_report.entity';
import { TBLocationReview } from '@/entities/location/location_review.entity';
import { TBRefundRequest } from '@/entities/refund_request.entity';
import { TBPayment } from '@/entities/payment.entity';
import { TBBooking } from '@/entities/booking.entity';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBUserProfile } from '@/entities/user/user_profile.entity';
import {
  BankTransferKind,
  PaymentStatus,
  RefundStatus,
} from '@/assets/enum/payment.enum';
import { NotificationType } from '@/assets/enum/notification.enum';
import { NotificationWriter } from '@/services/notification-writer.service';
import { lockFirstRow } from '@/utils/lock.util';
import { definedOnly } from '@/utils/object.util';
import { refundCheckInAt } from '@/utils/refund.util';
import { ANY_CASE, contains } from '@/utils/search.util';
import { TransactionEmailService } from '@/services/transaction-email.service';
import {
  cleanAccount,
  fingerprintOf,
  latestTransfers,
  mayActFor,
  type TransferTarget,
} from '@/utils/bank-transfer.util';
import { getSupportZalo } from '@/utils/support.util';
import { findRefundBank } from '@/utils/vietqr-bank.util';
import { LocationUnlockRepository } from '@/repositories/location-unlock.repository';
import { LocationReviewRepository } from '@/repositories/location-review.repository';
import {
  AdminLocationTypeDto,
  AdminRefundsQueryDto,
  AdminResolveReviewReportDto,
  AdminReviewReportsQueryDto,
  AdminUpdateLocationStatusDto,
  AdminUpdateLocationTypeDto,
  AdminUpdateRefundDto,
} from '@/dtos/admin/moderation.dto';

@Injectable()
export class AdminModerationService {
  constructor(
    @InjectRepository(TBLocation)
    private readonly locationRepo: Repository<TBLocation>,
    @InjectRepository(TBLocationType)
    private readonly locationTypeRepo: Repository<TBLocationType>,
    @InjectRepository(TBReviewReport)
    private readonly reviewReportRepo: Repository<TBReviewReport>,
    @InjectRepository(TBLocationReview)
    private readonly reviewRepo: Repository<TBLocationReview>,
    @InjectRepository(TBRefundRequest)
    private readonly refundRepo: Repository<TBRefundRequest>,
    @InjectRepository(TBPayment)
    private readonly paymentRepo: Repository<TBPayment>,
    private readonly reviewRepository: LocationReviewRepository,
    private readonly unlockRequests: LocationUnlockRepository,
    private readonly notifications: NotificationWriter,
    private readonly emails: TransactionEmailService,
  ) {}

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async updateLocationStatus(
    locationId: number,
    dto: AdminUpdateLocationStatusDto,
    adminId: number,
  ) {
    const location = await this.unlockRequests.lockLocation(locationId);
    if (!location) {
      throw new NotFoundException('Khong tim thay dia diem');
    }
    if (dto.isLocked && !dto.lockReason?.trim()) {
      throw new BadRequestException('Vui long nhap ly do khoa dia diem');
    }

    const wasLocked = location.isLocked;
    const reason = dto.lockReason?.trim();
    location.isLocked = dto.isLocked;
    if (dto.isLocked) {
      location.isActive = false;
      // The owner was told the first reason, so that one stays.
      location.lockReason ??= reason;
      if (!wasLocked) location.lockedAt = new Date();
    } else {
      location.lockReason = null;
      location.lockedAt = null;
      await this.unlockRequests.approvePending(locationId, adminId);
    }
    const saved = await this.locationRepo.save(location);

    // Locking again only continues an unfinished cancellation of bookings.
    if (wasLocked !== dto.isLocked)
      await this.notifications.stage(
        [
          {
            userId: location.ownerId,
            type: NotificationType.GENERAL,
            audience: 'cms',
            eventKey: `location-lock:${location.id}:${dto.isLocked}:${Date.now()}`,
            title: dto.isLocked
              ? 'Địa điểm đã bị khóa'
              : 'Địa điểm đã được mở khóa',
            message: dto.isLocked
              ? `Địa điểm "${location.name}" bị khóa. Lý do: ${reason}`
              : `Địa điểm "${location.name}" đã được mở khóa bởi quản trị viên. Bạn có thể bật hoạt động lại.`,
          },
        ],
        location.ownerId,
      );

    return {
      id: saved.id,
      name: saved.name,
      isActive: saved.isActive,
      isLocked: saved.isLocked,
      updatedAt: saved.updatedAt,
    };
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async createLocationType(dto: AdminLocationTypeDto) {
    await lockFirstRow(this.locationTypeRepo);
    const existing = await this.locationTypeRepo.findOne({
      where: { code: dto.code },
    });
    if (existing) {
      throw new ConflictException('Ma loai hinh dia diem da ton tai');
    }
    return await this.locationTypeRepo.save(
      this.locationTypeRepo.create({
        name: dto.name,
        code: dto.code,
        typeUnit: dto.typeUnit,
        canHaveMultiRoom: dto.canHaveMultiRoom ?? false,
      }),
    );
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async updateLocationType(id: number, dto: AdminUpdateLocationTypeDto) {
    await lockFirstRow(this.locationTypeRepo);
    const entity = await this.locationTypeRepo.findOne({ where: { id } });
    if (!entity) {
      throw new NotFoundException('Khong tim thay loai hinh dia diem');
    }
    if (dto.code && dto.code !== entity.code) {
      const dup = await this.locationTypeRepo.findOne({
        where: { code: dto.code },
      });
      if (dup) {
        throw new ConflictException('Ma loai hinh dia diem da ton tai');
      }
    }
    Object.assign(entity, definedOnly(dto));
    return await this.locationTypeRepo.save(entity);
  }

  public async deleteLocationType(id: number) {
    const entity = await this.locationTypeRepo.findOne({ where: { id } });
    if (!entity) {
      throw new NotFoundException('Khong tim thay loai hinh dia diem');
    }
    const usedCount = await this.locationRepo.count({
      where: { locationTypeId: id },
    });
    if (usedCount > 0) {
      throw new ConflictException(
        'Khong the xoa loai hinh dang duoc su dung boi dia diem',
      );
    }
    await this.locationTypeRepo.softDelete(id);
    return { deleted: true, id };
  }

  public async getReviewReports(query: AdminReviewReportsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const qb = this.reviewReportRepo
      .createQueryBuilder('rr')
      .leftJoin(TBLocationReview, 'r', 'r.id = rr.reviewId')
      .where('rr.deletedAt IS NULL');

    if (query.status) {
      qb.andWhere('rr.status = :status', { status: query.status });
    }

    const total = await qb.getCount();
    const rows = await qb
      .clone()
      .select([
        'rr.id AS id',
        'rr.reviewId AS reviewId',
        'rr.reporterId AS reporterId',
        'rr.reason AS reason',
        'rr.status AS status',
        'rr.resolvedNote AS resolvedNote',
        'rr.createdAt AS createdAt',
        'r.comment AS reviewComment',
        'r.rating AS reviewRating',
        'r.isHidden AS reviewIsHidden',
      ])
      .orderBy('rr.createdAt', 'DESC')
      .addOrderBy('rr.id', 'DESC')
      .offset((page - 1) * limit)
      .limit(limit)
      .getRawMany();

    return {
      data: rows,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async resolveReviewReport(
    reportId: number,
    dto: AdminResolveReviewReportDto,
  ) {
    const report = await this.reviewReportRepo.findOne({
      where: { id: reportId },
    });
    if (!report) {
      throw new NotFoundException('Khong tim thay bao cao danh gia');
    }

    report.status = dto.status as ReviewReportStatus;
    report.resolvedNote = dto.resolvedNote ?? null;
    const saved = await this.reviewReportRepo.save(report);

    if (dto.hideReview) {
      // Locked: save() would otherwise undo an owner reply committed meanwhile.
      const review = await this.reviewRepository.findById(
        report.reviewId,
        true,
      );
      if (review) {
        review.isHidden = true;
        await this.reviewRepo.save(review);
        await this.reviewRepository.recalculateLocationAverageRating(
          review.locationId,
        );
      }
    }

    return saved;
  }

  public async getRefunds(query: AdminRefundsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const qb = this.refundRepo
      .createQueryBuilder('rf')
      .leftJoin(TBBooking, 'b', 'b.id = rf.bookingId')
      .leftJoin(TBUserDefault, 'u', 'u.id = rf.userId')
      .leftJoin(TBUserProfile, 'up', 'up.id = u.userProfileId')
      .leftJoin(TBLocation, 'l', 'l.id = b.locationId')
      .where('rf.deletedAt IS NULL');

    if (query.status) {
      qb.andWhere('rf.status = :status', { status: query.status });
    }
    if (query.search)
      qb.andWhere(
        `(b.bookingCode LIKE :kw ${ANY_CASE} OR u.email LIKE :kw ${ANY_CASE}
          OR up.fullName LIKE :kw ${ANY_CASE} OR l.name LIKE :kw ${ANY_CASE}
          OR rf.bankName LIKE :kw ${ANY_CASE} OR rf.accountNumber LIKE :kw)`,
        { kw: contains(query.search) },
      );

    const total = await qb.getCount();
    const rows = await qb
      .clone()
      .select([
        'rf.id AS id',
        'rf.userId AS userId',
        'rf.bookingId AS bookingId',
        'rf.paymentId AS paymentId',
        'b.bookingCode AS bookingCode',
        'b.cancelledAt AS cancelledAt',
        'b.bookingType AS bookingType',
        'b.startDate AS startDate',
        'b.startTime AS startTime',
        'l.name AS locationName',
        'u.email AS userEmail',
        'up.fullName AS userFullName',
        'rf.totalAmount AS totalAmount',
        'rf.refundAmount AS refundAmount',
        'rf.cancellationFee AS cancellationFee',
        'rf.refundPercentage AS refundPercentage',
        'rf.bankName AS bankName',
        'rf.bankBin AS bankBin',
        'rf.accountNumber AS accountNumber',
        'rf.accountHolder AS accountHolder',
        'rf.reason AS reason',
        'rf.status AS status',
        'rf.adminNote AS adminNote',
        'rf.manualBy AS manualBy',
        'rf.transferReference AS transferReference',
        'rf.processedBy AS processedBy',
        'rf.processedAt AS processedAt',
        'rf.createdAt AS createdAt',
        'rf.updatedAt AS updatedAt',
      ])
      .orderBy(
        query.sortBy === 'amount' ? 'rf.refundAmount' : 'rf.createdAt',
        query.sortOrder ?? 'DESC',
      )
      .addOrderBy('rf.id', query.sortOrder ?? 'DESC')
      .offset((page - 1) * limit)
      .limit(limit)
      .getRawMany<
        Pick<
          TBRefundRequest,
          | 'id'
          | 'refundAmount'
          | 'bankBin'
          | 'bankName'
          | 'accountNumber'
          | 'accountHolder'
          | 'status'
        > &
          // Empty when the booking is gone.
          Pick<TBBooking, 'bookingType' | 'startTime'> & {
            startDate: Date | null;
          }
      >();
    const transfers = await latestTransfers(
      this.refundRepo.manager,
      BankTransferKind.REFUND,
      rows.map(({ id }) => id),
    );

    return {
      data: rows.map(({ bookingType, startDate, startTime, ...row }) => {
        const target = this.refundTarget(row);
        return {
          ...row,
          checkInAt:
            startDate && refundCheckInAt({ bookingType, startDate, startTime }),
          bankBin: target.bankBin,
          fingerprint: fingerprintOf([target]),
          transferError:
            row.status === RefundStatus.FAILED
              ? (transfers.get(row.id)?.errorMessage ?? null)
              : null,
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

  /** What an approval of this refund would pay, and to whom. */
  public refundTarget(refund: {
    id: number;
    refundAmount: number;
    bankBin?: string | null;
    bankName: string;
    accountNumber: string;
    accountHolder: string;
  }): TransferTarget {
    return {
      id: refund.id,
      amount: refund.refundAmount,
      bankBin: findRefundBank(refund).bin ?? null,
      accountNumber: cleanAccount(refund.accountNumber),
      accountHolder: refund.accountHolder,
    };
  }

  public async lockRefund(id: number): Promise<TBRefundRequest> {
    const refund = await this.refundRepo.findOne({
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!refund) {
      throw new NotFoundException('Khong tim thay yeu cau hoan tien');
    }
    return refund;
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async updateRefundStatus(
    refundId: number,
    dto: AdminUpdateRefundDto,
    adminId: number,
  ) {
    const refund = await this.lockRefund(refundId);
    if (dto.status === 'COMPLETED') {
      if (!dto.transferReference)
        throw new BadRequestException('Vui lòng nhập mã giao dịch');
      if (refund.status !== RefundStatus.MANUAL)
        throw new ConflictException(
          'Hãy nhận chuyển tay yêu cầu này trước khi ghi nhận đã chuyển',
        );
      await this.assertHolder(refund, adminId);
      if (
        await this.refundRepo.exists({
          where: { transferReference: dto.transferReference },
        })
      )
        throw new ConflictException(
          'Mã giao dịch này đã được dùng cho một khoản khác',
        );
      return this.settleRefund(
        refund,
        RefundStatus.COMPLETED,
        adminId,
        dto.adminNote,
        dto.transferReference,
      );
    }
    this.assertStatus(refund, [
      RefundStatus.PENDING,
      RefundStatus.FAILED,
      RefundStatus.NEEDS_BANK_INFO,
    ]);
    if (!dto.adminNote?.trim()) {
      throw new BadRequestException('Vui lòng nhập lý do từ chối hoàn tiền');
    }
    const payment = await this.paymentRepo.findOne({
      where: { id: refund.paymentId },
    });
    if (
      await this.refundRepo.manager.exists(TBBooking, {
        where: [
          { id: refund.bookingId, cancelledBy: Not(refund.userId) },
          // The deposit came after the booking was closed: it bought nothing.
          ...(payment?.paidAt
            ? [
                {
                  id: refund.bookingId,
                  cancelledAt: LessThanOrEqual(payment.paidAt),
                },
              ]
            : []),
        ],
        withDeleted: true,
      })
    )
      throw new ConflictException(
        'Đơn do quản trị viên hủy hoặc tiền đến sau khi đơn đã đóng nên khách luôn được hoàn cọc',
      );
    return this.settleRefund(
      refund,
      RefundStatus.REJECTED,
      adminId,
      dto.adminNote,
    );
  }

  /** Holds the refund BEFORE paying by hand, so approve-all cannot pay it too. */
  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async claimManualRefund(id: number, adminId: number) {
    const refund = await this.lockRefund(id);
    if (refund.status === RefundStatus.MANUAL && refund.manualBy === adminId)
      return refund;
    this.assertStatus(refund, [
      RefundStatus.PENDING,
      RefundStatus.FAILED,
      RefundStatus.NEEDS_BANK_INFO,
    ]);
    refund.status = RefundStatus.MANUAL;
    refund.manualBy = adminId;
    return this.refundRepo.save(refund);
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async releaseManualRefund(id: number, adminId: number) {
    const refund = await this.lockRefund(id);
    this.assertStatus(refund, [RefundStatus.MANUAL]);
    await this.assertHolder(refund, adminId);
    refund.status =
      refund.accountNumber === ''
        ? RefundStatus.NEEDS_BANK_INFO
        : refund.needsReview
          ? RefundStatus.FAILED
          : RefundStatus.PENDING;
    refund.manualBy = null;
    await this.refundRepo.save(refund);
    return { id, status: refund.status };
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async requestBankUpdate(id: number, reason: string) {
    const refund = await this.lockRefund(id);
    this.assertStatus(refund, [RefundStatus.PENDING, RefundStatus.FAILED]);
    refund.status = RefundStatus.NEEDS_BANK_INFO;
    refund.adminNote = reason;
    refund.needsReview = true;
    await this.refundRepo.save(refund);
    await this.tellGuest(
      refund,
      NotificationType.REFUND_BANK_INFO_REQUIRED,
      // Unique per round: a repeated key would be dropped silently.
      `refund:${id}:bank-info:${randomUUID()}`,
      'Cần cập nhật tài khoản nhận tiền hoàn',
      `Chưa thể chuyển tiền hoàn #${id}. Lý do: ${reason}. Vui lòng mở lịch sử đặt phòng và nhập lại tài khoản nhận tiền.`,
    );
    return { id, status: refund.status };
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async cancelBankUpdate(id: number) {
    const refund = await this.lockRefund(id);
    this.assertStatus(refund, [RefundStatus.NEEDS_BANK_INFO]);
    if (refund.accountNumber === '')
      throw new ConflictException('Khách chưa khai báo tài khoản nhận tiền');
    refund.status = RefundStatus.FAILED;
    refund.adminNote = null;
    await this.refundRepo.save(refund);
    return { id, status: refund.status };
  }

  // Called by BankTransferService inside its transaction, with the row locked.

  public async startRefundTransfer(
    refund: TBRefundRequest,
    bankBin: string,
  ): Promise<void> {
    refund.status = RefundStatus.PROCESSING;
    refund.bankBin = bankBin;
    refund.adminNote = null;
    await this.refundRepo.save(refund);
  }

  public async completeRefund(
    refund: TBRefundRequest,
    adminId: number,
    transferReference: string,
  ): Promise<void> {
    this.assertStatus(refund, [RefundStatus.PROCESSING]);
    await this.settleRefund(
      refund,
      RefundStatus.COMPLETED,
      adminId,
      undefined,
      transferReference,
    );
  }

  public async failRefundTransfer(id: number): Promise<void> {
    const refund = await this.lockRefund(id);
    this.assertStatus(refund, [RefundStatus.PROCESSING]);
    refund.status = RefundStatus.FAILED;
    refund.needsReview = true;
    // Drops a bank picked by an admin, so that another one can be picked.
    refund.bankBin = findRefundBank({ bankName: refund.bankName }).bin ?? null;
    await this.refundRepo.save(refund);
  }

  private assertStatus(refund: TBRefundRequest, allowed: RefundStatus[]) {
    if (!allowed.includes(refund.status))
      throw new ConflictException(
        'Trạng thái hiện tại của yêu cầu hoàn tiền không cho phép thao tác này',
      );
  }

  private async assertHolder(refund: TBRefundRequest, adminId: number) {
    if (!(await mayActFor(this.refundRepo.manager, refund.manualBy, adminId)))
      throw new ForbiddenException(
        'Yêu cầu này đang được quản trị viên khác chuyển tay',
      );
  }

  private async settleRefund(
    refund: TBRefundRequest,
    status: RefundStatus.COMPLETED | RefundStatus.REJECTED,
    adminId: number,
    adminNote?: string,
    transferReference?: string,
  ) {
    const completed = status === RefundStatus.COMPLETED;
    refund.status = status;
    refund.adminNote = adminNote || null;
    refund.processedBy = adminId;
    refund.processedAt = new Date();
    if (transferReference) refund.transferReference = transferReference;
    const saved = await this.refundRepo.save(refund);

    // Only the status: paidAt must keep the day the deposit really arrived.
    await this.paymentRepo.update(
      { id: refund.paymentId },
      { status: completed ? PaymentStatus.REFUNDED : PaymentStatus.PAID },
    );

    const zalo = getSupportZalo();
    await this.tellGuest(
      refund,
      NotificationType.REFUND_DECIDED,
      `refund:${refund.id}:${status}`,
      completed
        ? 'Yêu cầu hoàn tiền đã hoàn tất'
        : 'Yêu cầu hoàn tiền bị từ chối',
      completed
        ? `Yêu cầu hoàn tiền #${refund.id} (${refund.refundAmount} VND) đã được chuyển khoản.${adminNote ? ` Ghi chú: ${adminNote}` : ''}`
        : `Yêu cầu hoàn tiền #${refund.id} đã bị từ chối. Lý do: ${adminNote}${zalo ? `. Nếu cần hỗ trợ, vui lòng liên hệ quản trị viên qua Zalo: ${zalo}` : ''}`,
    );
    return saved;
  }

  private async tellGuest(
    { userId, bookingId }: TBRefundRequest,
    type: NotificationType,
    eventKey: string,
    title: string,
    message: string,
  ): Promise<void> {
    const booking = await this.refundRepo.manager.findOne(TBBooking, {
      select: { id: true, bookingCode: true },
      where: { id: bookingId },
    });
    const bookingCode = booking?.bookingCode ?? null;
    await this.notifications.stage(
      [
        {
          userId,
          type,
          eventKey,
          title,
          message,
          bookingCode,
          audience: 'client',
        },
      ],
      userId,
    );
    this.emails.stage({
      userId,
      subject: `[StayHub] ${title}`,
      lines: [message],
    });
  }
}
