import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Not, Repository } from 'typeorm';
import { TBBooking } from '@/entities/booking.entity';
import { TBLocation } from '@/entities/location/location.entity';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBRefundRequest } from '@/entities/refund_request.entity';
import {
  BookingStatus,
  PaymentStatus,
  PayoutStatus,
  RefundStatus,
} from '@/assets/enum/payment.enum';
import { OwnerApplicationStatus, UserRole } from '@/assets/enum/user.enum';
import { TBOwnerApplication } from '@/entities/user/owner_application.entity';
import { TBOwnerPayout } from '@/entities/owner_payout.entity';
import { ReportQueryDto } from '@/dtos/report.dto';
import {
  buildSeries,
  countRoomDays,
  OccupyingBooking,
  percentage,
  ReportPeriod,
  resolveReportPeriod,
} from '@/utils/report-period.util';
import {
  bookingsWithGuest,
  CustomerRow,
  groupByCustomer,
  hideClosedContacts,
  toCustomer,
} from '@/utils/customer-stats.util';

const csvCell = (value: string | number | null | undefined): string => {
  const raw = value === null || value === undefined ? '' : String(value);
  // Numbers stay numbers: platform revenue can be negative.
  const safe =
    typeof value === 'string' && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
};

const toCsv = (
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
): string => {
  const lines = [
    headers.map(csvCell).join(','),
    ...rows.map((row) => row.map(csvCell).join(',')),
  ];
  return `\uFEFF${lines.join('\r\n')}`;
};

/** Payments whose money really reached the platform. */
export const SETTLED = [
  PaymentStatus.PAID,
  PaymentStatus.REFUND_PENDING,
  PaymentStatus.REFUNDED,
].join(', ');

const VN_DAY = (instant: string) =>
  `DATE_FORMAT(DATE_ADD(${instant}, INTERVAL 7 HOUR), '%Y-%m-%d')`;

/** What the guest really paid online; older bookings lack some columns. */
const DEPOSIT = `COALESCE(
  (SELECT p.amount FROM tb_payment p
   WHERE p.bookingId = b.id AND p.status IN (${SETTLED}) AND p.deletedAt IS NULL
   ORDER BY p.id DESC LIMIT 1),
  b.quotedDepositAmount,
  ROUND(b.totalAmount * 0.15))`;

const STATUS_NAMES = {
  [BookingStatus.CREATED]: 'created',
  [BookingStatus.PENDING_PAYMENT]: 'pending_payment',
  [BookingStatus.CONFIRMED]: 'confirmed',
  [BookingStatus.CANCELLED]: 'cancelled',
  [BookingStatus.COMPLETED]: 'completed',
  [BookingStatus.CHECKED_IN]: 'checked_in',
  [BookingStatus.NO_SHOW]: 'no_show',
} as const;

/** How many bookings or guests the short lists show. */
const RECENT = 5;

interface MoneyRow {
  locationId: number;
  locationName: string;
  day: string;
  amount: number;
  bookings: number;
}

@Injectable()
export class ReportService {
  constructor(
    @InjectRepository(TBBooking)
    private readonly bookingRepo: Repository<TBBooking>,
    @InjectRepository(TBLocation)
    private readonly locationRepo: Repository<TBLocation>,
    @InjectRepository(TBUserDefault)
    private readonly userRepo: Repository<TBUserDefault>,
    @InjectRepository(TBRefundRequest)
    private readonly refundRepo: Repository<TBRefundRequest>,
    @InjectRepository(TBOwnerApplication)
    private readonly ownerAppRepo: Repository<TBOwnerApplication>,
  ) {}

