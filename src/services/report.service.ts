import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { And, In, LessThan, MoreThanOrEqual, Not, Repository } from 'typeorm';
import { TBBooking } from '@/entities/booking.entity';
import { TBLocation } from '@/entities/location/location.entity';
import { TBLocationAddress } from '@/entities/location/location-address.entity';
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
import { AdminReportQueryDto, ReportQueryDto } from '@/dtos/report.dto';
import { ANY_CASE } from '@/utils/search.util';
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
    filter: { ownerColumn?: string; ownerId?: number; locationIds?: number[] },
  ): Promise<MoneyRow[]> {
    // SQL has no empty list, and no places is not the same as all places.
    if (filter.locationIds?.length === 0) return [];
    const params: unknown[] = [period.start, period.end];
    let where = `${instant} >= ? AND ${instant} < ?`;
    if (filter.ownerColumn) {
      where += ` AND ${filter.ownerColumn} = ?`;
      params.push(filter.ownerId);
    }
    if (filter.locationIds) {
      where += ' AND b.locationId IN (?)';
      params.push(filter.locationIds);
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
    filter: { ownerId?: number; locationIds?: number[] },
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
    const locationIds = locationId ? [locationId] : undefined;
    const [completed, cancelled] = await Promise.all([
      this.sumMoney(
        `(SELECT * FROM tb_booking WHERE status = ${BookingStatus.COMPLETED}
           AND deletedAt IS NULL) b`,
        "COALESCE(b.checkedOutAt, TIMESTAMP(b.endDate, '05:00:00'))",
        `b.totalAmount - ${DEPOSIT}`,
        period,
        { ownerColumn: 'l.ownerId', ownerId, locationIds },
      ),
      this.sumPayouts(period, { ownerId, locationIds }),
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

  /**
   * The places an administrator filters by; undefined means all of them.
   * Deleted places are included: what they earned is still part of the total.
   */
  private async findLocationIds({
    locationId,
    locationTypeId,
    province,
  }: AdminReportQueryDto): Promise<number[] | undefined> {
    if (!locationId && !locationTypeId && !province) return undefined;
    const query = this.locationRepo
      .createQueryBuilder('l')
      .withDeleted()
      .select('l.id', 'id');
    if (locationId) query.andWhere('l.id = :locationId', { locationId });
    if (locationTypeId)
      query.andWhere('l.locationTypeId = :locationTypeId', { locationTypeId });
    if (province)
      query
        .innerJoin(TBLocationAddress, 'a', 'a.id = l.locationAddressId')
        .andWhere(`a.province = :province ${ANY_CASE}`, { province });
    const rows = await query.getRawMany<{ id: number }>();
    return rows.map(({ id }) => Number(id));
  }

  /** Provinces with places. Spellings that findLocationIds matches are one. */
  public async getProvinces(): Promise<string[]> {
    const rows = await this.locationRepo.manager
      .createQueryBuilder()
      // The spelling most places use: the count comes first, then is cut off.
      .select(
        "SUBSTRING(MAX(CONCAT(LPAD(p.places, 10, '0'), p.province) COLLATE utf8mb4_bin), 11)",
        'province',
      )
      .from(
        (spellings) =>
          spellings
            .select('a.province COLLATE utf8mb4_bin', 'province')
            .addSelect('COUNT(*)', 'places')
            .from(TBLocation, 'l')
            .innerJoin(TBLocationAddress, 'a', 'a.id = l.locationAddressId')
            .groupBy('a.province COLLATE utf8mb4_bin'),
        'p',
      )
      .groupBy(`p.province ${ANY_CASE}`)
      .getRawMany<{ province: string }>();
    return rows
      .map(({ province }) => province)
      .sort((a, b) => a.localeCompare(b, 'vi'));
  }

  /** Customers who signed up, and owners who were approved, in the period. */
  private async countNewAccounts({ start, end }: ReportPeriod) {
    const [newUsers, owners] = await Promise.all([
      this.userRepo.count({
        where: {
          // Whoever became an owner later was a new customer all the same.
          userRole: Not(UserRole.ADMIN),
          isEmailVerified: true,
          createdAt: And(MoreThanOrEqual(start), LessThan(end)),
        },
      }),
      this.ownerAppRepo
        .createQueryBuilder('a')
        .select('COUNT(DISTINCT a.userId)', 'count')
        .where('a.status = :status', {
          status: OwnerApplicationStatus.APPROVED,
        })
        .andWhere('a.reviewedAt >= :start AND a.reviewedAt < :end', {
          start,
          end,
        })
        .getRawOne<{ count: string }>(),
    ]);
    return { newUsers, newOwners: Number(owners?.count ?? 0) };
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
  private async getAdminMoney(period: ReportPeriod, locationIds?: number[]) {
    const [deposits, refunds, payouts] = await Promise.all([
      this.sumMoney(
        `tb_payment pay JOIN tb_booking b ON b.id = pay.bookingId
           AND pay.status IN (${SETTLED}) AND pay.deletedAt IS NULL`,
        'COALESCE(pay.paidAt, pay.createdAt)',
        'pay.amount',
        period,
        { locationIds },
      ),
      this.sumMoney(
        `tb_refund_request r JOIN tb_booking b ON b.id = r.bookingId
           AND r.status = '${RefundStatus.COMPLETED}' AND r.deletedAt IS NULL`,
        'COALESCE(r.processedAt, r.updatedAt)',
        '-r.refundAmount',
        period,
        { locationIds },
      ),
      this.sumPayouts(period, { locationIds }),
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

  /** Money, bookings and occupancy of the whole platform or some places. */
  private async getAdminStats(period: ReportPeriod, locationIds?: number[]) {
    const locations = await this.locationRepo.find({
      where: { id: locationIds && In(locationIds) },
      select: ['id', 'quantity'],
    });
    const [money, { totalRooms, roomDays }, { statusCounts, bookingsByDay }] =
      await Promise.all([
        this.getAdminMoney(period, locationIds),
        this.getRoomDays(locations, period),
        this.getBookingCounts(period, locationIds),
      ]);
    const { revenueByDay, ...totals } = money;
    return {
      totals,
      totalLocations: locations.length,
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

  public async getAdminDashboard(query: AdminReportQueryDto) {
    const period = resolveReportPeriod(query);
    const [
      totalUsers,
      totalOwners,
      newAccounts,
      pendingOwnerApplications,
      pendingRefunds,
      pendingPayouts,
    ] = await Promise.all([
      this.userRepo.count({ where: { userRole: UserRole.USER } }),
      this.userRepo.count({ where: { userRole: UserRole.OWNER } }),
      this.countNewAccounts(period),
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

    const locationIds = await this.findLocationIds(query);
    const [{ totals, totalLocations, statusCounts, series }, recentBookings] =
      await Promise.all([
        this.getAdminStats(period, locationIds),
        this.getRecentBookings(locationIds),
      ]);

    return {
      period: this.toPeriodView(period),
      totalUsers,
      totalOwners,
      ...newAccounts,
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

  public async getAdminOverviewReport(query: AdminReportQueryDto) {
    const period = resolveReportPeriod(query);
    const locationIds = await this.findLocationIds(query);
    const [{ totals, statusCounts, series }, recentCustomers] =
      await Promise.all([
        this.getAdminStats(period, locationIds),
        this.getRecentCustomers(period, locationIds),
      ]);
    return {
      period: this.toPeriodView(period),
      ...totals,
      statusCounts,
      series,
      recentCustomers,
    };
  }

  public async exportAdminReportCsv(
    query: AdminReportQueryDto,
  ): Promise<string> {
    const report = await this.getAdminMoney(
      resolveReportPeriod(query),
      await this.findLocationIds(query),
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
