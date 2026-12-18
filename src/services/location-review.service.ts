import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Transactional } from 'typeorm-transactional';
import { BookingStatus } from '@assets/enum/payment.enum';
import { TBBooking } from '@/entities/booking.entity';
import { TBLocation } from '@/entities/location/location.entity';
import { TBLocationReview } from '@/entities/location/location_review.entity';
import { LocationReviewRepository } from '@/repositories/location-review.repository';
import {
  CreateLocationReviewRequestDto,
  GetLocationReviewsQueryDto,
  GetLocationReviewsResponseDto,
  ReplyLocationReviewRequestDto,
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
    private readonly notificationWriter: NotificationWriter,
  ) {}

  @Transactional()
  public async createReview(
    userId: number,
    dto: CreateLocationReviewRequestDto,
  ): Promise<TBLocationReview> {
    const booking = await this.bookingRepo.findOne({
      where: { id: dto.bookingId },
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
      isHidden: false,
    });

    await this.locationReviewRepository.recalculateLocationAverageRating(
      booking.locationId,
    );

    return review;
  }

  @Transactional()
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
    const saved = await this.locationReviewRepository.save(review);
    if (firstReply) {
      await this.notificationWriter.stage([
        {
          userId: review.userId,
          type: NotificationType.REVIEW_REPLIED,
          eventKey: 'review:' + review.id + ':first-reply',
          title: 'Đánh giá có phản hồi',
          message: 'Chủ cơ sở đã phản hồi đánh giá của bạn.',
        },
      ]);
    }
    return saved;
  }

  @Transactional()
  public async updateVisibility(
    reviewId: number,
    dto: UpdateLocationReviewVisibilityRequestDto,
  ): Promise<TBLocationReview> {
    const review = await this.locationReviewRepository.findById(reviewId);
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
    const { items, total } =
      await this.locationReviewRepository.getVisibleReviewsByLocation(
        locationId,
        page,
        limit,
      );

    return {
      items,
      total,
      page,
      limit,
      averageRating: Number(location.averageRating ?? 0),
    };
  }
}