  /**
   * Sums one kind of money per location and Vietnam day. `instant` says when
   * the money counts; every caller passes constants, never user input.
   */
  private async sumMoney(
    source: string,
    instant: string,
    amount: string,
    period: ReportPeriod,
    filter: { ownerColumn?: string; ownerId?: number; locationId?: number },
  ): Promise<MoneyRow[]> {
    const params: unknown[] = [period.start, period.end];
    let where = `${instant} >= ? AND ${instant} < ?`;
    if (filter.ownerColumn) {
      where += ` AND ${filter.ownerColumn} = ?`;
      params.push(filter.ownerId);
    }
    if (filter.locationId) {
      where += ' AND b.locationId = ?';
      params.push(filter.locationId);
    }
    const rows: Record<keyof MoneyRow, string | number>[] =
      await this.bookingRepo.query(
        `SELECT b.locationId, l.name AS locationName, ${VN_DAY(instant)} AS day,
           SUM(${amount}) AS amount, COUNT(*) AS bookings
         FROM ${source}
         JOIN tb_location l ON l.id = b.locationId
         WHERE ${where}
         GROUP BY b.locationId, l.name, day`,
        params,
      );
    return rows.map((row) => ({
      locationId: Number(row.locationId),
      locationName: String(row.locationName),
      day: String(row.day),
      amount: Number(row.amount),
      bookings: Number(row.bookings),
    }));
  }

  private sumPayouts(
    period: ReportPeriod,
    filter: { ownerId?: number; locationId?: number },
  ): Promise<MoneyRow[]> {
    return this.sumMoney(
      'tb_owner_payout o JOIN tb_booking b ON b.id = o.bookingId AND o.deletedAt IS NULL',
      'o.createdAt',
      'o.amount',
      period,
      {
        ...filter,
        ownerColumn: filter.ownerId === undefined ? undefined : 'o.ownerId',
      },
    );
  }

  /**
   * Owner revenue: the part guests pay on site, counted at check-out, plus the
   * owner's half of cancellation fees, counted when the guest cancels.
   */
  private async getOwnerMoney(
    ownerId: number,
    period: ReportPeriod,
    locationId?: number,
  ) {
    const [completed, cancelled] = await Promise.all([
      this.sumMoney(
        `(SELECT * FROM tb_booking WHERE status = ${BookingStatus.COMPLETED}
           AND deletedAt IS NULL) b`,
        "COALESCE(b.checkedOutAt, TIMESTAMP(b.endDate, '05:00:00'))",
        `b.totalAmount - ${DEPOSIT}`,
        period,
        { ownerColumn: 'l.ownerId', ownerId, locationId },
      ),
      this.sumPayouts(period, { ownerId, locationId }),
    ]);
    const sum = (rows: MoneyRow[]) =>
      rows.reduce((total, { amount }) => total + amount, 0);
    const completedRevenue = sum(completed);
    const cancellationRevenue = sum(cancelled);
    return {
      items: this.toItems([
        ...completed,
        ...cancelled.map((row) => ({ ...row, bookings: 0 })),
      ]),
      revenueByDay: this.byDay([...completed, ...cancelled]),
      completedRevenue,
      cancellationRevenue,
      totalRevenue: completedRevenue + cancellationRevenue,
    };
  }

  private byDay(rows: MoneyRow[]): Map<string, number> {
    const result = new Map<string, number>();
    for (const { day, amount } of rows)
      result.set(day, (result.get(day) ?? 0) + amount);
    return result;
  }

  private toItems(rows: MoneyRow[]) {
    const items = new Map<
      number,
      {
        locationId: number;
        locationName: string;
        bookingCount: number;
        totalRevenue: number;
      }
    >();
    for (const { locationId, locationName, amount, bookings } of rows) {
      const item = items.get(locationId) ?? {
        locationId,
        locationName,
        bookingCount: 0,
        totalRevenue: 0,
      };
      item.bookingCount += bookings;
      item.totalRevenue += amount;
      items.set(locationId, item);
    }
    return [...items.values()].sort((a, b) => b.totalRevenue - a.totalRevenue);
  }

  private toPeriodView({ fromDate, toDate, groupBy }: ReportPeriod) {
    return { fromDate, toDate, groupBy };
  }

  private findOwnerLocations(ownerId: number, locationId?: number) {
    return this.locationRepo.find({
      where: { ownerId, id: locationId },
      select: ['id', 'name', 'quantity', 'isActive', 'isLocked'],
    });
  }

