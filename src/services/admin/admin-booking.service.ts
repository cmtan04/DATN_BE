import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  BookingStatus,
  NoShowState,
  PaymentStatus,
} from '@/assets/enum/payment.enum';
import { AdminBookingsQueryDto } from '@/dtos/booking-closure.dto';
import { AdminUpdateLocationStatusDto } from '@/dtos/admin/moderation.dto';
import { TBBooking } from '@/entities/booking.entity';
import { TBLocation } from '@/entities/location/location.entity';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBUserProfile } from '@/entities/user/user_profile.entity';
import { BookingProcessService } from '@/services/bookingProcess.service';
import { SETTLED } from '@/services/report.service';
import {
  isCancelledByAdmin,
  ownerNoShowStats,
  STAY_END,
} from '@/utils/booking-closure.util';
import { errorName } from '@/utils/db-error.util';
import { ANY_CASE, contains } from '@/utils/search.util';
import { AdminModerationService } from './admin-moderation.service';
import { appError } from '@common/errors/app-error';

/** One request must not run for minutes; the admin repeats it for the rest. */
const MAX_CANCELLATIONS = 200;

interface RawAdminBooking extends Pick<
  TBBooking,
  | 'id'
  | 'bookingCode'
  | 'userId'
  | 'status'
  | 'noShowState'
  | 'noShowAt'
  | 'noShowBy'
  | 'arrivalNote'
  | 'cancelReason'
  | 'cancelledBy'
  | 'startDate'
  | 'endDate'
  | 'startTime'
  | 'endTime'
  | 'totalAmount'
  | 'bookingType'
  | 'createdAt'
> {
  depositAmount: number | null;
  locationId: number;
  locationName: string | null;
  guestName: string | null;
  guestEmail: string | null;
  guestPhone: string | null;
  ownerId: number | null;
  ownerName: string | null;
}

@Injectable()
export class AdminBookingService {
  private readonly logger = new Logger(AdminBookingService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly bookingProcess: BookingProcessService,
    private readonly moderation: AdminModerationService,
  ) {}

