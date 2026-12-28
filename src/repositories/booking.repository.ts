import { MAX_BUFFER_MINUTES } from '@/common/validators/validators';
import { ANY_CASE, contains } from '@/utils/search.util';
import { TBPayment } from '@/entities/payment.entity';
import { TBRefundRequest } from '@/entities/refund_request.entity';
import { Injectable } from '@nestjs/common';
import {
  Repository,
  LessThan,
  LessThanOrEqual,
  IsNull,
  EntityManager,
} from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import { TBBooking } from '@/entities/booking.entity';
import { TBLocationAvailability } from '@/entities/location_availability.entity';
import {
  GetUserBookingsRequestDto,
  GetUserBookingsSummaryDto,
  RawBookingData,
} from '@/dtos/booking.dto';
import { TBLocation } from '@/entities/location/location.entity';
import { BookingStatus, BookingType } from '@assets/enum/payment.enum';
import {
  addMinutes,
  formatDateString,
  getDateRange,
  getTouchedDateStrings,
  peakRooms,
  resolveBookingWindow,
  ResolvedBookingWindow,
} from '@/utils/date.util';
import { FindOptionsWhere } from 'typeorm';
import { isOwnerInactive } from '@/utils/owner.util';
import { appError } from '@common/errors/app-error';

@Injectable()
export class BookingRepository {
  constructor(
    @InjectRepository(TBBooking)
    private readonly bookingRepository: Repository<TBBooking>,

    @InjectRepository(TBLocationAvailability)
    private readonly locationAvailabilityRepository: Repository<TBLocationAvailability>,

    @InjectRepository(TBLocation)
    private readonly locationRepository: Repository<TBLocation>,
  ) {}

  async seedLocationAvailabilities(
    manager: EntityManager,
    locationId: number,
    dateStrings: string[],
  ): Promise<void> {
    if (dateStrings.length === 0) {
      return;
    }
    await manager
      .createQueryBuilder()
      .insert()
      .into(TBLocationAvailability)
      .values(
        dateStrings.map((dateStr) => ({
          locationId,
          date: dateStr,
          bookedCount: 0,
        })),
      )
      .orIgnore()
      .execute();
  }

  async lockLocationAvailabilities(
    manager: EntityManager,
    locationId: number,
    dateStrings: string[],
  ): Promise<TBLocationAvailability[]> {
    if (dateStrings.length === 0) {
      return [];
    }
    return await manager
      .createQueryBuilder(TBLocationAvailability, 'availability')
      .setLock('pessimistic_write')
      .where('availability.locationId = :locationId', { locationId })
      .andWhere('availability.date IN (:...dates)', { dates: dateStrings })
      .orderBy('availability.date', 'ASC')
      .getMany();
  }

  async findOverlappingActiveBookings(
    locationId: number,
    startTime: Date,
    endTime: Date,
    bufferMinutes = 0,
    manager?: EntityManager,
  ): Promise<TBBooking[]> {
    const repo = manager
      ? manager.getRepository(TBBooking)
      : this.bookingRepository;

    const reqStartMinusBuffer = addMinutes(startTime, -bufferMinutes);
    const reqEndWithBuffer = addMinutes(endTime, bufferMinutes);

    return await repo
      .createQueryBuilder('booking')
      .where('booking.locationId = :locationId', { locationId })
      .andWhere('booking.status != :cancelledStatus', {
        cancelledStatus: BookingStatus.CANCELLED,
      })
      .andWhere('booking.deletedAt IS NULL')
      .andWhere(
        "COALESCE(booking.startTime, TIMESTAMP(booking.startDate, '07:00:00')) < :reqEndWithBuffer",
        { reqEndWithBuffer },
      )
      .andWhere(
        "COALESCE(booking.endTime, TIMESTAMP(booking.endDate, '05:00:00')) > :reqStartMinusBuffer",
        { reqStartMinusBuffer },
      )
      .getMany();
  }