  /** Room-days sold per day, out of `totalRooms` rooms. */
  private async getRoomDays(
    locations: Pick<TBLocation, 'id' | 'quantity'>[],
    period: ReportPeriod,
  ) {
    const quantities = new Map(
      locations.map(({ id, quantity }) => [id, Number(quantity || 0)]),
    );
    const totalRooms = [...quantities.values()].reduce((a, b) => a + b, 0);
    const bookings = await this.bookingRepo
      .createQueryBuilder('b')
      .select('b.locationId', 'locationId')
      .addSelect('b.bookingType', 'bookingType')
      .addSelect("DATE_FORMAT(b.startDate, '%Y-%m-%d')", 'startDate')
      .addSelect("DATE_FORMAT(b.endDate, '%Y-%m-%d')", 'endDate')
      .addSelect('b.startTime', 'startTime')
      .addSelect('b.roomNumber', 'roomNumber')
      .where({
        locationId: In([...quantities.keys()]),
        status: In([
          BookingStatus.CONFIRMED,
          BookingStatus.CHECKED_IN,
          BookingStatus.COMPLETED,
          // The room was kept for the guest all the same.
          BookingStatus.NO_SHOW,
        ]),
      })
      // An hourly startDate may be one day off, hence the extra day.
      .andWhere('b.startDate <= DATE_ADD(:to, INTERVAL 1 DAY)', {
        to: period.toDate,
      })
      .andWhere('b.endDate >= DATE_SUB(:from, INTERVAL 1 DAY)', {
        from: period.fromDate,
      })
      .getRawMany<OccupyingBooking>();
    return {
      totalRooms,
      roomDays: countRoomDays(period.days, quantities, bookings),
    };
  }

  /** Bookings made in the period, per status and per Vietnam day. */
  private async getBookingCounts(period: ReportPeriod, locationIds?: number[]) {
    const query = this.bookingRepo
      .createQueryBuilder('b')
      .select('b.status', 'status')
      .addSelect(VN_DAY('b.createdAt'), 'day')
      .addSelect('COUNT(*)', 'count')
      .where('b.createdAt >= :start AND b.createdAt < :end', period);
    if (locationIds) query.andWhere({ locationId: In(locationIds) });
    const rows = await query
      .groupBy('b.status')
      .addGroupBy('day')
      .getRawMany<{ status: BookingStatus; day: string; count: string }>();

    const statusCounts = Object.fromEntries(
      Object.entries(STATUS_NAMES).map(([status, name]) => [
        name,
        rows
          .filter((row) => Number(row.status) === Number(status))
          .reduce((sum, row) => sum + Number(row.count), 0),
      ]),
    ) as Record<(typeof STATUS_NAMES)[BookingStatus], number>;
    const bookingsByDay = new Map<string, number>();
    for (const { day, count } of rows)
      bookingsByDay.set(day, (bookingsByDay.get(day) ?? 0) + Number(count));
    return { statusCounts, bookingsByDay };
  }

  /** The latest bookings of all time, so a quiet month is not an empty list. */
  private async getRecentBookings(locationIds?: number[]) {
    const query = bookingsWithGuest(this.bookingRepo).select([
      'b.id AS id',
      'b.bookingCode AS bookingCode',
      'b.status AS status',
      'b.createdAt AS createdAt',
      'l.name AS locationName',
      'up.fullName AS guestName',
    ]);
    if (locationIds) query.where({ locationId: In(locationIds) });
    return await query
      .orderBy('b.createdAt', 'DESC')
      .addOrderBy('b.id', 'DESC')
      .limit(RECENT)
      .getRawMany<{
        id: number;
        bookingCode: string;
        status: BookingStatus;
        createdAt: Date;
        locationName: string;
        guestName: string | null;
      }>();
  }

  /** Guests who booked in the period, the latest first. */
  private async getRecentCustomers(
    period: ReportPeriod,
    locationIds?: number[],
  ) {
    const query = bookingsWithGuest(this.bookingRepo).where(
      'b.createdAt >= :start AND b.createdAt < :end',
      period,
    );
    if (locationIds) query.andWhere({ locationId: In(locationIds) });
    const rows = await groupByCustomer(query)
      .orderBy('lastBookingAt', 'DESC')
      .addOrderBy('b.userId', 'DESC')
      .limit(RECENT)
      .getRawMany<CustomerRow>();
    return rows.map(toCustomer);
  }

