import {
  Injectable,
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

    const { booking, notifications } =
      await this.dataSource.manager.transaction(
        async (transactionalEntityManager) => {
          const location = await transactionalEntityManager.findOne(
            TBLocation,
            {
              where: { id: payload.locationId },
              select: {
                id: true,
                quantity: true,
                price: true,
                hourlyPrice: true,
                nightlyPrice: true,
                minHours: true,
                bufferMinutes: true,
              },
            },
          );

          if (!location) {
            throw new NotFoundException('Địa điểm không tồn tại');
          }

          if (window.bookingType === BookingType.HOURLY) {
            if (
              location.hourlyPrice == null ||
              Number(location.hourlyPrice) <= 0
            ) {
              throw new BadRequestException(
                'Địa điểm này không hỗ trợ thuê theo giờ',
              );
            }
            const durationHours = calculateDurationHours(
              window.startTime,
              window.endTime,
            );
            const minHours = Number(location.minHours ?? 1);
            if (durationHours < minHours) {
              throw new BadRequestException(
                `Thời gian thuê theo giờ tối thiểu là ${minHours} giờ`,
              );
            }
          } else {
            const nightlyPrice = Number(
              location.nightlyPrice ?? location.price,
            );
            if (!Number.isFinite(nightlyPrice) || nightlyPrice <= 0) {
              throw new BadRequestException(
                'Địa điểm này không hỗ trợ thuê theo đêm',
              );
            }
          }

          const maxQuantity = location.quantity ?? 0;
          const bufferMinutes = Number(location.bufferMinutes ?? 0);
          const dateStrings =
            window.bookingType === BookingType.NIGHTLY
              ? getDateRange(window.startDate, window.endDate).map((d) =>
                  formatDateString(d),
                )
              : getTouchedDateStrings(
                  window.startTime,
                  window.endTime,
                  bufferMinutes,
                );

          await this.bookingRepository.seedLocationAvailabilities(
            transactionalEntityManager,
            payload.locationId,
            dateStrings,
          );

          await this.bookingRepository.lockLocationAvailabilities(
            transactionalEntityManager,
            payload.locationId,
            dateStrings,
          );

          const availableRooms = await this.bookingRepository.getAvailableRooms(
            payload.locationId,
            window,
            location,
            transactionalEntityManager,
          );

          if (availableRooms < payload.roomNumber) {
            throw new BadRequestException(
              'Phòng đã hết trong khoảng thời gian này.',
            );
          }

          if (window.bookingType === BookingType.NIGHTLY) {
            await this.bookingRepository.updateAvailabilities(
              transactionalEntityManager,
              payload.locationId,
              dateStrings,
              payload.roomNumber,
              maxQuantity,
            );
          }

          const booking = await transactionalEntityManager.save(TBBooking, {
            locationId: payload.locationId,
            roomNumber: payload.roomNumber,
            totalAmount: payload.totalAmount,
            currency: payload.currency || 'vnd',
            bookingType: window.bookingType,
            startDate: window.startDate,
            endDate: window.endDate,
            startTime: window.startTime,
            endTime: window.endTime,
            bookingCode: generateCode(),
            userId,
          });
          const items = await this.notificationWriter.bookingNotifications(
            NotificationType.BOOKING_CREATED,
            booking,
            transactionalEntityManager,
          );
          const notifications = await this.notificationWriter.record(
            transactionalEntityManager,
            items,
          );
          return { booking, notifications };
        },
      );
    this.notificationWriter.publish(notifications);
    return booking;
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

  public async restoreBookingAvailabilities(booking: TBBooking): Promise<void> {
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

  public async findExpiredBookings(expirationTime: Date): Promise<TBBooking[]> {
    return await this.bookingRepository.findExpiredBookings(expirationTime);
  }

  /**
   * Validate booking có thể hủy được không.
   */
  public validateBookingCanBeCancelled(status: BookingStatus): void {
    if (status === BookingStatus.CANCELLED) {
      throw new BadRequestException('Đặt phòng đã bị hủy trước đó');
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