  public async getBookings(query: AdminBookingsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const manager = this.dataSource.manager;
    // Deleted places and accounts stay visible: their bookings still count.
    const qb = manager
      .createQueryBuilder(TBBooking, 'b')
      .leftJoin(TBLocation, 'l', 'l.id = b.locationId')
      .leftJoin(TBUserDefault, 'u', 'u.id = b.userId')
      .leftJoin(TBUserProfile, 'up', 'up.id = u.userProfileId')
      .leftJoin(TBUserDefault, 'o', 'o.id = l.ownerId')
      .leftJoin(TBUserProfile, 'op', 'op.id = o.userProfileId');
    for (const key of ['status', 'noShowState', 'locationId'] as const)
      if (query[key] !== undefined)
        qb.andWhere(`b.${key} = :${key}`, { [key]: query[key] });
    if (query.search)
      qb.andWhere(
        `(b.bookingCode LIKE :kw ${ANY_CASE} OR u.email LIKE :kw ${ANY_CASE}
          OR up.fullName LIKE :kw ${ANY_CASE} OR op.fullName LIKE :kw ${ANY_CASE})`,
        { kw: contains(query.search) },
      );
    const total = await qb.getCount();
    const rows = await qb
      .select(
        [
          'id',
          'bookingCode',
          'userId',
          'status',
          'noShowState',
          'noShowAt',
          'noShowBy',
          'arrivalNote',
          'cancelReason',
          'cancelledBy',
          'startDate',
          'endDate',
          'startTime',
          'endTime',
          'totalAmount',
          'bookingType',
          'createdAt',
          'locationId',
        ].map((column) => `b.${column} AS ${column}`),
      )
      .addSelect([
        'l.name AS locationName',
        'l.ownerId AS ownerId',
        'up.fullName AS guestName',
        'up.phoneNumber AS guestPhone',
        'u.email AS guestEmail',
        'op.fullName AS ownerName',
        `(SELECT p.amount FROM tb_payment p
          WHERE p.bookingId = b.id AND p.status IN (${SETTLED}) AND p.deletedAt IS NULL
          ORDER BY p.id DESC LIMIT 1) AS depositAmount`,
      ])
      .orderBy(
        query.sortBy === 'amount' ? 'b.totalAmount' : 'b.createdAt',
        query.sortOrder ?? 'DESC',
      )
      .addOrderBy('b.id', query.sortOrder ?? 'DESC')
      .offset((page - 1) * limit)
      .limit(limit)
      .getRawMany<RawAdminBooking>();
    const stats = await ownerNoShowStats(
      manager,
      rows.flatMap(({ ownerId }) => (ownerId ? [ownerId] : [])),
    );
    return {
      data: rows.map((row) => ({
        id: row.id,
        bookingCode: row.bookingCode,
        bookingType: row.bookingType,
        createdAt: row.createdAt,
        status: row.status,
        noShowState: row.noShowState,
        noShowAt: row.noShowAt,
        noShowReportedByOwner: row.noShowBy !== null,
        arrivalNote: row.arrivalNote,
        cancelReason: row.cancelReason,
        cancelledByAdmin: isCancelledByAdmin(row),
        startDate: row.startDate,
        endDate: row.endDate,
        startTime: row.startTime,
        endTime: row.endTime,
        totalAmount: Number(row.totalAmount),
        depositAmount: Number(row.depositAmount ?? 0),
        location: { id: row.locationId, name: row.locationName },
        guest: {
          id: row.userId,
          fullName: row.guestName,
          email: row.guestEmail,
          phone: row.guestPhone,
        },
        owner: {
          id: row.ownerId,
          fullName: row.ownerName,
          ...(stats.get(row.ownerId ?? 0) ?? {
            reportedNoShowCount: 0,
            finishedCount: 0,
          }),
        },
      })),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
        disputedCount: await manager.countBy(TBBooking, {
          noShowState: NoShowState.DISPUTED,
        }),
      },
    };
  }

  public async cancel(id: number, adminId: number, reason: string) {
    const { bookingCode, bookingStatus, refundAmount, refundRequestId } =
      await this.bookingProcess.cancelByAdmin(id, adminId, reason);
    return { bookingCode, bookingStatus, refundAmount, refundRequestId };
  }

  // ─── Locking a place ──────────────────────────────

  public async getUpcoming(locationId: number) {
    const exists = await this.dataSource.manager.existsBy(TBLocation, {
      id: locationId,
    });
    if (!exists) throw appError('LOCATION_NOT_FOUND');
    const totals = await this.upcoming(locationId)
      .leftJoin(
        'tb_payment',
        'p',
        'p.bookingId = b.id AND p.status = :paid AND p.deletedAt IS NULL',
        { paid: PaymentStatus.PAID },
      )
      .select('COUNT(DISTINCT b.id)', 'count')
      .addSelect('COUNT(DISTINCT p.bookingId)', 'paidCount')
      .addSelect('SUM(p.amount)', 'depositTotal')
      .getRawOne<
        Record<'count' | 'paidCount' | 'depositTotal', string | null>
      >();
    return {
      count: Number(totals?.count ?? 0),
      paidCount: Number(totals?.paidCount ?? 0),
      depositTotal: Number(totals?.depositTotal ?? 0),
    };
  }

  public async updateLocationStatus(
    locationId: number,
    dto: AdminUpdateLocationStatusDto,
    adminId: number,
  ) {
    // Committed first: from here on nobody can book this place any more.
    const location = await this.moderation.updateLocationStatus(
      locationId,
      dto,
      adminId,
    );
    if (!dto.isLocked || !dto.cancelBookings || !dto.lockReason)
      return location;

    const rows = await this.upcoming(locationId)
      .select('b.id')
      .orderBy('b.id')
      .take(MAX_CANCELLATIONS)
      .getMany();
    const failed: number[] = [];
    let cancelled = 0;
    for (const { id } of rows)
      try {
        // payOS links are left to the scheduler, one slow call each.
        await this.bookingProcess.cancelByAdmin(
          id,
          adminId,
          dto.lockReason,
          true,
        );
        cancelled++;
      } catch (error) {
        // The guest arrived or someone else cancelled it in the meantime.
        if (error instanceof ConflictException) continue;
        this.logger.error(
          `Could not cancel booking ${id}: ${errorName(error)}`,
        );
        failed.push(id);
      }
    const left = await this.upcoming(locationId).getCount();
    return {
      ...location,
      bookings: {
        cancelled,
        failed,
        remaining: left,
      },
    };
  }

  /** The preview and the cancellation must mean the same bookings. */
  private upcoming(locationId: number) {
    return this.dataSource.manager
      .createQueryBuilder(TBBooking, 'b')
      .where('b.locationId = :locationId', { locationId })
      .andWhere('b.status IN (:...open)', {
        open: [
          BookingStatus.CREATED,
          BookingStatus.PENDING_PAYMENT,
          BookingStatus.CONFIRMED,
        ],
      })
      .andWhere(`${STAY_END} > :now`, { now: new Date() });
  }
}
