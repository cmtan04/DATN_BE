import { MAX_BUFFER_MINUTES } from '@/common/validators/validators';
import {
  HOLD_SLOT_TTL_MS,
  HoldSlotCacheService,
} from './hold-slot-cache.service';
import { Injectable } from '@nestjs/common';
import { BookingRepository } from '@/repositories/booking.repository';
import {
  BookingTicketResponseDto,
  CheckInBookingRequestDto,
  CheckInOutResponseDto,
  CompleteBookingRequestDto,
  CreateBookingRequestDto,
  CreateBookingResponseDto,
  GetAvailableRoomsPreviewRequestDto,
  GetAvailableRoomsPreviewResponseDto,
  GetAvailableRoomsRequestDto,
  GetAvailableRoomsResponseDto,
  CancelBookingRequestDto,
  GetUserBookingsRequestDto,
  GetUserBookingsResponseDto,
  UserBookingItemDto,
  RawBookingData,
} from '@/dtos/booking.dto';
import {
  BookingStatus,
  BookingType,
  NoShowState,
  RefundStatus,
} from '@/assets/enum/payment.enum';
import {
  addMinutes,
  calculateDurationHours,
  formatDateString,
  formatVnTime,
  getCheckInWindow,
  getDateRange,
  getTouchedDateStrings,
  toVnDateString,
  resolveRequestedWindow,
} from '@/utils/date.util';
import {
  completedNotice,
  guestDeadline,
  isCancelledByAdmin,
} from '@/utils/booking-closure.util';
import { contactOpensAt, isContactOpen } from '@/utils/contact-visibility.util';
import { isOwnerInactive } from '@/utils/owner.util';
import {
  ACCOUNT_NUMBER,
  cleanAccount,
  guestRefundStatus,
} from '@/utils/bank-transfer.util';
import { findRefundBank, getBankNameByBin } from '@/utils/vietqr-bank.util';
import { getSupportZalo } from '@/utils/support.util';
import { generateCode } from '@/utils/nanoID.util';
import { signQrTicketToken, verifyQrTicketToken } from '@/utils/qr-ticket.util';
import {
  DataSource,
  EntityManager,
  FindOptionsWhere,
  In,
  LessThan,
  MoreThan,
  Not,
} from 'typeorm';
import { TBLocation } from '@/entities/location/location.entity';
import { TBLocationAddress } from '@/entities/location/location-address.entity';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBUserProfile } from '@/entities/user/user_profile.entity';
import { TBBooking } from '@/entities/booking.entity';

import { NotificationWriter } from '@/services/notification-writer.service';
import { NotificationType } from '@/assets/enum/notification.enum';
import { NotificationResponseDto } from '@/dtos/notification.dto';
import { appError } from '@common/errors/app-error';