  /** Revenue, bookings and occupancy of an owner's places. */
  private async getOwnerStats(
    locations: TBLocation[],
    ownerId: number,
    period: ReportPeriod,
    locationId?: number,
  ) {
    const [money, { totalRooms, roomDays }, { statusCounts, bookingsByDay }] =
      await Promise.all([
        this.getOwnerMoney(ownerId, period, locationId),
        this.getRoomDays(locations, period),
        this.getBookingCounts(
          period,
          locations.map(({ id }) => id),
        ),
      ]);
    const { items, revenueByDay, ...totals } = money;
    return {
      items,
      totals,
      totalRooms,
      statusCounts,
      occupancyRate: percentage(
        [...roomDays.values()].reduce((a, b) => a + b, 0),
        totalRooms * period.days.length,
      ),
      series: buildSeries(
        period,
        revenueByDay,
        roomDays,
        totalRooms,
        bookingsByDay,
      ),
    };
  }

  public async getOwnerDashboard(ownerId: number, query: ReportQueryDto) {
    const period = resolveReportPeriod(query);
    const locations = await this.findOwnerLocations(ownerId, query.locationId);
    const [stats, recentBookings] = await Promise.all([
      this.getOwnerStats(locations, ownerId, period, query.locationId),
      this.getRecentBookings(locations.map(({ id }) => id)),
    ]);
    const { statusCounts } = stats;

    return {
      period: this.toPeriodView(period),
      totalLocations: locations.length,
      activeLocations: locations.filter((l) => l.isActive && !l.isLocked)
        .length,
      totalRooms: stats.totalRooms,
      totalBookings: Object.values(statusCounts).reduce((a, b) => a + b, 0),
      completedBookings: statusCounts.completed,
      cancelledBookings: statusCounts.cancelled,
      statusCounts,
      ...stats.totals,
      occupancyRate: stats.occupancyRate,
      series: stats.series,
      recentBookings,
    };
  }

  public async getOwnerRevenueReport(ownerId: number, query: ReportQueryDto) {
    const period = resolveReportPeriod(query);
    const locations = await this.findOwnerLocations(ownerId, query.locationId);
    const [stats, recentCustomers] = await Promise.all([
      this.getOwnerStats(locations, ownerId, period, query.locationId),
      this.getRecentCustomers(
        period,
        locations.map(({ id }) => id),
      ),
    ]);
    return {
      period: this.toPeriodView(period),
      items: stats.items,
      totalBookings: stats.items.reduce((sum, i) => sum + i.bookingCount, 0),
      ...stats.totals,
      statusCounts: stats.statusCounts,
      series: stats.series,
      recentCustomers: await hideClosedContacts(
        this.bookingRepo,
        ownerId,
        recentCustomers,
      ),
    };
  }

  public async exportOwnerReportCsv(
    ownerId: number,
    query: ReportQueryDto,
  ): Promise<string> {
    const report = await this.getOwnerRevenueReport(ownerId, query);
    return toCsv(
      ['Location ID', 'Location Name', 'Booking Count', 'Total Revenue (VND)'],
      report.items.map((i) => [
        i.locationId,
        i.locationName,
        i.bookingCount,
        i.totalRevenue,
      ]),
    );
  }

  /**
   * Platform revenue: deposits received, minus refunds sent, minus the owners'
   * share of cancellation fees. A period can be negative when it refunds
   * deposits of an earlier one. PayOS money that arrived twice or in the wrong
   * amount is not attached to a payment, so it is not counted here.
   */
  private async getAdminMoney(period: ReportPeriod, locationId?: number) {
    const [deposits, refunds, payouts] = await Promise.all([
      this.sumMoney(
        `tb_payment pay JOIN tb_booking b ON b.id = pay.bookingId
           AND pay.status IN (${SETTLED}) AND pay.deletedAt IS NULL`,
        'COALESCE(pay.paidAt, pay.createdAt)',
        'pay.amount',
        period,
        { locationId },
      ),
      this.sumMoney(
        `tb_refund_request r JOIN tb_booking b ON b.id = r.bookingId
           AND r.status = '${RefundStatus.COMPLETED}' AND r.deletedAt IS NULL`,
        'COALESCE(r.processedAt, r.updatedAt)',
        '-r.refundAmount',
        period,
        { locationId },
      ),
      this.sumPayouts(period, { locationId }),
    ]);
    const rows = [
      ...deposits,
      ...refunds.map((row) => ({ ...row, bookings: 0 })),
      ...payouts.map((row) => ({ ...row, amount: -row.amount, bookings: 0 })),
    ];
    const items = this.toItems(rows);
    return {
      items,
      revenueByDay: this.byDay(rows),
      totalBookings: items.reduce((sum, i) => sum + i.bookingCount, 0),
      totalRevenue: items.reduce((sum, i) => sum + i.totalRevenue, 0),
    };
  }

