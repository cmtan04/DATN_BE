import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThanOrEqual, Repository } from 'typeorm';
import { UnlockRequestStatus } from '@/assets/enum/location.enum';
import { UserRole, UserStatus } from '@/assets/enum/user.enum';
import { GetUnlockRequestsDto } from '@/dtos/location-unlock.dto';
import { TBAccountUnlockRequest } from '@/entities/user/account_unlock_request.entity';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBUserProfile } from '@/entities/user/user_profile.entity';
import { ANY_CASE, contains } from '@/utils/search.util';

const { PENDING, APPROVED, REJECTED } = UnlockRequestStatus;

export interface AccountUnlockRow {
  id: number;
  message: string;
  status: UnlockRequestStatus;
  rejectReason: string | null;
  createdAt: Date;
  decidedAt: Date | null;
  userId: number;
  fullName: string | null;
  email: string;
  phoneNumber: string | null;
  userRole: UserRole;
  userStatus: UserStatus;
  lockReason: string | null;
  lockedAt: Date | null;
}

/** Whoever writes here locks the user first, so writers take turns. */
@Injectable()
export class AccountUnlockRepository {
  constructor(
    @InjectRepository(TBAccountUnlockRequest)
    private readonly requests: Repository<TBAccountUnlockRequest>,
  ) {}

  public lockUser(id: number): Promise<TBUserDefault | null> {
    return this.requests.manager.findOne(TBUserDefault, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
  }

  public find(id: number): Promise<TBAccountUnlockRequest | null> {
    return this.requests.findOneBy({ id });
  }

  /** Accounts blocked before lockedAt existed have none: any request counts. */
  public findLatest(
    userId: number,
    lockedAt?: Date | null,
  ): Promise<TBAccountUnlockRequest | null> {
    return this.requests.findOne({
      where: {
        userId,
        ...(lockedAt && { createdAt: MoreThanOrEqual(lockedAt) }),
      },
      order: { id: 'DESC' },
    });
  }

  public hasPending(userId: number): Promise<boolean> {
    return this.requests.existsBy({ userId, status: PENDING });
  }

  public create(
    userId: number,
    message: string,
  ): Promise<TBAccountUnlockRequest> {
    return this.requests.save(
      this.requests.create({
        userId,
        message,
        status: PENDING,
        // Compared with lockedAt, which this clock wrote too.
        createdAt: new Date(),
      }),
    );
  }

  /** Accepts without a reject reason. False when nothing was waiting. */
  public async decide(
    which: { id: number } | { userId: number },
    adminId: number,
    rejectReason: string | null,
  ): Promise<boolean> {
    const { affected } = await this.requests.update(
      { ...which, status: PENDING },
      {
        status: rejectReason === null ? APPROVED : REJECTED,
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
        `(up.fullName LIKE :kw ${ANY_CASE} OR u.email LIKE :kw ${ANY_CASE})`,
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
        'u.id AS userId',
        'up.fullName AS fullName',
        'u.email AS email',
        'up.phoneNumber AS phoneNumber',
        'u.userRole AS userRole',
        'u.status AS userStatus',
        'u.lockReason AS lockReason',
        'u.lockedAt AS lockedAt',
      ])
      .orderBy('r.createdAt', order)
      .addOrderBy('r.id', order)
      .offset((page - 1) * limit)
      .limit(limit)
      .getRawMany<AccountUnlockRow>();
    return {
      rows,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  }

  private query() {
    return this.requests
      .createQueryBuilder('r')
      .innerJoin(TBUserDefault, 'u', 'u.id = r.userId AND u.deletedAt IS NULL')
      .leftJoin(TBUserProfile, 'up', 'up.id = u.userProfileId')
      .where('r.deletedAt IS NULL');
  }
}
