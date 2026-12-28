import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UnlockRequestStatus } from '@/assets/enum/location.enum';
import { GetUnlockRequestsDto } from '@/dtos/location-unlock.dto';
import { TBLocation } from '@/entities/location/location.entity';
import { TBLocationUnlockRequest } from '@/entities/location/location_unlock_request.entity';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBUserProfile } from '@/entities/user/user_profile.entity';
import { assertIsOwner } from '@/utils/owner.util';
import { ANY_CASE, contains } from '@/utils/search.util';

const { PENDING, APPROVED, REJECTED } = UnlockRequestStatus;

export interface UnlockRequestRow {
  id: number;
  message: string;
  status: UnlockRequestStatus;
  rejectReason: string | null;
  createdAt: Date;
  decidedAt: Date | null;
  locationId: number;
  locationName: string;
  isLocked: number;
  lockReason: string | null;
  lockedAt: Date | null;
  ownerId: number;
  fullName: string | null;
  email: string | null;
  phoneNumber: string | null;
}

/** Whoever writes here locks the location first, so writers take turns. */
@Injectable()
export class LocationUnlockRepository {
  constructor(
    @InjectRepository(TBLocationUnlockRequest)
    private readonly requests: Repository<TBLocationUnlockRequest>,
  ) {}

  public lockLocation(id: number): Promise<TBLocation | null> {
    return this.requests.manager.findOne(TBLocation, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
  }

  /** Not locked: that would be the reverse order of removing the role. */
  public assertIsOwner(userId: number): Promise<void> {
    return assertIsOwner(this.requests.manager, userId);
  }

  public find(id: number): Promise<TBLocationUnlockRequest | null> {
    return this.requests.findOneBy({ id });
  }

  public hasPending(locationId: number): Promise<boolean> {
    return this.requests.existsBy({ locationId, status: PENDING });
  }

  public create(
    location: TBLocation,
    message: string,
  ): Promise<TBLocationUnlockRequest> {
    return this.requests.save(
      this.requests.create({
        locationId: location.id,
        ownerId: location.ownerId,
        message,
        status: PENDING,
        // Compared with lockedAt, which this clock wrote too.
        createdAt: new Date(),
      }),
    );
  }

  public async approvePending(
    locationId: number,
    adminId: number,
  ): Promise<void> {
    await this.requests.update(
      { locationId, status: PENDING },
      { status: APPROVED, decidedBy: adminId, decidedAt: new Date() },
    );
  }

  /** False when someone else decided first. */
  public async reject(
    id: number,
    adminId: number,
    rejectReason: string,
  ): Promise<boolean> {
    const { affected } = await this.requests.update(
      { id, status: PENDING },
      {
        status: REJECTED,
        rejectReason,
        decidedBy: adminId,
        decidedAt: new Date(),
      },
    );
    return Boolean(affected);
  }

  public countPending(): Promise<number> {
    return this.query().andWhere('r.status = :PENDING', { PENDING }).getCount();
  }

  public async findForAdmin({
    status,
    search,
    page = 1,
    limit = 10,
  }: GetUnlockRequestsDto) {
    const qb = this.query();
    if (status) qb.andWhere('r.status = :status', { status });
    if (search)
      qb.andWhere(
        `(l.name LIKE :kw ${ANY_CASE} OR up.fullName LIKE :kw ${ANY_CASE}
          OR u.email LIKE :kw ${ANY_CASE})`,
        { kw: contains(search) },
      );
    const total = await qb.getCount();
    // The queue is served in order; anything else is history.
    const order = status === PENDING ? 'ASC' : 'DESC';
    const rows = await qb
      .select([
        'r.id AS id',
        'r.message AS message',
        'r.status AS status',
        'r.rejectReason AS rejectReason',
        'r.createdAt AS createdAt',
        'r.decidedAt AS decidedAt',
        'l.id AS locationId',
        'l.name AS locationName',
        'l.isLocked AS isLocked',
        'l.lockReason AS lockReason',
        'l.lockedAt AS lockedAt',
        'r.ownerId AS ownerId',
        'up.fullName AS fullName',
        'u.email AS email',
        'up.phoneNumber AS phoneNumber',
      ])
      .orderBy('r.createdAt', order)
      .addOrderBy('r.id', order)
      .offset((page - 1) * limit)
      .limit(limit)
      .getRawMany<UnlockRequestRow>();
    return {
      rows,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  }

  private query() {
    return this.requests
      .createQueryBuilder('r')
      .innerJoin(TBLocation, 'l', 'l.id = r.locationId AND l.deletedAt IS NULL')
      .leftJoin(TBUserDefault, 'u', 'u.id = r.ownerId')
      .leftJoin(TBUserProfile, 'up', 'up.id = u.userProfileId')
      .where('r.deletedAt IS NULL');
  }
}