  async findNightlyBookingsCoveringDates(
    locationId: number,
    dateStrings: string[],
    manager?: EntityManager,
  ): Promise<TBBooking[]> {
    if (dateStrings.length === 0) {
      return [];
    }
    const repo = manager
      ? manager.getRepository(TBBooking)
      : this.bookingRepository;

    const sortedDates = [...dateStrings].sort();
    const minDate = sortedDates[0];
    const maxDate = sortedDates[sortedDates.length - 1];

    return await repo
      .createQueryBuilder('booking')
      .where('booking.locationId = :locationId', { locationId })
      .andWhere('booking.bookingType = :nightlyType', {
        nightlyType: BookingType.NIGHTLY,
      })
      .andWhere('booking.status != :cancelledStatus', {
        cancelledStatus: BookingStatus.CANCELLED,
      })
      .andWhere('booking.deletedAt IS NULL')
      .andWhere('booking.startDate <= :maxDate', { maxDate })
      .andWhere('booking.endDate > :minDate', { minDate })
      .getMany();
  }

  /**
   * Tính số phòng còn trống bằng thuật toán Sweep-Line trên các booking giao thoa
   * kết hợp với phần bookedCount ngoại sinh (nếu có) trong tb_location_availability.
   */
  public computeAvailableRoomsFromData(params: {
    maxQuantity: number;
    requestStartTime: Date;
    requestEndTime: Date;
    bufferMinutes: number;
    dateStrings: string[];
    overlappingBookings: Pick<
      TBBooking,
      'startDate' | 'endDate' | 'startTime' | 'endTime' | 'roomNumber'
    >[];
    nightlyBookings: Pick<TBBooking, 'startDate' | 'endDate' | 'roomNumber'>[];
    availabilities: Pick<TBLocationAvailability, 'date' | 'bookedCount'>[];
  }): number {
    const {
      maxQuantity,
      requestStartTime,
      requestEndTime,
      bufferMinutes,
      dateStrings,
      overlappingBookings,
      nightlyBookings,
      availabilities,
    } = params;

    if (maxQuantity <= 0) {
      return 0;
    }

    const reqStartMs = requestStartTime.getTime();
    const reqEndWithBufferMs = addMinutes(
      requestEndTime,
      bufferMinutes,
    ).getTime();

    const held: Parameters<typeof peakRooms>[0] = [];
    for (const booking of overlappingBookings) {
      const bStart = resolveBookingWindow({
        bookingType: BookingType.HOURLY,
        startTime:
          booking.startTime ??
          resolveBookingWindow({
            bookingType: BookingType.NIGHTLY,
            startDate: booking.startDate,
            endDate: booking.endDate,
          }).startTime,
        endTime:
          booking.endTime ??
          resolveBookingWindow({
            bookingType: BookingType.NIGHTLY,
            startDate: booking.startDate,
            endDate: booking.endDate,
          }).endTime,
      });

      const bStartMs = bStart.startTime.getTime();
      const bEndWithBufferMs = addMinutes(
        bStart.endTime,
        bufferMinutes,
      ).getTime();

      const overlapStart = Math.max(reqStartMs, bStartMs);
      const overlapEnd = Math.min(reqEndWithBufferMs, bEndWithBufferMs);
      if (overlapStart < overlapEnd) {
        held.push({
          start: overlapStart,
          end: overlapEnd,
          rooms: Number(booking.roomNumber),
        });
      }
    }

    const peakFromBookings = peakRooms(held);

    const dateSet = new Set(dateStrings);
    const nightlyBookedByDate = new Map<string, number>();
    for (const nb of nightlyBookings) {
      const stayDates = getDateRange(nb.startDate, nb.endDate).map((d) =>
        formatDateString(d),
      );
      for (const ds of stayDates) {
        if (dateSet.has(ds)) {
          nightlyBookedByDate.set(
            ds,
            (nightlyBookedByDate.get(ds) ?? 0) + Number(nb.roomNumber),
          );
        }
      }
    }

    let maxExternalBlocked = 0;
    for (const avail of availabilities) {
      const dateStr = formatDateString(avail.date);
      if (!dateSet.has(dateStr)) {
        continue;
      }
      const nightlyCount = nightlyBookedByDate.get(dateStr) ?? 0;
      const externalBlocked = Math.max(
        0,
        Number(avail.bookedCount) - nightlyCount,
      );
      if (externalBlocked > maxExternalBlocked) {
        maxExternalBlocked = externalBlocked;
      }
    }

    const totalOccupied = peakFromBookings + maxExternalBlocked;
    return Math.max(0, maxQuantity - totalOccupied);
  }

