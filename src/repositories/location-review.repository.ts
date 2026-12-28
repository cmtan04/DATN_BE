import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TBLocationReview } from '@/entities/location/location_review.entity';
import { TBLocation } from '@/entities/location/location.entity';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBUserProfile } from '@/entities/user/user_profile.entity';
import { LocationReviewItemDto } from '@/dtos/location-review.dto';

interface RawLocationReviewRow {
  id: number;
  userId: number;
  locationId: number;
  bookingId: number;
  rating: number;
  comment: string | null;
  ownerReply: string | null;
  repliedAt: Date | null;
  isHidden: number | boolean;
  createdAt: Date;
  updatedAt: Date;
  userFullName: string | null;
  userAvatarUrl: string | null;
}

@Injectable()
export class LocationReviewRepository {
  constructor(
    @InjectRepository(TBLocationReview)
    private readonly reviewRepo: Repository<TBLocationReview>,
    @InjectRepository(TBLocation)
    private readonly locationRepo: Repository<TBLocation>,
  ) {}

  public async findById(
    id: number,
    forUpdate = false,
  ): Promise<TBLocationReview | null> {
    return this.reviewRepo.findOne({
      where: { id },
      ...(forUpdate ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });
  }

  public async findByBookingId(
    bookingId: number,
  ): Promise<TBLocationReview | null> {
    return await this.reviewRepo.findOne({ where: { bookingId } });
  }

  public async createAndSave(
    data: Partial<TBLocationReview>,
  ): Promise<TBLocationReview> {
    const entity = this.reviewRepo.create(data);
    return await this.reviewRepo.save(entity);
  }

  public async save(review: TBLocationReview): Promise<TBLocationReview> {
    return await this.reviewRepo.save(review);
  }

  /**
   * Call inside a READ COMMITTED transaction, after writing the review: the lock
   * makes concurrent changes take turns, and each one then sees the previous.
   */
  public async recalculateLocationAverageRating(
    locationId: number,
  ): Promise<number> {
    await this.locationRepo.findOne({
      where: { id: locationId },
      select: { id: true },
      lock: { mode: 'pessimistic_write' },
    });
    const raw = await this.reviewRepo
      .createQueryBuilder('r')
      .select('ROUND(COALESCE(AVG(r.rating), 0), 2)', 'avgRating')
      .where('r.locationId = :locationId', { locationId })
      .andWhere('r.isHidden = :isHidden', { isHidden: false })
      .andWhere('r.deletedAt IS NULL')
      .getRawOne<{ avgRating: string | number | null }>();

    const averageRating = Number(raw?.avgRating ?? 0);
    await this.locationRepo.update({ id: locationId }, { averageRating });
    return averageRating;
  }

  public async getVisibleReviewsByLocation(
    locationId: number,
    page: number,
    limit: number,
    rating?: number,
    hasReply?: boolean,
  ): Promise<{
    items: LocationReviewItemDto[];
    total: number;
    ratingBreakdown: Record<1 | 2 | 3 | 4 | 5, number>;
  }> {
    const breakdownRows = await this.reviewRepo
      .createQueryBuilder('r')
      .select('r.rating', 'rating')
      .addSelect('COUNT(*)', 'cnt')
      .where('r.locationId = :locationId', { locationId })
      .andWhere('r.isHidden = :isHidden', { isHidden: false })
      .andWhere('r.deletedAt IS NULL')
      .groupBy('r.rating')
      .getRawMany<{ rating: string | number; cnt: string | number }>();

    const ratingBreakdown: Record<1 | 2 | 3 | 4 | 5, number> = {
      1: 0,
      2: 0,
      3: 0,
      4: 0,
      5: 0,
    };
    for (const row of breakdownRows) {
      const star = Number(row.rating) as 1 | 2 | 3 | 4 | 5;
      if (star >= 1 && star <= 5) {
        ratingBreakdown[star] = Number(row.cnt);
      }
    }

    const baseQb = this.reviewRepo
      .createQueryBuilder('r')
      .where('r.locationId = :locationId', { locationId })
      .andWhere('r.isHidden = :isHidden', { isHidden: false })
      .andWhere('r.deletedAt IS NULL');

    if (rating !== undefined) {
      baseQb.andWhere('r.rating = :rating', { rating });
    }
    if (hasReply === true) {
      baseQb.andWhere("r.ownerReply IS NOT NULL AND TRIM(r.ownerReply) != ''");
    } else if (hasReply === false) {
      baseQb.andWhere("(r.ownerReply IS NULL OR TRIM(r.ownerReply) = '')");
    }

    const total = await baseQb.getCount();

    const rows = await baseQb
      .clone()
      .leftJoin(TBUserDefault, 'u', 'u.id = r.userId AND u.deletedAt IS NULL')
      .leftJoin(
        TBUserProfile,
        'up',
        'up.id = u.userProfileId AND up.deletedAt IS NULL',
      )
      .select([
        'r.id AS id',
        'r.userId AS userId',
        'r.locationId AS locationId',
        'r.bookingId AS bookingId',
        'r.rating AS rating',
        'r.comment AS comment',
        'r.ownerReply AS ownerReply',
        'r.repliedAt AS repliedAt',
        'r.isHidden AS isHidden',
        'r.createdAt AS createdAt',
        'r.updatedAt AS updatedAt',
        'up.fullName AS userFullName',
        'up.avatarUrl AS userAvatarUrl',
      ])
      .orderBy('r.createdAt', 'DESC')
      .addOrderBy('r.id', 'DESC')
      .offset((page - 1) * limit)
      .limit(limit)
      .getRawMany<RawLocationReviewRow>();

    const items: LocationReviewItemDto[] = rows.map((row) => ({
      id: Number(row.id),
      userId: Number(row.userId),
      locationId: Number(row.locationId),
      bookingId: Number(row.bookingId),
      rating: Number(row.rating),
      comment: row.comment ?? null,
      ownerReply: row.ownerReply ?? null,
      repliedAt: row.repliedAt ?? null,
      isHidden: Boolean(row.isHidden),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      userFullName: row.userFullName ?? null,
      userAvatarUrl: row.userAvatarUrl ?? null,
    }));

    return { items, total, ratingBreakdown };
  }
}
