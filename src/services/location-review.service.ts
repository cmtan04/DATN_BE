import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { IsolationLevel, Transactional } from 'typeorm-transactional';
import { BookingStatus } from '@assets/enum/payment.enum';
import { TBBooking } from '@/entities/booking.entity';
import { TBLocation } from '@/entities/location/location.entity';
import { TBLocationReview } from '@/entities/location/location_review.entity';
import {
  ReviewReportStatus,
  TBReviewReport,
} from '@/entities/location/review_report.entity';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { UserRole, UserStatus } from '@/assets/enum/user.enum';
import { LocationReviewRepository } from '@/repositories/location-review.repository';
import {
  CreateLocationReviewRequestDto,
  GetLocationReviewsQueryDto,
  GetLocationReviewsResponseDto,
  ReplyLocationReviewRequestDto,
  ReportLocationReviewRequestDto,
  UpdateLocationReviewVisibilityRequestDto,
} from '@/dtos/location-review.dto';

import { NotificationWriter } from '@/services/notification-writer.service';
import { NotificationType } from '@/assets/enum/notification.enum';

@Injectable()
export class LocationReviewService {
  constructor(
    private readonly locationReviewRepository: LocationReviewRepository,
    @InjectRepository(TBBooking)
    private readonly bookingRepo: Repository<TBBooking>,
    @InjectRepository(TBLocation)
    private readonly locationRepo: Repository<TBLocation>,
    @InjectRepository(TBReviewReport)
    private readonly reviewReportRepo: Repository<TBReviewReport>,
    @InjectRepository(TBUserDefault)
    private readonly userRepo: Repository<TBUserDefault>,
    private readonly notificationWriter: NotificationWriter,
  ) {}

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async createReview(
    userId: number,
    dto: CreateLocationReviewRequestDto,
  ): Promise<TBLocationReview> {
    const booking = await this.bookingRepo.findOne({
      where: { id: dto.bookingId },
      // A double click waits here, then finds the first review below.
      lock: { mode: 'pessimistic_write' },
    });
    if (!booking) {
      throw new NotFoundException('Khong tim thay don dat cho');
    }
    if (booking.userId !== userId) {
      throw new ForbiddenException(
        'Ban khong co quyen danh gia don dat cho nay',
      );
    }
    if (booking.status !== BookingStatus.COMPLETED) {
      throw new BadRequestException(
        'Chi duoc danh gia khi don dat cho da hoan thanh (COMPLETED)',
      );
    }

    const location = await this.locationRepo.findOne({
      where: { id: booking.locationId },
    });
    if (location && location.ownerId === userId) {
      throw new ForbiddenException(
        'Chu co so khong duoc tu danh gia dia diem cua minh',
      );
    }

    const existing = await this.locationReviewRepository.findByBookingId(
      dto.bookingId,
    );
    if (existing) {
      throw new ConflictException('Don dat cho nay da duoc danh gia');
    }

    const review = await this.locationReviewRepository.createAndSave({
      userId,
      locationId: booking.locationId,
      bookingId: booking.id,
      rating: dto.rating,
      comment: dto.comment ?? null,
      ownerReply: null,
      repliedAt: null,
      isHidden: false,
    });

    await this.locationReviewRepository.recalculateLocationAverageRating(
      booking.locationId,
    );

    if (location?.ownerId) {
      await this.notificationWriter.stage([
        {
          userId: location.ownerId,
          type: NotificationType.REVIEW_CREATED,
          audience: 'cms',
          eventKey: 'review:' + review.id + ':created',
          title: 'Có đánh giá mới',
          message: `Địa điểm "${location.name}" vừa nhận được đánh giá ${dto.rating} sao.`,
        },
      ]);
    }

    return review;
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async replyReview(
    ownerId: number,
    reviewId: number,
    dto: ReplyLocationReviewRequestDto,
  ): Promise<TBLocationReview> {
    const review = await this.locationReviewRepository.findById(reviewId, true);
    if (!review) {
      throw new NotFoundException('Khong tim thay danh gia');
    }

    const location = await this.locationRepo.findOne({
      where: { id: review.locationId },
    });
    if (!location || location.ownerId !== ownerId) {
      throw new ForbiddenException(
        'Ban khong co quyen phan hoi danh gia cua dia diem nay',
      );
    }

    const firstReply = !review.ownerReply && Boolean(dto.ownerReply.trim());
    review.ownerReply = dto.ownerReply;
    review.repliedAt = new Date();
    const saved = await this.locationReviewRepository.save(review);
    if (firstReply) {
      await this.notificationWriter.stage([
        {
          userId: review.userId,
          type: NotificationType.REVIEW_REPLIED,
          audience: 'client',
          eventKey: 'review:' + review.id + ':first-reply',
          title: 'Đánh giá có phản hồi',
          message: 'Chủ cơ sở đã phản hồi đánh giá của bạn.',
          locationId: review.locationId,
        },
      ]);
    }
    return saved;
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async updateVisibility(
    reviewId: number,
    dto: UpdateLocationReviewVisibilityRequestDto,
  ): Promise<TBLocationReview> {
    // Locked: save() would otherwise undo an owner reply committed meanwhile.
    const review = await this.locationReviewRepository.findById(reviewId, true);
    if (!review) {
      throw new NotFoundException('Khong tim thay danh gia');
    }

    review.isHidden = dto.isHidden;
    const saved = await this.locationReviewRepository.save(review);

    await this.locationReviewRepository.recalculateLocationAverageRating(
      review.locationId,
    );

    return saved;
  }

  @Transactional({ isolationLevel: IsolationLevel.READ_COMMITTED })
  public async reportReview(
    reporterId: number,
    reviewId: number,
    dto: ReportLocationReviewRequestDto,
  ): Promise<TBReviewReport> {
    const review = await this.locationReviewRepository.findById(reviewId, true);
    if (!review) {
      throw new NotFoundException('Khong tim thay danh gia');
    }

    const existing = await this.reviewReportRepo.findOne({
      where: { reviewId, reporterId },
    });
    if (existing) {
      throw new ConflictException('Ban da bao cao danh gia nay truoc do');
    }

    const report = await this.reviewReportRepo.save(
      this.reviewReportRepo.create({
        reviewId,
        reporterId,
        reason: dto.reason,
        status: ReviewReportStatus.PENDING,
        resolvedNote: null,
      }),
    );

    const admins = await this.userRepo.find({
      where: { userRole: UserRole.ADMIN, status: UserStatus.ACTIVE },
      select: ['id'],
    });
    if (admins.length > 0) {
      await this.notificationWriter.stage(
        admins.map((admin) => ({
          userId: admin.id,
          type: NotificationType.REVIEW_REPORTED,
          audience: 'cms',
          eventKey: `review-report:${report.id}:admin:${admin.id}`,
          title: 'Có báo cáo đánh giá vi phạm mới',
          message: `Đánh giá #${reviewId} vừa bị báo cáo với lý do: ${dto.reason}`,
        })),
      );
    }

    return report;
  }

  public async getLocationReviews(
    locationId: number,
    query: GetLocationReviewsQueryDto,
  ): Promise<GetLocationReviewsResponseDto> {
    const location = await this.locationRepo.findOne({
      where: { id: locationId },
    });
    if (!location) {
      throw new NotFoundException('Khong tim thay dia diem');
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const { items, total, ratingBreakdown } =
      await this.locationReviewRepository.getVisibleReviewsByLocation(
        locationId,
        page,
        limit,
        query.rating,
        query.hasReply,
      );

    return {
      items,
      total,
      page,
      limit,
      averageRating: Number(location.averageRating ?? 0),
      ratingBreakdown,
    };
  }
}
