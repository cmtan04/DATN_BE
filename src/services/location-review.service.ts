import { Injectable } from '@nestjs/common';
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
import { appError } from '@common/errors/app-error';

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
      throw appError('BOOKING_NOT_FOUND');
    }
    if (booking.userId !== userId) {
      throw appError('REVIEW_BOOKING_NOT_YOURS');
    }
    if (booking.status !== BookingStatus.COMPLETED) {
      throw appError('REVIEW_BOOKING_NOT_COMPLETED');
    }

    const location = await this.locationRepo.findOne({
      where: { id: booking.locationId },
    });
    if (location && location.ownerId === userId) {
      throw appError('REVIEW_OWN_LOCATION');
    }

    const existing = await this.locationReviewRepository.findByBookingId(
      dto.bookingId,
    );
    if (existing) {
      throw appError('REVIEW_ALREADY_EXISTS');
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
      throw appError('REVIEW_NOT_FOUND');
    }

    const location = await this.locationRepo.findOne({
      where: { id: review.locationId },
    });
    if (!location || location.ownerId !== ownerId) {
      throw appError('REVIEW_REPLY_FORBIDDEN');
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
      throw appError('REVIEW_NOT_FOUND');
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
      throw appError('REVIEW_NOT_FOUND');
    }

    const existing = await this.reviewReportRepo.findOne({
      where: { reviewId, reporterId },
    });
    if (existing) {
      throw appError('REVIEW_ALREADY_REPORTED');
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
      throw appError('LOCATION_NOT_FOUND');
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