  async updateAvailabilities(
    manager: EntityManager,
    locationId: number,
    dateStrings: string[],
    rooms: number,
    maxQuantity: number,
  ): Promise<void> {
    const updateResult = await manager
      .createQueryBuilder()
      .update(TBLocationAvailability)
      .set({
        bookedCount: () => 'bookedCount + :rooms',
      })
      .where('locationId = :locationId', { locationId: locationId })
      .andWhere('date IN (:...dates)', { dates: dateStrings })
      .andWhere(':maxQuantity - bookedCount >= :rooms')
      .setParameters({
        rooms: rooms,
        maxQuantity: maxQuantity,
      })
      .execute();

    if (updateResult.affected !== dateStrings.length) {
      throw appError('BOOKING_SOLD_OUT');
    }
  }

  public async lockBooking(id: number): Promise<TBBooking | null> {
    return this.bookingRepository
      .createQueryBuilder('booking')
      .where('booking.id = :id', { id })
      .setLock('pessimistic_write')
      .getOne();
  }

  async findExpiredBookings(
    expirationTime: Date,
    now = new Date(),
  ): Promise<TBBooking[]> {
    return this.bookingRepository.find({
      where: [BookingStatus.CREATED, BookingStatus.PENDING_PAYMENT].flatMap(
        (status) => [
          { status, holdExpiresAt: LessThanOrEqual(now) },
          {
            status,
            holdExpiresAt: IsNull(),
            createdAt: LessThan(expirationTime),
          },
        ],
      ),
      order: { id: 'ASC' },
    });
  }

  async findLocationForAvailability(
    locationId: number,
  ): Promise<Pick<
    TBLocation,
    | 'id'
    | 'quantity'
    | 'price'
    | 'hourlyPrice'
    | 'nightlyPrice'
    | 'minHours'
    | 'bufferMinutes'
    | 'isActive'
    | 'isLocked'
  > | null> {
    const location = await this.locationRepository.findOne({
      where: { id: locationId },
      select: {
        id: true,
        ownerId: true,
        quantity: true,
        price: true,
        hourlyPrice: true,
        nightlyPrice: true,
        minHours: true,
        bufferMinutes: true,
        isActive: true,
        isLocked: true,
      },
    });
    return location &&
      !(await isOwnerInactive(
        this.locationRepository.manager,
        location.ownerId,
      ))
      ? location
      : null;
  }

  async getAvailableRooms(
    locationId: number,
    window: ResolvedBookingWindow,
    locationOverride?: Pick<TBLocation, 'quantity' | 'bufferMinutes'>,
    manager?: EntityManager,
  ): Promise<number> {
    let location = locationOverride;
    if (!location) {
      const locRepo = manager
        ? manager.getRepository(TBLocation)
        : this.locationRepository;
      const found = await locRepo.findOne({
        where: { id: locationId },
        select: { quantity: true, bufferMinutes: true },
      });
      if (!found) {
        throw appError('LOCATION_NOT_FOUND');
      }
      location = found;
    }

    const [rooms] = await this.getAvailableRoomsForWindows(
      locationId,
      [window],
      location,
      manager,
    );
    return rooms;
  }

