import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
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
import { PaymentStatus, RefundStatus } from '@/assets/enum/payment.enum';
import { NotificationType } from '@/assets/enum/notification.enum';
import { NotificationWriter } from '@/services/notification-writer.service';
import { TransactionEmailService } from '@/services/transaction-email.service';
import { getSupportZalo } from '@/utils/support.util';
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
    private readonly notifications: NotificationWriter,
    private readonly emails: TransactionEmailService,
  ) {}

  @Transactional()
  public async updateLocationStatus(
    locationId: number,
    dto: AdminUpdateLocationStatusDto,
  ) {
    const location = await this.locationRepo.findOne({
      where: { id: locationId },
    });
    if (!location) {
      throw new NotFoundException('Khong tim thay dia diem');
    }
    if (dto.isLocked && !dto.lockReason?.trim()) {
      throw new BadRequestException('Vui long nhap ly do khoa dia diem');
    }

    location.isLocked = dto.isLocked;
    if (dto.isLocked) {
      location.isActive = false;
    }
    const saved = await this.locationRepo.save(location);

    await this.notifications.stage(
      [
        {
          userId: location.ownerId,
          type: NotificationType.GENERAL,
          eventKey: `location-lock:${location.id}:${dto.isLocked}:${Date.now()}`,
          title: dto.isLocked
            ? 'Địa điểm đã bị khóa'
            : 'Địa điểm đã được mở khóa',
          message: dto.isLocked
            ? `Địa điểm "${location.name}" bị khóa. Lý do: ${dto.lockReason?.trim()}`
            : `Địa điểm "${location.name}" đã được mở khóa bởi quản trị viên.`,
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

  public async createLocationType(dto: AdminLocationTypeDto) {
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

  public async updateLocationType(id: number, dto: AdminUpdateLocationTypeDto) {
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
    Object.assign(entity, dto);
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
      .where('rf.deletedAt IS NULL');

    if (query.status) {
      qb.andWhere('rf.status = :status', { status: query.status });
    }

    const total = await qb.getCount();
    const rows = await qb
      .clone()
      .select([
        'rf.id AS id',
        'rf.userId AS userId',
        'rf.bookingId AS bookingId',
        'rf.paymentId AS paymentId',
        'b.bookingCode AS bookingCode',
        'u.email AS userEmail',
        'up.fullName AS userFullName',
        'rf.totalAmount AS totalAmount',
        'rf.refundAmount AS refundAmount',
        'rf.cancellationFee AS cancellationFee',
        'rf.refundPercentage AS refundPercentage',
        'rf.bankName AS bankName',
        'rf.accountNumber AS accountNumber',
        'rf.accountHolder AS accountHolder',
        'rf.reason AS reason',
        'rf.status AS status',
        'rf.adminNote AS adminNote',
        'rf.processedBy AS processedBy',
        'rf.processedAt AS processedAt',
        'rf.createdAt AS createdAt',
        'rf.updatedAt AS updatedAt',
      ])
      .orderBy('rf.createdAt', 'DESC')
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

  @Transactional()
  public async updateRefundStatus(
    refundId: number,
    dto: AdminUpdateRefundDto,
    adminId: number,
  ) {
    const refund = await this.refundRepo.findOne({
      where: { id: refundId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!refund) {
      throw new NotFoundException('Khong tim thay yeu cau hoan tien');
    }
    if (refund.status !== RefundStatus.PENDING) {
      throw new ConflictException(
        'Chi co the xu ly yeu cau hoan tien dang o trang thai PENDING',
      );
    }

    const completed = dto.status === 'COMPLETED';
    const nextStatus = completed
      ? RefundStatus.COMPLETED
      : RefundStatus.REJECTED;
    if (!completed && !dto.adminNote?.trim()) {
      throw new BadRequestException('Vui lòng nhập lý do từ chối hoàn tiền');
    }
    refund.status = nextStatus;
    refund.adminNote = dto.adminNote || null;
    refund.processedBy = adminId;
    refund.processedAt = new Date();
    const saved = await this.refundRepo.save(refund);

    // Only the status: paidAt must keep the day the deposit really arrived.
    await this.paymentRepo.update(
      { id: refund.paymentId },
      { status: completed ? PaymentStatus.REFUNDED : PaymentStatus.PAID },
    );

    const zalo = getSupportZalo();
    const title = completed
      ? 'Yêu cầu hoàn tiền đã hoàn tất'
      : 'Yêu cầu hoàn tiền bị từ chối';
    const message = completed
      ? `Yêu cầu hoàn tiền #${refund.id} (${refund.refundAmount} VND) đã được chuyển khoản.${dto.adminNote ? ` Ghi chú: ${dto.adminNote}` : ''}`
      : `Yêu cầu hoàn tiền #${refund.id} đã bị từ chối. Lý do: ${dto.adminNote}${zalo ? `. Nếu cần hỗ trợ, vui lòng liên hệ quản trị viên qua Zalo: ${zalo}` : ''}`;
    await this.notifications.stage(
      [
        {
          userId: refund.userId,
          type: NotificationType.REFUND_DECIDED,
          eventKey: `refund:${refund.id}:${nextStatus}`,
          title,
          message,
        },
      ],
      refund.userId,
    );
    this.emails.stage({
      userId: refund.userId,
      subject: `[StayHub] ${title}`,
      lines: [message],
    });

    return saved;
  }
}
