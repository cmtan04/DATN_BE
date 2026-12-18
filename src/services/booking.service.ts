import {
  HOLD_SLOT_TTL_MS,
  HoldSlotCacheService,
} from './hold-slot-cache.service';
import {
  Injectable,
  ForbiddenException,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { BookingRepository } from '@/repositories/booking.repository';
import {
  CreateBookingRequestDto,
  CreateBookingResponseDto,
  GetAvailableRoomsRequestDto,
  GetAvailableRoomsResponseDto,
  CancelBookingRequestDto,
  GetUserBookingsRequestDto,
  GetUserBookingsResponseDto,
  UserBookingItemDto,
  RawBookingData,
} from '@/dtos/booking.dto';
import { BookingStatus, BookingType } from '@/assets/enum/payment.enum';
import {
  addMinutes,
  calculateDurationHours,
  formatDateString,
  getDateRange,
  getTouchedDateStrings,
  resolveBookingWindow,
} from '@/utils/date.util';
import { generateCode } from '@/utils/nanoID.util';
import { DataSource, EntityManager, FindOptionsWhere } from 'typeorm';
import { TBLocation } from '@/entities/location/location.entity';
import { TBBooking } from '@/entities/booking.entity';

import { NotificationWriter } from '@/services/notification-writer.service';
import { NotificationType } from '@/assets/enum/notification.enum';

@Injectable()
export class BookingService {
  constructor(
    private readonly bookingRepository: BookingRepository,
    private readonly dataSource: DataSource,
    private readonly notificationWriter: NotificationWriter,
    private readonly holdSlots: HoldSlotCacheService,
  ) {}

  public async getUserBookings(
    userId: number,
    query: GetUserBookingsRequestDto,
  ): Promise<GetUserBookingsResponseDto> {
    const {
      data: rawData,
      totalCount,
      summary,
    } = await this.bookingRepository.getUserBookings(userId, query);

    const mappedData: UserBookingItemDto[] = rawData.map(
      (b: RawBookingData) => ({
        id: Number(b.id),
        bookingCode: String(b.bookingCode),
        bookingType: b.bookingType ?? BookingType.NIGHTLY,
        startDate: b.startDate,
        endDate: b.endDate,
        startTime: b.startTime ?? null,
        endTime: b.endTime ?? null,
        roomNumber: Number(b.roomNumber),
        note: b.note,
        status: b.status,
        totalAmount: Number(b.totalAmount),
        currency: String(b.currency),
        createdAt: b.createdAt,
        holdExpiresAt: b.holdExpiresAt ?? null,
        paymentStatus: b.paymentStatus ?? null,
        depositAmount: b.depositAmount == null ? null : Number(b.depositAmount),
        paidAt: b.paidAt ?? null,
        refundStatus: b.refundStatus ?? null,
        refundAmount: b.refundAmount == null ? null : Number(b.refundAmount),
        location: {
          id: Number(b.locationId),
          name: String(b.locationName),
          price: Number(b.price),
          hourlyPrice: b.hourlyPrice != null ? Number(b.hourlyPrice) : null,
          nightlyPrice: b.nightlyPrice != null ? Number(b.nightlyPrice) : null,
          priceUnit: String(b.priceUnit),
          area: Number(b.area),
          address: String(b.fullAddress),
          thumbnailUrl: String(b.thumbnailUrl),
        },
      }),
    );

    const limit = query.limit || 6;
    const page = query.page || 1;
    const totalPages = Math.ceil(totalCount / limit);

    return {
      data: mappedData,
      meta: {
        page,
        limit,
        total: totalCount,
        totalPages,
      },
      summary,
    };
  }

  public async createBooking(
    userId: number,
    payload: CreateBookingRequestDto,
  ): Promise<CreateBookingResponseDto> {
    const window = resolveBookingWindow(payload);
    if (window.startTime.getTime() < Date.now()) {
      throw new BadRequestException(
        'Thời gian bắt đầu không được nằm trong quá khứ',
      );
    }
    let cacheKey: symbol | number | undefined;
    const result = await this.dataSource.manager
      .transaction('READ COMMITTED', async (manager) => {
        const location = await manager.findOne(TBLocation, {
          where: { id: payload.locationId },
          lock: { mode: 'pessimistic_write' },
          select: {
            id: true,
            ownerId: true,
            isActive: true,
            isLocked: true,
            quantity: true,
            price: true,
            hourlyPrice: true,
            nightlyPrice: true,
            minHours: true,
            bufferMinutes: true,
          },
        });

        if (!location || !location.isActive || location.isLocked) {
          throw new NotFoundException('Địa điểm không tồn tại');
        }

        if (location.ownerId === userId)
          throw new ForbiddenException('Không thể đặt địa điểm của chính mình');
        const { unitPrice, durationUnits } = this.getPrice(window, location);
        const totalAmount = unitPrice * durationUnits * payload.roomNumber;
        if (!Number.isSafeInteger(totalAmount) || totalAmount > 2_147_483_647) {
          throw new BadRequestException('Tổng tiền đặt phòng không hợp lệ');
        }
        const maxQuantity = location.quantity ?? 0;
        const buffer = Number(location.bufferMinutes ?? 0);
        const token = this.holdSlots.reserve(
          location.id,
          window.startTime.getTime(),
          addMinutes(window.endTime, buffer).getTime(),
          payload.roomNumber,
          maxQuantity,
        );
        if (!token)
          throw new BadRequestException(
            'Phòng đã hết trong khoảng thời gian này.',
          );
        cacheKey = token;
        const touchedDates = getTouchedDateStrings(
          window.startTime,
          window.endTime,
          buffer,
        ).sort();
        await this.bookingRepository.seedLocationAvailabilities(
          manager,
          location.id,
          touchedDates,
        );
        await this.bookingRepository.lockLocationAvailabilities(
          manager,
          location.id,
          touchedDates,
        );
        const available = await this.bookingRepository.getAvailableRooms(
          location.id,
          window,
          location,
          manager,
        );
        if (available < payload.roomNumber)
          throw new BadRequestException(
            'Phòng đã hết trong khoảng thời gian này.',
          );
        if (window.bookingType === BookingType.NIGHTLY) {
          const stayDates = getDateRange(window.startDate, window.endDate).map(
            formatDateString,
          );
          await this.bookingRepository.updateAvailabilities(
            manager,
            location.id,
            stayDates,
            payload.roomNumber,
            maxQuantity,
          );
        }
        const createdAt = new Date(Math.floor(Date.now() / 1000) * 1000);
        const holdExpiresAt = new Date(createdAt.getTime() + HOLD_SLOT_TTL_MS);
        const booking = await manager.save(TBBooking, {
          ...window,
          locationId: location.id,
          roomNumber: payload.roomNumber,
          note: payload.note,
          totalAmount,
          quotedDepositAmount: Math.round(totalAmount * 0.15),
          currency: payload.currency || 'vnd',
          bookingCode: generateCode(),
          userId,
          createdAt,
          holdExpiresAt,
        });
        this.holdSlots.attachBooking(token, booking.id, holdExpiresAt);
        cacheKey = booking.id;
        const items = await this.notificationWriter.bookingNotifications(
          NotificationType.BOOKING_CREATED,
          booking,
          manager,
        );
        const notifications = await this.notificationWriter.record(
          manager,
          items,
        );
        return { booking, holdExpiresAt, notifications };
      })
      .catch((error: unknown) => {
        if (cacheKey !== undefined) this.holdSlots.release(cacheKey);
        throw error;
      });
    this.notificationWriter.publish(result.notifications);
    const { quotedDepositAmount, ...booking } = result.booking;
    return {
      ...booking,
      holdExpiresAt: result.holdExpiresAt,
      depositAmount:
        quotedDepositAmount ?? Math.round(booking.totalAmount * 0.15),
    };
  }

  public async getAvailableRooms(
    payload: GetAvailableRoomsRequestDto,
  ): Promise<GetAvailableRoomsResponseDto> {
    const window = resolveBookingWindow(payload);
    const now = new Date();

    if (window.bookingType === BookingType.HOURLY) {
      if (window.startTime.getTime() < now.getTime()) {
        throw new BadRequestException(
          'Thời gian bắt đầu không được nằm trong quá khứ',
        );
      }
    } else if (formatDateString(window.startDate) < formatDateString(now)) {
      throw new BadRequestException(
        'Ngày bắt đầu không được nằm trong quá khứ',
      );
    }

    const location = await this.bookingRepository.findLocationForAvailability(
      payload.locationId,
    );
    if (!location || !location.isActive || location.isLocked) {
      throw new NotFoundException('Location not found');
    }

    const { unitPrice, durationUnits } = this.getPrice(window, location);

    const availableRooms = await this.bookingRepository.getAvailableRooms(
      payload.locationId,
      window,
      location,
    );

    const roomCount = payload.roomCount ?? 1;
    const estimatedTotal = unitPrice * durationUnits * roomCount;
    const depositAmount = Math.round(estimatedTotal * 0.15);

    return {
      availableRooms,
      bookingType: window.bookingType,
      unitPrice,
      durationUnits,
      roomCount,
      estimatedTotal,
      depositAmount,
    };
  }

  private getPrice(
    window: ReturnType<typeof resolveBookingWindow>,
    location: Pick<
      TBLocation,
      'hourlyPrice' | 'nightlyPrice' | 'price' | 'minHours'
    >,
  ) {
    let unitPrice: number;
    let durationUnits: number;

    if (window.bookingType === BookingType.HOURLY) {
      unitPrice = Number(location.hourlyPrice);
      if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
        throw new BadRequestException(
          'Địa điểm không hỗ trợ hình thức thuê theo giờ',
        );
      }
      const rawHours = calculateDurationHours(window.startTime, window.endTime);
      const minHours = Number(location.minHours ?? 1);
      if (rawHours < minHours) {
        throw new BadRequestException(
          `Thời lượng thuê theo giờ tối thiểu là ${minHours} giờ`,
        );
      }
      durationUnits = Math.ceil(rawHours);
    } else {
      unitPrice = Number(location.nightlyPrice ?? location.price);
      if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
        throw new BadRequestException(
          'Địa điểm không hỗ trợ hình thức thuê theo đêm',
        );
      }
      durationUnits = getDateRange(window.startDate, window.endDate).length;
    }

    return { unitPrice, durationUnits };
  }

  public async findBooking(
    where: FindOptionsWhere<TBBooking>,
  ): Promise<TBBooking> {
    return await this.bookingRepository.findBooking(where);
  }

  /**
   * Cập nhật trạng thái booking. Hỗ trợ nhận EntityManager để chạy trong transaction.
   */
  public async updateBookingStatus(
    bookingId: number,
    status: BookingStatus,
    note?: string,
    manager?: EntityManager,
  ): Promise<void> {
    const repo = manager
      ? manager.getRepository(TBBooking)
      : this.dataSource.getRepository(TBBooking);

    const updateData: Partial<TBBooking> = { status };
    if (note !== undefined) {
      updateData.note = note;
    }
    await repo.update({ id: bookingId }, updateData);
  }

  /**
   * Phục hồi availability khi hủy booking.
   */
  public async restoreAvailabilities(
    locationId: number,
    dateStrings: string[],
    rooms: number,
  ): Promise<void> {
    await this.bookingRepository.restoreAvailabilities(
      locationId,
      dateStrings,
      rooms,
    );
  }

  public async restoreBookingAvailabilities(
    booking: TBBooking,
    manager?: EntityManager,
  ): Promise<void> {
    if (booking.bookingType === BookingType.HOURLY) {
      return;
    }

    const dateStrings = getDateRange(booking.startDate, booking.endDate).map(
      (d) => formatDateString(d),
    );
    await this.bookingRepository.restoreAvailabilities(
      booking.locationId,
      dateStrings,
      booking.roomNumber,
      manager,
    );
  }

  /**
   * Tìm các booking đã hết hạn (PENDING_PAYMENT hoặc CREATED quá thời gian).
   */
  public async lockBooking(
    id: number,
    skipLocked = false,
  ): Promise<TBBooking | null> {
    return this.bookingRepository.lockBooking(id, skipLocked);
  }

  public async findExpiredBookings(
    expirationTime: Date,
    now?: Date,
  ): Promise<TBBooking[]> {
    return await this.bookingRepository.findExpiredBookings(
      expirationTime,
      now,
    );
  }

  /**
   * Validate booking có thể hủy được không.
   */
  public validateBookingCanBeCancelled(status: BookingStatus): void {
    if (
      ![
        BookingStatus.CREATED,
        BookingStatus.PENDING_PAYMENT,
        BookingStatus.CONFIRMED,
      ].includes(status)
    ) {
      throw new BadRequestException('Đặt phòng không ở trạng thái có thể hủy');
    }
  }

  /**
   * Validate thông tin ngân hàng cho hoàn tiền.
   */
  public validateBankDetails(payload: CancelBookingRequestDto): void {
    if (!payload.bankName || !payload.accountNumber || !payload.accountHolder) {
      throw new BadRequestException(
        'Vui lòng cung cấp đầy đủ thông tin ngân hàng (bankName, accountNumber, accountHolder) để nhận tiền hoàn.',
      );
    }
  }
}