  /** Rooms free in each window, in order, with one read for all of them. */
  async getAvailableRoomsForWindows(
    locationId: number,
    windows: ResolvedBookingWindow[],
    location: Pick<TBLocation, 'quantity' | 'bufferMinutes'>,
    manager?: EntityManager,
  ): Promise<number[]> {
    const maxQuantity = location.quantity ?? 0;
    const bufferMinutes = Math.min(
      Number(location.bufferMinutes ?? 0),
      MAX_BUFFER_MINUTES,
    );

    // Windows come in order, so the first and the last span them all.
    const from = windows[0].startTime;
    const to = windows[windows.length - 1].endTime;
    const dateStrings = getTouchedDateStrings(from, to, bufferMinutes);

    const availRepo = manager
      ? manager.getRepository(TBLocationAvailability)
      : this.locationAvailabilityRepository;

    const [overlappingBookings, nightlyBookings, availabilities] =
      await Promise.all([
        this.findOverlappingActiveBookings(
          locationId,
          from,
          to,
          bufferMinutes,
          manager,
        ),
        this.findNightlyBookingsCoveringDates(locationId, dateStrings, manager),
        dateStrings.length > 0
          ? availRepo
              .createQueryBuilder('availability')
              .where('availability.locationId = :locationId', { locationId })
              .andWhere('availability.date IN (:...dates)', {
                dates: dateStrings,
              })
              .getMany()
          : Promise.resolve([]),
      ]);

    return windows.map((window) =>
      this.computeAvailableRoomsFromData({
        maxQuantity,
        requestStartTime: window.startTime,
        requestEndTime: window.endTime,
        bufferMinutes,
        dateStrings: getTouchedDateStrings(
          window.startTime,
          window.endTime,
          bufferMinutes,
        ),
        overlappingBookings,
        nightlyBookings,
        availabilities,
      }),
    );
  }

  async updateBooking(
    bookingId: number,
    status: BookingStatus,
    userId: number,
    note?: string,
  ): Promise<TBBooking | null> {
    const repoUserId = await this.bookingRepository.findOne({
      where: { id: bookingId },
      select: { userId: true },
    });

    if (repoUserId?.userId !== userId) {
      throw new Error('Unauthorized');
    }

    const updateData: Partial<TBBooking> = { status };
    if (note !== undefined) {
      updateData.note = note;
    }

    await this.bookingRepository.update(bookingId, updateData);
    return await this.bookingRepository.findOne({ where: { id: bookingId } });
  }

  async findBooking(where: FindOptionsWhere<TBBooking>): Promise<TBBooking> {
    const booking = await this.bookingRepository.findOne({ where });
    if (!booking) {
      throw appError('BOOKING_NOT_FOUND');
    }
    return booking;
  }

  async restoreAvailabilities(
    locationId: number,
    dateStrings: string[],
    rooms: number,
    manager?: EntityManager,
  ): Promise<void> {
    if (dateStrings.length === 0) return;
    const repo =
      manager?.getRepository(TBLocationAvailability) ??
      this.locationAvailabilityRepository;
    await repo
      .createQueryBuilder()
      .update()
      .set({ bookedCount: () => 'GREATEST(0, bookedCount - :rooms)' })
      .where('locationId = :locationId', { locationId })
      .andWhere('date IN (:...dates)', { dates: dateStrings })
      .setParameter('rooms', rooms)
      .execute();
  }

  private baseQueryBuilder() {
    return this.bookingRepository
      .createQueryBuilder('booking')
      .leftJoin(TBLocation, 'location', 'location.id = booking.locationId')
      .leftJoin(
        'tb_location_address',
        'address',
        'address.id = location.locationAddressId',
      )
      .leftJoin(
        'tb_location_media',
        'media',
        `media.id = (
          SELECT thumbnail.id
          FROM tb_location_media thumbnail
          WHERE thumbnail.locationId = location.id
            AND thumbnail.deletedAt IS NULL
            AND thumbnail.type NOT IN ('video', 'VIDEO')
          ORDER BY thumbnail.displayOrder ASC, thumbnail.id ASC
          LIMIT 1
        )`,
      );
  }

