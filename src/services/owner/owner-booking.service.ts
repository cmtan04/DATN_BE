import { resolveReportPeriod } from '@/utils/report-period.util';
import {
  bookingsWithGuest,
  CustomerRow,
  groupByCustomer,
  toCustomer,
  hideClosedContacts,
} from '@/utils/customer-stats.util';
import { guestContact } from '@/utils/contact-visibility.util';
import { ANY_CASE, contains } from '@/utils/search.util';
import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TBBooking } from '@/entities/booking.entity';
import { TBLocation } from '@/entities/location/location.entity';
import { TBPayment } from '@/entities/payment.entity';
import { TBRefundRequest } from '@/entities/refund_request.entity';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBUserProfile } from '@/entities/user/user_profile.entity';
import {
  BookingStatus,
  BookingType,
  NoShowState,
} from '@/assets/enum/payment.enum';
import {
  canReportNoShow,
  isCancelledByAdmin,
} from '@/utils/booking-closure.util';
import { guestRefundStatus } from '@/utils/bank-transfer.util';
import {
  GetOwnerBookingsQueryDto,
  GetOwnerCalendarQueryDto,
  GetOwnerCustomersQueryDto,
} from '@/dtos/owner/owner-booking.dto';

interface RawOwnerBookingRow {
  id: number;
  bookingCode: string;
  bookingType: BookingType;
  locationId: number;
  locationName: string;
  userId: number;
  guestName: string | null;
  guestEmail: string | null;
  guestPhone: string | null;
  startDate: Date;
  endDate: Date;
  startTime: Date | null;
  endTime: Date | null;
  roomNumber: number;
  note: string | null;
  status: number;
  totalAmount: string | number;
  quotedDepositAmount: string | number | null;
  currency: string;
  checkedInAt: Date | null;
  checkedOutAt: Date | null;
  createdAt: Date;
  cancelledBy: number | null;
  cancelReason: string | null;
  noShowState: NoShowState | null;
  noShowAt: Date | null;
}

@Injectable()
export class OwnerBookingService {
  constructor(
    @InjectRepository(TBBooking)
    private readonly bookingRepo: Repository<TBBooking>,
    @InjectRepository(TBLocation)
    private readonly locationRepo: Repository<TBLocation>,
    @InjectRepository(TBPayment)
    private readonly paymentRepo: Repository<TBPayment>,
    @InjectRepository(TBRefundRequest)
    private readonly refundRepo: Repository<TBRefundRequest>,
  ) {}

