import { BadRequestException } from '@nestjs/common';
import { BookingType } from '@/assets/enum/payment.enum';
import {
  formatDateString,
  getDateRange,
  toVnDateString,
  vnMidnight,
} from './date.util';

const DAY_MS = 86_400_000;
const MAX_DAYS = 366;
const MAX_DAILY_POINTS = 62;

export interface ReportPeriod {
  fromDate: string;
  toDate: string;
  groupBy: 'day' | 'month';
  /** Every calendar day of the period, in order. */
  days: string[];
  /** Half-open range of instants: [start, end). */
  start: Date;
  end: Date;
}

/** Calendar days are Vietnam days. Without dates: the current month. */
export function resolveReportPeriod(
  query: { fromDate?: string; toDate?: string },
  now = new Date(),
): ReportPeriod {
  let { fromDate, toDate } = query;
  if (!fromDate && !toDate) {
    const [year, month] = toVnDateString(now).split('-').map(Number);
    fromDate = toVnDateString(now).slice(0, 8) + '01';
    toDate = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  }
  if (!fromDate || !toDate)
    throw new BadRequestException('Vui lòng chọn cả ngày bắt đầu và kết thúc');

  const start = vnMidnight(fromDate);
  const last = vnMidnight(toDate);
  // Rejects dates such as 2026-02-30, which JavaScript would roll over.
  if (
    [start, last].some((date) => Number.isNaN(date.getTime())) ||
    toVnDateString(start) !== fromDate ||
    toVnDateString(last) !== toDate
  )
    throw new BadRequestException('Ngày không hợp lệ');
  const count = Math.round((last.getTime() - start.getTime()) / DAY_MS) + 1;
  if (count < 1)
    throw new BadRequestException('Ngày kết thúc phải từ ngày bắt đầu trở đi');
  if (count > MAX_DAYS)
    throw new BadRequestException(`Kỳ báo cáo tối đa ${MAX_DAYS} ngày`);

  return {
    fromDate,
    toDate,
    groupBy: count <= MAX_DAILY_POINTS ? 'day' : 'month',
    days: Array.from({ length: count }, (_, i) =>
      toVnDateString(new Date(start.getTime() + i * DAY_MS)),
    ),
    start,
    end: new Date(last.getTime() + DAY_MS),
  };
}

export interface OccupyingBooking {
  locationId: number;
  bookingType: BookingType;
  startDate: string;
  endDate: string;
  startTime: Date | null;
  roomNumber: number;
}

/** Room-days sold per day: nights for NIGHTLY, the start day for HOURLY. */
export function countRoomDays(
  days: string[],
  quantities: Map<number, number>,
  bookings: OccupyingBooking[],
): Map<string, number> {
  const inPeriod = new Set(days);
  const used = new Map<string, number>();
  for (const booking of bookings) {
    const occupied =
      booking.bookingType === BookingType.HOURLY
        ? [
            booking.startTime
              ? toVnDateString(booking.startTime)
              : booking.startDate,
          ]
        : getDateRange(booking.startDate, booking.endDate).map(
            formatDateString,
          );
    for (const day of occupied) {
      if (!inPeriod.has(day)) continue;
      const key = `${booking.locationId}:${day}`;
      used.set(key, (used.get(key) ?? 0) + Number(booking.roomNumber));
    }
  }
  const sold = new Map(days.map((day) => [day, 0]));
  for (const [key, rooms] of used) {
    const [locationId, day] = key.split(':');
    // Several hourly stays can share one room in a day.
    const capped = Math.min(rooms, quantities.get(Number(locationId)) ?? 0);
    sold.set(day, (sold.get(day) ?? 0) + capped);
  }
  return sold;
}

/** Percentage with one decimal; 0 when there is nothing to sell. */
export const percentage = (part: number, whole: number): number =>
  whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0;

/** A gapless series; `date` is YYYY-MM-DD, or YYYY-MM when grouped by month. */
export function buildSeries(
  period: Pick<ReportPeriod, 'days' | 'groupBy'>,
  revenueByDay: Map<string, number>,
  roomDays: Map<string, number>,
  totalRooms: number,
  bookingsByDay: Map<string, number>,
) {
  const buckets = new Map<
    string,
    { revenue: number; bookings: number; sold: number; capacity: number }
  >();
  for (const day of period.days) {
    const date = period.groupBy === 'day' ? day : day.slice(0, 7);
    const bucket = buckets.get(date) ?? {
      revenue: 0,
      bookings: 0,
      sold: 0,
      capacity: 0,
    };
    bucket.revenue += revenueByDay.get(day) ?? 0;
    bucket.bookings += bookingsByDay.get(day) ?? 0;
    bucket.sold += roomDays.get(day) ?? 0;
    bucket.capacity += totalRooms;
    buckets.set(date, bucket);
  }
  return [...buckets].map(([date, { revenue, bookings, sold, capacity }]) => ({
    date,
    revenue,
    bookings,
    occupancyRate: percentage(sold, capacity),
  }));
}
