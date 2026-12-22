import { BadRequestException } from '@nestjs/common';
import { BookingType } from '@/assets/enum/payment.enum';

export const DEFAULT_NIGHTLY_CHECKIN_HOUR = 14;
export const DEFAULT_NIGHTLY_CHECKOUT_HOUR = 12;

export interface ResolvedBookingWindow {
  bookingType: BookingType;
  startDate: Date;
  endDate: Date;
  startTime: Date;
  endTime: Date;
}

function parseDateOnly(date: Date | string): Date {
  if (typeof date === 'string') {
    const match = date.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      return new Date(
        parseInt(match[1], 10),
        parseInt(match[2], 10) - 1,
        parseInt(match[3], 10),
      );
    }
  }
  const d = new Date(date);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function combineDateAndHour(date: Date, hour: number): Date {
  return new Date(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), hour - 7),
  );
}

/**
 * Lấy danh sách ngày ( trả về 1 mảng )
 */
export function getDateRange(
  startDate: Date | string,
  endDate: Date | string,
): Date[] {
  const start = parseDateOnly(startDate);
  const end = parseDateOnly(endDate);
  const dates: Date[] = [];
  for (
    const date = new Date(start);
    date < end;
    date.setDate(date.getDate() + 1)
  ) {
    dates.push(new Date(date));
  }
  return dates;
}

export function formatDateString(date: Date | string): string {
  const d = parseDateOnly(date);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}

export function calculateDurationHours(startTime: Date, endTime: Date): number {
  return (endTime.getTime() - startTime.getTime()) / 3_600_000;
}

/**
 * Chuẩn hóa khoảng thời gian đặt phòng cho cả HOURLY và NIGHTLY.
 */
export function resolveBookingWindow(input: {
  bookingType?: BookingType;
  startDate?: Date | string | null;
  endDate?: Date | string | null;
  startTime?: Date | string | null;
  endTime?: Date | string | null;
}): ResolvedBookingWindow {
  const bookingType = input.bookingType ?? BookingType.NIGHTLY;

  if (bookingType === BookingType.HOURLY) {
    if (!input.startTime || !input.endTime) {
      throw new BadRequestException(
        'Đặt phòng theo giờ yêu cầu đầy đủ startTime và endTime',
      );
    }

    const startTime = new Date(input.startTime);
    const endTime = new Date(input.endTime);

    if (
      Number.isNaN(startTime.getTime()) ||
      Number.isNaN(endTime.getTime()) ||
      endTime <= startTime
    ) {
      throw new BadRequestException(
        'Khoảng thời gian thuê theo giờ không hợp lệ (endTime phải sau startTime)',
      );
    }

    return {
      bookingType,
      startDate: parseDateOnly(startTime),
      endDate: parseDateOnly(endTime),
      startTime,
      endTime,
    };
  }

  const rawStart = input.startDate ?? input.startTime;
  const rawEnd = input.endDate ?? input.endTime;

  if (!rawStart || !rawEnd) {
    throw new BadRequestException(
      'Đặt phòng theo đêm yêu cầu đầy đủ startDate và endDate',
    );
  }

  const startDate = parseDateOnly(rawStart);
  const endDate = parseDateOnly(rawEnd);

  if (
    Number.isNaN(startDate.getTime()) ||
    Number.isNaN(endDate.getTime()) ||
    endDate <= startDate
  ) {
    throw new BadRequestException('Ngày kết thúc phải sau ngày bắt đầu');
  }

  const startTime = combineDateAndHour(startDate, DEFAULT_NIGHTLY_CHECKIN_HOUR);
  const endTime = combineDateAndHour(endDate, DEFAULT_NIGHTLY_CHECKOUT_HOUR);

  return {
    bookingType,
    startDate,
    endDate,
    startTime,
    endTime,
  };
}

const MAX_STAY_DAYS = 365;

/** For windows typed by a client: an endless stay would block the server. */
export function resolveRequestedWindow(
  input: Parameters<typeof resolveBookingWindow>[0],
): ResolvedBookingWindow {
  const window = resolveBookingWindow(input);
  if (
    calculateDurationHours(window.startTime, window.endTime) >
    MAX_STAY_DAYS * 24
  )
    throw new BadRequestException(
      `Mỗi lần chỉ đặt được tối đa ${MAX_STAY_DAYS} ngày`,
    );
  return window;
}

/**
 * Lấy danh sách ngày (YYYY-MM-DD) mà khoảng [startTime, endTime + buffer) đi qua.
 */
export function getTouchedDateStrings(
  startTime: Date,
  endTime: Date,
  bufferMinutes = 0,
): string[] {
  const effectiveEnd = addMinutes(endTime, bufferMinutes);
  const startDay = parseDateOnly(startTime);
  const endDay = parseDateOnly(effectiveEnd);

  // Nếu effectiveEnd rơi đúng 00:00:00 của ngày mới, không tính ngày đó trừ khi startDay == endDay
  if (
    effectiveEnd.getHours() === 0 &&
    effectiveEnd.getMinutes() === 0 &&
    effectiveEnd.getSeconds() === 0 &&
    effectiveEnd.getMilliseconds() === 0 &&
    endDay > startDay
  ) {
    endDay.setDate(endDay.getDate() - 1);
  }

  const dates: string[] = [];
  for (const d = new Date(startDay); d <= endDay; d.setDate(d.getDate() + 1)) {
    dates.push(formatDateString(d));
  }
  return dates;
}

/** Calendar day (YYYY-MM-DD) in Vietnam, whatever the server time zone is. */
export function toVnDateString(date: Date): string {
  return addMinutes(date, 7 * 60)
    .toISOString()
    .slice(0, 10);
}

export const formatVnTime = (date: Date): string =>
  date.toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    dateStyle: 'short',
    timeStyle: 'short',
  });

export function vnMidnight(day: string): Date {
  return new Date(`${day}T00:00:00+07:00`);
}

/** Check-in is allowed all day from 00:00 on arrival until the rental ends. */
export function getCheckInWindow(booking: {
  bookingType: BookingType;
  startDate: Date | string;
  endDate: Date | string;
  startTime?: Date | null;
  endTime?: Date | null;
}): { opensAt: Date; closesAt: Date } {
  const arrival =
    booking.bookingType === BookingType.HOURLY && booking.startTime
      ? toVnDateString(booking.startTime)
      : formatDateString(booking.startDate);
  return {
    opensAt: vnMidnight(arrival),
    closesAt:
      booking.endTime ??
      new Date(
        `${formatDateString(booking.endDate)}T${DEFAULT_NIGHTLY_CHECKOUT_HOUR}:00:00+07:00`,
      ),
  };
}

/** Most rooms held at the same moment; intervals are half-open [start, end). */
export function peakRooms(
  intervals: { start: number; end: number; rooms: number }[],
): number {
  const events = intervals
    .flatMap(({ start, end, rooms }) => [
      { time: start, delta: rooms },
      { time: end, delta: -rooms },
    ])
    .sort((a, b) => a.time - b.time || a.delta - b.delta);
  let current = 0;
  let peak = 0;
  for (const { delta } of events) {
    current += delta;
    peak = Math.max(peak, current);
  }
  return peak;
}