  async getUserBookings(
    userId: number,
    queryDto: GetUserBookingsRequestDto,
  ): Promise<{
    data: RawBookingData[];
    totalCount: number;
    summary: GetUserBookingsSummaryDto;
  }> {
    const query = this.baseQueryBuilder();

    query.where('booking.userId = :userId', { userId });

    if (queryDto.search) {
      query.andWhere(
        `(location.name LIKE :search ${ANY_CASE} OR booking.bookingCode LIKE :search ${ANY_CASE})`,
        { search: contains(queryDto.search) },
      );
    }

    if (queryDto.status !== undefined && queryDto.status !== null) {
      query.andWhere('booking.status = :status', { status: queryDto.status });
    }

    const totalCount = await query.getCount();

    const page = queryDto.page || 1;
    const limit = queryDto.limit || 6;
    const skip = (page - 1) * limit;

    const rawData: RawBookingData[] = await query
      .leftJoin(
        TBPayment,
        'payment',
        'payment.id = (SELECT MAX(p.id) FROM tb_payment p WHERE p.bookingId = booking.id AND p.deletedAt IS NULL)',
      )
      .leftJoin(
        TBRefundRequest,
        'refund',
        'refund.id = (SELECT MAX(r.id) FROM tb_refund_request r WHERE r.bookingId = booking.id AND r.deletedAt IS NULL)',
      )
      .select([
        'booking.holdExpiresAt as holdExpiresAt',
        'payment.status as paymentStatus',
        'payment.amount as depositAmount',
        'payment.paidAt as paidAt',
        'refund.status as refundStatus',
        'refund.refundAmount as refundAmount',
        'refund.adminNote as refundAdminNote',
        'booking.id as id',
        'booking.bookingCode as bookingCode',
        'booking.bookingType as bookingType',
        'booking.startDate as startDate',
        'booking.endDate as endDate',
        'booking.startTime as startTime',
        'booking.endTime as endTime',
        'booking.roomNumber as roomNumber',
        'booking.note as note',
        'booking.status as status',
        'booking.cancelledBy as cancelledBy',
        'booking.cancelReason as cancelReason',
        'booking.noShowState as noShowState',
        'booking.noShowAt as noShowAt',
        'booking.totalAmount as totalAmount',
        'booking.currency as currency',
        'booking.createdAt as createdAt',
        'location.id as locationId',
        'location.name as locationName',
        'location.price as price',
        'location.hourlyPrice as hourlyPrice',
        'location.nightlyPrice as nightlyPrice',
        'location.priceUnit as priceUnit',
        'location.area as area',
        'address.fullAddress as fullAddress',
        'media.url as thumbnailUrl',
      ])
      .orderBy('booking.createdAt', 'DESC')
      .addOrderBy('booking.id', 'DESC')
      .offset(skip)
      .limit(limit)
      .getRawMany();

    const counts = await this.bookingRepository
      .createQueryBuilder('booking')
      .where('booking.userId = :userId', { userId })
      .select('booking.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .groupBy('booking.status')
      .getRawMany<{ status: BookingStatus; count: string }>();
    const byStatus = new Map(
      counts.map(({ status, count }) => [Number(status), Number(count)]),
    );
    const count = (status: BookingStatus) => byStatus.get(status) ?? 0;
    return {
      data: rawData,
      totalCount,
      summary: {
        allCount: [...byStatus.values()].reduce((sum, value) => sum + value, 0),
        pendingCount:
          count(BookingStatus.CREATED) + count(BookingStatus.PENDING_PAYMENT),
        createdCount: count(BookingStatus.CREATED),
        awaitingPaymentCount: count(BookingStatus.PENDING_PAYMENT),
        confirmedCount: count(BookingStatus.CONFIRMED),
        checkedInCount: count(BookingStatus.CHECKED_IN),
        completedCount: count(BookingStatus.COMPLETED),
        cancelledCount: count(BookingStatus.CANCELLED),
        noShowCount: count(BookingStatus.NO_SHOW),
      },
    };
  }
}