  /** Money, bookings and occupancy of the whole platform or one place. */
  private async getAdminStats(period: ReportPeriod, locationId?: number) {
    const locations = await this.locationRepo.find({
      where: { id: locationId },
      select: ['id', 'quantity'],
    });
    const [money, { totalRooms, roomDays }, { statusCounts, bookingsByDay }] =
      await Promise.all([
        this.getAdminMoney(period, locationId),
        this.getRoomDays(locations, period),
        this.getBookingCounts(period, locationId ? [locationId] : undefined),
      ]);
    const { revenueByDay, ...totals } = money;
    return {
      totals,
      statusCounts,
      series: buildSeries(
        period,
        revenueByDay,
        roomDays,
        totalRooms,
        bookingsByDay,
      ),
    };
  }

  public async getAdminDashboard(query: ReportQueryDto) {
    const period = resolveReportPeriod(query);
    const [
      totalUsers,
      totalOwners,
      totalLocations,
      pendingOwnerApplications,
      pendingRefunds,
      pendingPayouts,
    ] = await Promise.all([
      this.userRepo.count({ where: { userRole: UserRole.USER } }),
      this.userRepo.count({ where: { userRole: UserRole.OWNER } }),
      this.locationRepo.count(),
      this.ownerAppRepo.count({
        where: { status: OwnerApplicationStatus.PENDING },
      }),
      this.refundRepo.count({
        where: {
          status: Not(
            In([
              RefundStatus.COMPLETED,
              RefundStatus.REJECTED,
              RefundStatus.CANCELLED,
            ]),
          ),
        },
      }),
      this.bookingRepo.manager.count(TBOwnerPayout, {
        where: { status: Not(PayoutStatus.PAID) },
      }),
    ]);

    const [{ totals, statusCounts, series }, recentBookings] =
      await Promise.all([this.getAdminStats(period), this.getRecentBookings()]);

    return {
      period: this.toPeriodView(period),
      totalUsers,
      totalOwners,
      totalLocations,
      totalBookings: Object.values(statusCounts).reduce((a, b) => a + b, 0),
      totalRevenue: totals.totalRevenue,
      statusCounts,
      series,
      recentBookings,
      pendingQueues: {
        ownerApplications: pendingOwnerApplications,
        refundRequests: pendingRefunds,
        ownerPayouts: pendingPayouts,
      },
    };
  }

  public async getAdminOverviewReport(query: ReportQueryDto) {
    const period = resolveReportPeriod(query);
    const [{ totals, statusCounts, series }, recentCustomers] =
      await Promise.all([
        this.getAdminStats(period, query.locationId),
        this.getRecentCustomers(
          period,
          query.locationId ? [query.locationId] : undefined,
        ),
      ]);
    return {
      period: this.toPeriodView(period),
      ...totals,
      statusCounts,
      series,
      recentCustomers,
    };
  }

  public async exportAdminReportCsv(query: ReportQueryDto): Promise<string> {
    const report = await this.getAdminMoney(
      resolveReportPeriod(query),
      query.locationId,
    );
    return toCsv(
      ['Location ID', 'Location Name', 'Booking Count', 'Total Revenue (VND)'],
      report.items.map((i) => [
        i.locationId,
        i.locationName,
        i.bookingCount,
        i.totalRevenue,
      ]),
    );
  }
}