  public async getOwnerBookings(
    ownerId: number,
    query: GetOwnerBookingsQueryDto,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    const countsRaw = await this.bookingRepo
      .createQueryBuilder('b')
      .innerJoin(TBLocation, 'l', 'l.id = b.locationId AND l.deletedAt IS NULL')
      .select('b.status', 'status')
      .addSelect('COUNT(*)', 'cnt')
      .where('l.ownerId = :ownerId', { ownerId })
      .andWhere('b.deletedAt IS NULL')
      .groupBy('b.status')
      .getRawMany<{ status: string | number; cnt: string | number }>();

    const statusCounts: Record<string, number> = {
      created: 0,
      pending_payment: 0,
      confirmed: 0,
      cancelled: 0,
      completed: 0,
      checked_in: 0,
      no_show: 0,
    };
    const statusMap: Record<number, string> = {
      [BookingStatus.CREATED]: 'created',
      [BookingStatus.PENDING_PAYMENT]: 'pending_payment',
      [BookingStatus.CONFIRMED]: 'confirmed',
      [BookingStatus.CANCELLED]: 'cancelled',
      [BookingStatus.COMPLETED]: 'completed',
      [BookingStatus.CHECKED_IN]: 'checked_in',
      [BookingStatus.NO_SHOW]: 'no_show',
    };
    for (const row of countsRaw) {
      const key = statusMap[Number(row.status)];
      if (key) statusCounts[key] = Number(row.cnt);
    }

    const qb = this.bookingRepo
      .createQueryBuilder('b')
      .innerJoin(TBLocation, 'l', 'l.id = b.locationId AND l.deletedAt IS NULL')
      .leftJoin(TBUserDefault, 'u', 'u.id = b.userId AND u.deletedAt IS NULL')
      .leftJoin(
        TBUserProfile,
        'up',
        'up.id = u.userProfileId AND up.deletedAt IS NULL',
      )
      .where('l.ownerId = :ownerId', { ownerId })
      .andWhere('b.deletedAt IS NULL');

    if (query.status !== undefined) {
      qb.andWhere('b.status = :status', { status: query.status });
    }
    if (query.bookingType) {
      qb.andWhere('b.bookingType = :bookingType', {
        bookingType: query.bookingType,
      });
    }
    if (query.locationId !== undefined) {
      qb.andWhere('b.locationId = :locationId', {
        locationId: query.locationId,
      });
    }
    if (query.fromDate) {
      qb.andWhere('b.endDate >= :fromDate', { fromDate: query.fromDate });
    }
    if (query.toDate) {
      qb.andWhere('b.startDate <= :toDate', { toDate: query.toDate });
    }
    if (query.search?.trim()) {
      const kw = contains(query.search.trim());
      qb.andWhere(
        `(b.bookingCode LIKE :kw ${ANY_CASE} OR l.name LIKE :kw ${ANY_CASE} OR up.fullName LIKE :kw ${ANY_CASE})`,
        { kw },
      );
    }

    const total = await qb.getCount();

    const rows = await qb
      .clone()
      .select([
        'b.id AS id',
        'b.bookingCode AS bookingCode',
        'b.bookingType AS bookingType',
        'b.locationId AS locationId',
        'l.name AS locationName',
        'b.userId AS userId',
        'up.fullName AS guestName',
        'u.email AS guestEmail',
        'up.phoneNumber AS guestPhone',
        'b.startDate AS startDate',
        'b.endDate AS endDate',
        'b.startTime AS startTime',
        'b.endTime AS endTime',
        'b.roomNumber AS roomNumber',
        'b.note AS note',
        'b.status AS status',
        'b.totalAmount AS totalAmount',
        'b.quotedDepositAmount AS quotedDepositAmount',
        'b.currency AS currency',
        'b.checkedInAt AS checkedInAt',
        'b.checkedOutAt AS checkedOutAt',
        'b.createdAt AS createdAt',
        'b.cancelledBy AS cancelledBy',
        'b.cancelReason AS cancelReason',
        'b.noShowState AS noShowState',
        'b.noShowAt AS noShowAt',
      ])
      .orderBy(
        query.sortBy === 'amount' ? 'b.totalAmount' : 'b.createdAt',
        query.sortOrder ?? 'DESC',
      )
      .addOrderBy('b.id', query.sortOrder ?? 'DESC')
      .offset((page - 1) * limit)
      .limit(limit)
      .getRawMany<RawOwnerBookingRow>();

    return {
      data: rows.map((r) => {
        const contact = guestContact(r, r.guestEmail, r.guestPhone);
        return {
          id: Number(r.id),
          bookingCode: r.bookingCode,
          bookingType: r.bookingType,
          locationId: Number(r.locationId),
          locationName: r.locationName,
          guest: {
            id: Number(r.userId),
            fullName: r.guestName ?? null,
            ...contact.guest,
          },
          contactOpensAt: contact.contactOpensAt,
          startDate: r.startDate,
          endDate: r.endDate,
          startTime: r.startTime,
          endTime: r.endTime,
          roomNumber: Number(r.roomNumber),
          note: r.note,
          status: Number(r.status),
          totalAmount: Number(r.totalAmount),
          depositAmount: Number(r.quotedDepositAmount ?? 0),
          currency: r.currency,
          checkedInAt: r.checkedInAt,
          checkedOutAt: r.checkedOutAt,
          createdAt: r.createdAt,
          ...this.closureView(r),
        };
      }),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
      statusCounts,
    };
  }

  public async getOwnerBookingDetail(ownerId: number, bookingCode: string) {
    const booking = await this.bookingRepo.findOne({
      where: { bookingCode: bookingCode.trim().toUpperCase() },
    });
    if (!booking) {
      throw new NotFoundException('Khong tim thay don dat phong');
    }
    const location = await this.locationRepo.findOne({
      where: { id: booking.locationId },
    });
    if (!location || location.ownerId !== ownerId) {
      throw new ForbiddenException('Ban khong co quyen xem don dat phong nay');
    }

    const userRepo = this.bookingRepo.manager.getRepository(TBUserDefault);
    const profileRepo = this.bookingRepo.manager.getRepository(TBUserProfile);
    const guest = await userRepo.findOne({ where: { id: booking.userId } });
    const profile = guest?.userProfileId
      ? await profileRepo.findOne({ where: { id: guest.userProfileId } })
      : null;

    const latestPayment = await this.paymentRepo.findOne({
      where: { bookingId: booking.id },
      order: { createdAt: 'DESC' },
    });
    const latestRefund = await this.refundRepo.findOne({
      where: { bookingId: booking.id },
      order: { createdAt: 'DESC' },
    });

    const contact = guestContact(booking, guest?.email, profile?.phoneNumber);

    return {
      id: booking.id,
      bookingCode: booking.bookingCode,
      bookingType: booking.bookingType,
      status: booking.status,
      startDate: booking.startDate,
      endDate: booking.endDate,
      startTime: booking.startTime,
      endTime: booking.endTime,
      roomNumber: booking.roomNumber,
      note: booking.note,
      totalAmount: Number(booking.totalAmount),
      depositAmount: Number(booking.quotedDepositAmount ?? 0),
      currency: booking.currency,
      checkedInAt: booking.checkedInAt,
      checkedOutAt: booking.checkedOutAt,
      createdAt: booking.createdAt,
      ...this.closureView(booking),
      location: {
        id: location.id,
        name: location.name,
      },
      guest: {
        id: guest?.id ?? booking.userId,
        fullName: profile?.fullName ?? null,
        ...contact.guest,
      },
      contactOpensAt: contact.contactOpensAt,
      payment: latestPayment
        ? {
            id: latestPayment.id,
            status: latestPayment.status,
            amount: Number(latestPayment.amount),
            paidAt: latestPayment.paidAt ?? null,
          }
        : null,
      refund: latestRefund
        ? {
            id: latestRefund.id,
            status: guestRefundStatus(latestRefund.status),
            amount: Number(latestRefund.refundAmount),
          }
        : null,
    };
  }

