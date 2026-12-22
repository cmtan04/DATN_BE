import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TBBooking } from '@/entities/booking.entity';
import { TBLocation } from '@/entities/location/location.entity';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBRefundRequest } from '@/entities/refund_request.entity';
import { BookingStatus, RefundStatus } from '@/assets/enum/payment.enum';
import { OwnerApplicationStatus, UserRole } from '@/assets/enum/user.enum';
import { TBOwnerApplication } from '@/entities/user/owner_application.entity';
import { ReportQueryDto } from '@/dtos/report.dto';

const csvCell = (value: string | number | null | undefined): string => {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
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

  private revenueStatuses(): BookingStatus[] {
    return [
      BookingStatus.CONFIRMED,
      BookingStatus.CHECKED_IN,
      BookingStatus.COMPLETED,
    ];
  }

  public async getOwnerDashboard(ownerId: number, query: ReportQueryDto) {
    const locations = await this.locationRepo.find({
      where: {
        ownerId,
        ...(query.locationId ? { id: query.locationId } : {}),
      },
      select: ['id', 'name', 'quantity', 'isActive', 'isLocked'],
    });
    const totalRooms = locations.reduce(
      (sum, loc) => sum + Number(loc.quantity || 0),
      0,
    );

    const qb = this.bookingRepo
      .createQueryBuilder('b')
      .innerJoin(TBLocation, 'l', 'l.id = b.locationId AND l.deletedAt IS NULL')
      .where('l.ownerId = :ownerId', { ownerId })
      .andWhere('b.deletedAt IS NULL');

    if (query.locationId) {
      qb.andWhere('b.locationId = :locationId', {
        locationId: query.locationId,
      });
    }
    if (query.fromDate) {
      qb.andWhere('b.createdAt >= :fromDate', {
        fromDate: `${query.fromDate} 00:00:00`,
      });
    }
    if (query.toDate) {
      qb.andWhere('b.createdAt <= :toDate', {
        toDate: `${query.toDate} 23:59:59`,
      });
    }

    const summary = await qb
      .clone()
      .select('COUNT(*)', 'totalBookings')
      .addSelect(
        'COALESCE(SUM(CASE WHEN b.status IN (:...revStatuses) THEN b.totalAmount ELSE 0 END), 0)',
        'totalRevenue',
      )
      .addSelect(
        'COALESCE(SUM(CASE WHEN b.status = :completed THEN 1 ELSE 0 END), 0)',
        'completedBookings',
      )
      .addSelect(
        'COALESCE(SUM(CASE WHEN b.status = :cancelled THEN 1 ELSE 0 END), 0)',
        'cancelledBookings',
      )
      .addSelect(
        'COALESCE(SUM(CASE WHEN b.status IN (:...activeStatuses) THEN b.roomNumber ELSE 0 END), 0)',
        'activeBookedRooms',
      )
      .setParameters({
        revStatuses: this.revenueStatuses(),
        completed: BookingStatus.COMPLETED,
        cancelled: BookingStatus.CANCELLED,
        activeStatuses: [BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN],
      })
      .getRawOne<{
        totalBookings: string | number;
        totalRevenue: string | number;
        completedBookings: string | number;
        cancelledBookings: string | number;
        activeBookedRooms: string | number;
      }>();

    const activeBookedRooms = Number(summary?.activeBookedRooms ?? 0);
    const occupancyRate =
      totalRooms > 0
        ? Math.min(100, Math.round((activeBookedRooms / totalRooms) * 100))
        : 0;

    return {
      totalLocations: locations.length,
      activeLocations: locations.filter((l) => l.isActive && !l.isLocked)
        .length,
      totalRooms,
      totalBookings: Number(summary?.totalBookings ?? 0),
      completedBookings: Number(summary?.completedBookings ?? 0),
      cancelledBookings: Number(summary?.cancelledBookings ?? 0),
      totalRevenue: Number(summary?.totalRevenue ?? 0),
      occupancyRate,
    };
  }

  public async getOwnerRevenueReport(ownerId: number, query: ReportQueryDto) {
    const qb = this.bookingRepo
      .createQueryBuilder('b')
      .innerJoin(TBLocation, 'l', 'l.id = b.locationId AND l.deletedAt IS NULL')
      .where('l.ownerId = :ownerId', { ownerId })
      .andWhere('b.deletedAt IS NULL')
      .andWhere('b.status IN (:...revStatuses)', {
        revStatuses: this.revenueStatuses(),
      });

    if (query.locationId) {
      qb.andWhere('b.locationId = :locationId', {
        locationId: query.locationId,
      });
    }
    if (query.fromDate) {
      qb.andWhere('b.createdAt >= :fromDate', {
        fromDate: `${query.fromDate} 00:00:00`,
      });
    }
    if (query.toDate) {
      qb.andWhere('b.createdAt <= :toDate', {
        toDate: `${query.toDate} 23:59:59`,
      });
    }

    const rows = await qb
      .select('b.locationId', 'locationId')
      .addSelect('l.name', 'locationName')
      .addSelect('COUNT(*)', 'bookingCount')
      .addSelect('COALESCE(SUM(b.totalAmount), 0)', 'totalRevenue')
      .groupBy('b.locationId')
      .addGroupBy('l.name')
      .orderBy('totalRevenue', 'DESC')
      .getRawMany<{
        locationId: string | number;
        locationName: string;
        bookingCount: string | number;
        totalRevenue: string | number;
      }>();

    const items = rows.map((r) => ({
      locationId: Number(r.locationId),
      locationName: r.locationName,
      bookingCount: Number(r.bookingCount),
      totalRevenue: Number(r.totalRevenue),
    }));

    return {
      items,
      totalBookings: items.reduce((s, i) => s + i.bookingCount, 0),
      totalRevenue: items.reduce((s, i) => s + i.totalRevenue, 0),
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

  public async getAdminDashboard(query: ReportQueryDto) {
    const [
      totalUsers,
      totalOwners,
      totalLocations,
      pendingOwnerApplications,
      pendingRefunds,
    ] = await Promise.all([
      this.userRepo.count({ where: { userRole: UserRole.USER } }),
      this.userRepo.count({ where: { userRole: UserRole.OWNER } }),
      this.locationRepo.count(),
      this.ownerAppRepo.count({
        where: { status: OwnerApplicationStatus.PENDING },
      }),
      this.refundRepo.count({ where: { status: RefundStatus.PENDING } }),
    ]);

    const qb = this.bookingRepo
      .createQueryBuilder('b')
      .where('b.deletedAt IS NULL');
    if (query.fromDate) {
      qb.andWhere('b.createdAt >= :fromDate', {
        fromDate: `${query.fromDate} 00:00:00`,
      });
    }
    if (query.toDate) {
      qb.andWhere('b.createdAt <= :toDate', {
        toDate: `${query.toDate} 23:59:59`,
      });
    }

    const summary = await qb
      .select('COUNT(*)', 'totalBookings')
      .addSelect(
        'COALESCE(SUM(CASE WHEN b.status IN (:...revStatuses) THEN b.totalAmount ELSE 0 END), 0)',
        'totalRevenue',
      )
      .setParameters({ revStatuses: this.revenueStatuses() })
      .getRawOne<{
        totalBookings: string | number;
        totalRevenue: string | number;
      }>();

    return {
      totalUsers,
      totalOwners,
      totalLocations,
      totalBookings: Number(summary?.totalBookings ?? 0),
      totalRevenue: Number(summary?.totalRevenue ?? 0),
      pendingQueues: {
        ownerApplications: pendingOwnerApplications,
        refundRequests: pendingRefunds,
      },
    };
  }

  public async getAdminOverviewReport(query: ReportQueryDto) {
    const qb = this.bookingRepo
      .createQueryBuilder('b')
      .innerJoin(TBLocation, 'l', 'l.id = b.locationId AND l.deletedAt IS NULL')
      .where('b.deletedAt IS NULL')
      .andWhere('b.status IN (:...revStatuses)', {
        revStatuses: this.revenueStatuses(),
      });

    if (query.locationId) {
      qb.andWhere('b.locationId = :locationId', {
        locationId: query.locationId,
      });
    }
    if (query.fromDate) {
      qb.andWhere('b.createdAt >= :fromDate', {
        fromDate: `${query.fromDate} 00:00:00`,
      });
    }
    if (query.toDate) {
      qb.andWhere('b.createdAt <= :toDate', {
        toDate: `${query.toDate} 23:59:59`,
      });
    }

    const rows = await qb
      .select('b.locationId', 'locationId')
      .addSelect('l.name', 'locationName')
      .addSelect('COUNT(*)', 'bookingCount')
      .addSelect('COALESCE(SUM(b.totalAmount), 0)', 'totalRevenue')
      .groupBy('b.locationId')
      .addGroupBy('l.name')
      .orderBy('totalRevenue', 'DESC')
      .getRawMany<{
        locationId: string | number;
        locationName: string;
        bookingCount: string | number;
        totalRevenue: string | number;
      }>();

    const items = rows.map((r) => ({
      locationId: Number(r.locationId),
      locationName: r.locationName,
      bookingCount: Number(r.bookingCount),
      totalRevenue: Number(r.totalRevenue),
    }));

    return {
      items,
      totalBookings: items.reduce((s, i) => s + i.bookingCount, 0),
      totalRevenue: items.reduce((s, i) => s + i.totalRevenue, 0),
    };
  }

  public async exportAdminReportCsv(query: ReportQueryDto): Promise<string> {
    const report = await this.getAdminOverviewReport(query);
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