const MAX_UNPAID_HOLDS = 3;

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
        refundStatus: guestRefundStatus(b.refundStatus),
        refundBankUpdateReason:
          b.refundStatus === RefundStatus.NEEDS_BANK_INFO
            ? (b.refundAdminNote ?? null)
            : null,
        refundAmount: b.refundAmount == null ? null : Number(b.refundAmount),
        cancelledByAdmin: isCancelledByAdmin({ ...b, userId }),
        cancelReason: b.cancelReason ?? null,
        noShowState: b.noShowState ?? null,
        guestDeadline: guestDeadline(b),
        canClaimArrival: b.noShowState === NoShowState.WAITING_GUEST,
        ...(b.refundStatus === RefundStatus.REJECTED
          ? {
              refundRejectReason: b.refundAdminNote ?? null,
              supportZalo: getSupportZalo(),
            }
          : { refundRejectReason: null, supportZalo: null }),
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
    const window = resolveRequestedWindow(payload);
    this.assertNotPast(window);
    await this.assertNotHeld(userId, payload, window);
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
          throw appError('LOCATION_NOT_FOUND');
        }

        if (await isOwnerInactive(manager, location.ownerId))
          throw appError('LOCATION_NOT_FOUND');
        if (location.ownerId === userId) throw appError('BOOKING_OWN_LOCATION');
        // ponytail: only bookings of the same place wait for each other here, so
        // parallel requests for other places can pass the cap; lock the user if
        // that gets abused.
        const unpaidHolds = await manager.count(TBBooking, {
          where: {
            userId,
            status: In([BookingStatus.CREATED, BookingStatus.PENDING_PAYMENT]),
            holdExpiresAt: MoreThan(new Date()),
          },
        });
        if (unpaidHolds >= MAX_UNPAID_HOLDS)
          throw appError('BOOKING_TOO_MANY_HOLDS', { max: MAX_UNPAID_HOLDS });
        const { unitPrice, durationUnits } = this.getPrice(window, location);
        const totalAmount = unitPrice * durationUnits * payload.roomNumber;
        if (!Number.isSafeInteger(totalAmount) || totalAmount > 2_147_483_647) {
          throw appError('BOOKING_TOTAL_INVALID');
        }
        const maxQuantity = location.quantity ?? 0;
        const buffer = Math.min(
          Number(location.bufferMinutes ?? 0),
          MAX_BUFFER_MINUTES,
        );
        const token = this.holdSlots.reserve(
          location.id,
          window.startTime.getTime(),
          addMinutes(window.endTime, buffer).getTime(),
          payload.roomNumber,
          maxQuantity,
        );
        if (!token) throw appError('BOOKING_SOLD_OUT');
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
        if (available < payload.roomNumber) throw appError('BOOKING_SOLD_OUT');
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
    const window = resolveRequestedWindow(payload);
    this.assertNotPast(window);

    const location = await this.findOpenLocation(payload.locationId);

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

  /** Rooms free on each of the next nights or hours, for the calendar. */
  public async getAvailableRoomsPreview({
    locationId,
    bookingType,
    from,
    count,
    hours = 1,
  }: GetAvailableRoomsPreviewRequestDto): Promise<GetAvailableRoomsPreviewResponseDto> {
    const isHourly = bookingType === BookingType.HOURLY;
    const windows = Array.from({ length: count }, (_, index) => {
      if (isHourly) {
        const startTime = addMinutes(from, index * 60);
        return resolveRequestedWindow({
          bookingType,
          startTime,
          endTime: addMinutes(startTime, hours * 60),
        });
      }
      const day = (offset: number) =>
        new Date(
          from.getFullYear(),
          from.getMonth(),
          from.getDate() + index + offset,
        );
      return resolveRequestedWindow({
        bookingType,
        startDate: day(0),
        endDate: day(1),
      });
    });

    const location = await this.findOpenLocation(locationId);
    this.getPrice(windows[0], location);

    const rooms = await this.bookingRepository.getAvailableRoomsForWindows(
      locationId,
      windows,
      location,
    );
    return {
      availableRooms: rooms.map((free, index) =>
        this.isPast(windows[index]) ? 0 : free,
      ),
    };
  }

  private async findOpenLocation(locationId: number) {
    const location =
      await this.bookingRepository.findLocationForAvailability(locationId);
    if (!location || !location.isActive || location.isLocked) {
      throw appError('LOCATION_NOT_FOUND');
    }
    return location;
  }

  /**
   * Refuses rooms that others hold before queueing for the lock. It only says
   * no: whoever passes is checked again under the lock in createBooking.
   */
  private async assertNotHeld(
    userId: number,
    { locationId, roomNumber }: CreateBookingRequestDto,
    window: ReturnType<typeof resolveRequestedWindow>,
  ): Promise<void> {
    const held = this.holdSlots.getHeldRooms(
      locationId,
      window.startTime.getTime(),
      window.endTime.getTime(),
    );
    if (
      held > 0 &&
      (await this.dataSource.manager.exists(TBLocation, {
        where: {
          id: locationId,
          isActive: true,
          isLocked: false,
          ownerId: Not(userId),
          quantity: LessThan(held + roomNumber),
        },
      }))
    )
      throw appError('BOOKING_SOLD_OUT');
  }

  /** Tonight can still be booked after the usual check-in hour. */
  private isPast(window: ReturnType<typeof resolveRequestedWindow>): boolean {
    const now = new Date();
    return window.bookingType === BookingType.HOURLY
      ? window.startTime < now
      : formatDateString(window.startDate) < toVnDateString(now);
  }

  private assertNotPast(window: ReturnType<typeof resolveRequestedWindow>) {
    if (this.isPast(window))
      throw appError(
        window.bookingType === BookingType.HOURLY
          ? 'BOOKING_START_TIME_PAST'
          : 'BOOKING_START_DATE_PAST',
      );
  }

  private getPrice(
    window: ReturnType<typeof resolveRequestedWindow>,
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
        throw appError('BOOKING_HOURLY_UNSUPPORTED');
      }
      const rawHours = calculateDurationHours(window.startTime, window.endTime);
      const minHours = Number(location.minHours ?? 1);
      if (rawHours < minHours) {
        throw appError('BOOKING_MIN_HOURS', { minHours });
      }
      durationUnits = Math.ceil(rawHours);
    } else {
      // A place rented by the hour only keeps its hourly price in `price`.
      unitPrice = Number(
        location.nightlyPrice ?? (location.hourlyPrice ? 0 : location.price),
      );
      if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
        throw appError('BOOKING_NIGHTLY_UNSUPPORTED');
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
    /** Replaces what the customer wrote, so pass only the customer's text. */
    note?: string,
    manager?: EntityManager,
  ): Promise<void> {
    const repo = manager
      ? manager.getRepository(TBBooking)
      : this.dataSource.getRepository(TBBooking);

    const updateData: Partial<TBBooking> = { status };
    if (status === BookingStatus.CANCELLED) updateData.cancelledAt = new Date();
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
  public async lockBooking(id: number): Promise<TBBooking | null> {
    return this.bookingRepository.lockBooking(id);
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
      throw appError('BOOKING_NOT_CANCELLABLE');
    }
  }

  /** Checks the account that receives a refund and returns what to store. */
  public validateBankDetails(
    payload: Pick<
      CancelBookingRequestDto,
      'bankBin' | 'bankName' | 'accountNumber' | 'accountHolder'
    >,
  ) {
    const bankName = payload.bankBin
      ? getBankNameByBin(payload.bankBin)
      : payload.bankName?.trim();
    const accountHolder = payload.accountHolder?.trim();
    if (!bankName || !payload.accountNumber || !accountHolder) {
      throw appError('REFUND_BANK_INFO_REQUIRED');
    }
    const accountNumber = cleanAccount(payload.accountNumber);
    if (!ACCOUNT_NUMBER.test(accountNumber))
      throw appError('REFUND_ACCOUNT_FORMAT');
    return {
      // Null when the typed name is not recognised: the admin then picks one.
      bankBin:
        findRefundBank({ bankBin: payload.bankBin, bankName }).bin ?? null,
      bankName,
      accountNumber,
      accountHolder,
    };
  }

  /**
   * UC-05.1: Lấy vé điện tử QR cho đơn đã thanh toán hoặc đã check-in.
   */
  public async getBookingTicket(
    userId: number,
    bookingCode: string,
  ): Promise<BookingTicketResponseDto> {
    const code = bookingCode.trim();
    const bookingRepo = this.dataSource.getRepository(TBBooking);
    const booking = await bookingRepo.findOne({
      where: { bookingCode: code.toUpperCase() },
    });
    if (!booking || booking.userId !== userId) {
      throw appError('BOOKING_NOT_FOUND');
    }
    if (
      booking.status !== BookingStatus.CONFIRMED &&
      booking.status !== BookingStatus.CHECKED_IN
    ) {
      throw appError('CHECKIN_TICKET_UNAVAILABLE');
    }

    let qrTicketToken = booking.qrTicketToken;
    if (!qrTicketToken) {
      qrTicketToken = signQrTicketToken({
        bookingId: booking.id,
        bookingCode: booking.bookingCode,
        userId: booking.userId,
        locationId: booking.locationId,
      });
      await bookingRepo.update({ id: booking.id }, { qrTicketToken });
    }

    const location = await this.dataSource
      .getRepository(TBLocation)
      .findOne({ where: { id: booking.locationId } });
    const address = location?.locationAddressId
      ? await this.dataSource
          .getRepository(TBLocationAddress)
          .findOne({ where: { id: location.locationAddressId } })
      : null;
    const { user: guest, profile } = await this.findPerson(booking.userId);
    const owner = location ? await this.findPerson(location.ownerId) : null;

    return {
      bookingId: booking.id,
      bookingCode: booking.bookingCode,
      qrTicketToken,
      status: booking.status,
      bookingType: booking.bookingType,
      startDate: booking.startDate,
      endDate: booking.endDate,
      startTime: booking.startTime ?? null,
      endTime: booking.endTime ?? null,
      roomNumber: booking.roomNumber,
      totalAmount: booking.totalAmount,
      depositAmount: booking.quotedDepositAmount ?? null,
      checkedInAt: booking.checkedInAt ?? null,
      checkedOutAt: booking.checkedOutAt ?? null,
      location: {
        id: booking.locationId,
        name: location?.name ?? '',
        address: address?.fullAddress ?? null,
      },
      guest: {
        id: booking.userId,
        fullName: profile?.fullName ?? null,
        phoneNumber: profile?.phoneNumber ?? null,
        email: guest?.email ?? '',
      },
      owner: owner && {
        fullName: owner.profile?.fullName ?? null,
        phoneNumber: isContactOpen(booking)
          ? owner.profile?.phoneNumber || null
          : null,
      },
      contactOpensAt: contactOpensAt(booking),
    };
  }

  private async findPerson(id: number) {
    const user = await this.dataSource
      .getRepository(TBUserDefault)
      .findOne({ where: { id } });
    const profile = user?.userProfileId
      ? await this.dataSource
          .getRepository(TBUserProfile)
          .findOne({ where: { id: user.userProfileId } })
      : null;
    return { user, profile };
  }

  /**
   * UC-05.2: Chủ cơ sở quét mã QR hoặc nhập mã đơn để xác thực check-in.
   */
  public async checkInBooking(
    ownerId: number,
    payload: CheckInBookingRequestDto,
  ): Promise<CheckInOutResponseDto> {
    const rawQr = payload.qrToken?.trim() || '';
    const rawCode = payload.bookingCode?.trim().toUpperCase() || '';
    if (!rawQr && !rawCode) {
      throw appError('CHECKIN_CODE_REQUIRED');
    }

    let targetCode = rawCode;
    if (rawQr) {
      const verified = verifyQrTicketToken(rawQr);
      if (!verified) {
        throw appError('CHECKIN_QR_INVALID');
      }
      if (rawCode && rawCode !== verified.bookingCode) {
        throw appError('CHECKIN_QR_CODE_MISMATCH');
      }
      targetCode = verified.bookingCode;
    }

    let notifications: NotificationResponseDto[] = [];
    let guestId: number | undefined;
    const result = await this.dataSource.transaction(async (manager) => {
      const bookingRepo = manager.getRepository(TBBooking);
      const booking = await bookingRepo
        .createQueryBuilder('b')
        .setLock('pessimistic_write')
        .where('b.bookingCode = :code', { code: targetCode })
        .getOne();

      if (!booking) {
        throw appError('BOOKING_NOT_FOUND');
      }
      if (rawQr && booking.qrTicketToken !== rawQr) {
        throw appError('CHECKIN_QR_BOOKING_MISMATCH');
      }

      const location = await manager
        .getRepository(TBLocation)
        .findOne({ where: { id: booking.locationId } });
      if (!location || location.ownerId !== ownerId) {
        throw appError('CHECKIN_FORBIDDEN');
      }

      this.assertNotProcessed(booking);
      if (booking.status !== BookingStatus.CONFIRMED) {
        throw appError('CHECKIN_NOT_CONFIRMED');
      }

      const now = new Date();
      const { opensAt, closesAt } = getCheckInWindow(booking);
      if (now < opensAt || now >= closesAt) {
        const window = `từ ${formatVnTime(opensAt)} đến trước ${formatVnTime(closesAt)}`;
        throw appError(
          now < opensAt ? 'CHECKIN_TOO_EARLY' : 'CHECKIN_TOO_LATE',
          { window },
        );
      }

      booking.status = BookingStatus.CHECKED_IN;
      booking.checkedInAt = now;
      await bookingRepo.save(booking);
      notifications = await this.notificationWriter.record(manager, [
        {
          userId: booking.userId,
          type: NotificationType.BOOKING_CHECKED_IN,
          audience: 'client',
          eventKey: `booking:${booking.id}:checked-in`,
          title: 'Nhận phòng thành công',
          message: `Bạn đã nhận phòng tại ${location.name} (đơn ${booking.bookingCode}).`,
          bookingCode: booking.bookingCode,
        },
      ]);
      guestId = booking.userId;

      return {
        bookingId: booking.id,
        bookingCode: booking.bookingCode,
        status: booking.status,
        checkedInAt: now,
        checkedOutAt: booking.checkedOutAt ?? null,
        message: 'Check-in thành công',
      };
    });
    this.notificationWriter.publish(notifications, guestId);
    return result;
  }

  private assertNotProcessed(booking: TBBooking): void {
    const processed: Partial<
      Record<
        BookingStatus,
        [
          `CHECKIN_ALREADY_${'DONE' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW'}`,
          Date | null,
        ]
      >
    > = {
      [BookingStatus.CHECKED_IN]: ['CHECKIN_ALREADY_DONE', booking.checkedInAt],
      [BookingStatus.COMPLETED]: [
        'CHECKIN_ALREADY_COMPLETED',
        booking.checkedOutAt,
      ],
      [BookingStatus.CANCELLED]: [
        'CHECKIN_ALREADY_CANCELLED',
        booking.cancelledAt,
      ],
      [BookingStatus.NO_SHOW]: ['CHECKIN_ALREADY_NO_SHOW', booking.noShowAt],
    };
    const found = processed[booking.status];
    if (!found) return;
    const [code, processedAt] = found;
    throw appError(
      code,
      { at: processedAt ? ` (${formatVnTime(processedAt)})` : '' },
      { extra: { processedAt: processedAt ?? null } },
    );
  }

  /**
   * UC-05.3: Chủ cơ sở xác nhận trả phòng (hoàn tất đơn).
   */
  public async completeBooking(
    ownerId: number,
    payload: CompleteBookingRequestDto,
  ): Promise<CheckInOutResponseDto> {
    const rawCode = payload.bookingCode?.trim().toUpperCase() || '';
    const bookingId = payload.bookingId;
    if (!rawCode && !bookingId) {
      throw appError('CHECKOUT_CODE_REQUIRED');
    }

    let notifications: NotificationResponseDto[] = [];
    let guestId: number | undefined;
    const result = await this.dataSource.transaction(async (manager) => {
      const bookingRepo = manager.getRepository(TBBooking);
      const qb = bookingRepo
        .createQueryBuilder('b')
        .setLock('pessimistic_write');
      if (rawCode) {
        qb.where('b.bookingCode = :code', { code: rawCode });
      } else {
        qb.where('b.id = :id', { id: bookingId });
      }
      const booking = await qb.getOne();

      if (!booking) {
        throw appError('BOOKING_NOT_FOUND');
      }

      const location = await manager
        .getRepository(TBLocation)
        .findOne({ where: { id: booking.locationId } });
      if (!location || location.ownerId !== ownerId) {
        throw appError('CHECKOUT_FORBIDDEN');
      }

      if (booking.status !== BookingStatus.CHECKED_IN) {
        this.assertNotProcessed(booking);
        throw appError('CHECKOUT_NOT_CHECKED_IN');
      }

      const now = new Date();
      booking.status = BookingStatus.COMPLETED;
      booking.checkedOutAt = now;
      await bookingRepo.save(booking);
      notifications = await this.notificationWriter.record(manager, [
        completedNotice(booking, location.name),
      ]);
      guestId = booking.userId;

      return {
        bookingId: booking.id,
        bookingCode: booking.bookingCode,
        status: booking.status,
        checkedInAt: booking.checkedInAt ?? null,
        checkedOutAt: now,
        message: 'Xác nhận trả phòng thành công',
      };
    });
    this.notificationWriter.publish(notifications, guestId);
    return result;
  }
}