  /** Everyone who ever booked one of the owner's places. */
  public async getOwnerCustomers(
    ownerId: number,
    query: GetOwnerCustomersQueryDto,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const order = query.sortOrder ?? 'DESC';
    const qb = bookingsWithGuest(this.bookingRepo).where(
      'l.ownerId = :ownerId AND l.deletedAt IS NULL',
      { ownerId },
    );
    if (query.status !== undefined)
      qb.andWhere('u.status = :status', { status: query.status });
    if (query.search?.trim())
      qb.andWhere(
        // Not by email or phone: a match would reveal a hidden contact.
        `up.fullName LIKE :kw ${ANY_CASE}`,
        { kw: contains(query.search.trim()) },
      );
    const counted = await qb
      .clone()
      .select('COUNT(DISTINCT b.userId)', 'total')
      .getRawOne<{ total: string }>();
    const total = Number(counted?.total ?? 0);
    const rows = await groupByCustomer(qb)
      .orderBy(
        query.sortBy === 'amount' ? 'totalAmount' : 'lastBookingAt',
        order,
      )
      .addOrderBy('b.userId', order)
      .offset((page - 1) * limit)
      .limit(limit)
      .getRawMany<CustomerRow>();
    return {
      data: await hideClosedContacts(
        this.bookingRepo,
        ownerId,
        rows.map(toCustomer),
      ),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  }

  /** The guest's own words (arrivalNote) are for the admin only. */
  private closureView(
    booking: Pick<
      TBBooking,
      | 'userId'
      | 'status'
      | 'bookingType'
      | 'cancelledBy'
      | 'cancelReason'
      | 'noShowState'
      | 'noShowAt'
    > &
      Parameters<typeof canReportNoShow>[0],
  ) {
    return {
      cancelledByAdmin: isCancelledByAdmin(booking),
      // What a guest wrote when cancelling is not meant for the owner.
      cancelReason: isCancelledByAdmin(booking) ? booking.cancelReason : null,
      noShowState: booking.noShowState,
      noShowAt: booking.noShowAt,
      canReportNoShow: canReportNoShow(booking),
    };
  }

  public async getOwnerCalendar(
    ownerId: number,
    query: GetOwnerCalendarQueryDto,
  ) {
    // With one date only, the calendar runs to the edge of that date's month.
    const only =
      query.fromDate && query.toDate
        ? undefined
        : (query.fromDate ?? query.toDate);
    const month = resolveReportPeriod(
      {},
      only
        ? resolveReportPeriod({ fromDate: only, toDate: only }).start
        : undefined,
    );
    const fromDate = query.fromDate ?? month.fromDate;
    const toDate = query.toDate ?? month.toDate;

    const locQb = this.locationRepo
      .createQueryBuilder('l')
      .select(['l.id', 'l.name', 'l.quantity', 'l.isActive', 'l.isLocked'])
      .where('l.ownerId = :ownerId', { ownerId })
      .andWhere('l.deletedAt IS NULL');

    if (query.locationId !== undefined) {
      locQb.andWhere('l.id = :locationId', { locationId: query.locationId });
    }
    const locations = await locQb.getMany();
    const locationIds = locations.map((l) => l.id);

    if (locationIds.length === 0) {
      return { fromDate, toDate, locations: [], bookings: [] };
    }

    const bookings = await this.bookingRepo
      .createQueryBuilder('b')
      .where('b.locationId IN (:...locationIds)', { locationIds })
      .andWhere('b.deletedAt IS NULL')
      .andWhere('b.status != :cancelled', {
        cancelled: BookingStatus.CANCELLED,
      })
      .andWhere('b.startDate <= :toDate AND b.endDate >= :fromDate', {
        fromDate,
        toDate,
      })
      .select([
        'b.id',
        'b.bookingCode',
        'b.locationId',
        'b.bookingType',
        'b.startDate',
        'b.endDate',
        'b.startTime',
        'b.endTime',
        'b.roomNumber',
        'b.status',
      ])
      .orderBy('b.startDate', 'ASC')
      .getMany();

    return {
      fromDate,
      toDate,
      locations,
      bookings,
    };
  }
}
