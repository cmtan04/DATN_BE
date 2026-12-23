import { type EntityManager, In } from 'typeorm';
import { NotificationType } from '@/assets/enum/notification.enum';
import { BookingStatus, NoShowState } from '@/assets/enum/payment.enum';
import { TBBooking } from '@/entities/booking.entity';
import { getCheckInWindow } from './date.util';

/** How long owners may report, guests may answer, and stays may stay open. */
export const CLOSURE_GRACE_MS = 24 * 60 * 60_000;

/** End of the stay in SQL, for a booking aliased `b`. */
export const STAY_END = "COALESCE(b.endTime, TIMESTAMP(b.endDate, '05:00:00'))";

type Stay = Parameters<typeof getCheckInWindow>[0];

export const stayEndOf = (booking: Stay): Date =>
  getCheckInWindow(booking).closesAt;

export function canReportNoShow(
  booking: Stay & { status: BookingStatus },
  now = Date.now(),
): boolean {
  const end = stayEndOf(booking).getTime();
  return (
    Number(booking.status) === Number(BookingStatus.CONFIRMED) &&
    now >= end &&
    now < end + CLOSURE_GRACE_MS
  );
}

interface NoShowFields {
  noShowState: NoShowState | null;
  noShowAt: Date | null;
}

/** Until when the guest may answer; null when there is nothing to answer. */
export const guestDeadline = (booking: NoShowFields): Date | null =>
  booking.noShowState === NoShowState.WAITING_GUEST && booking.noShowAt
    ? new Date(new Date(booking.noShowAt).getTime() + CLOSURE_GRACE_MS)
    : null;

export interface OwnerNoShowStats {
  /** Every report, also those an admin overturned. */
  reportedNoShowCount: number;
  finishedCount: number;
}

/** How often each owner reports a no-show, to spot abuse before paying. */
export async function ownerNoShowStats(
  manager: EntityManager,
  ownerIds: number[],
): Promise<Map<number, OwnerNoShowStats>> {
  if (!ownerIds.length) return new Map();
  const rows: Record<'ownerId' | 'reported' | 'finished', string | number>[] =
    await manager.query(
      `SELECT l.ownerId, COUNT(b.noShowBy) AS reported, COUNT(*) AS finished
       FROM tb_booking b
       JOIN tb_location l ON l.id = b.locationId
       WHERE l.ownerId IN (?) AND b.deletedAt IS NULL
         AND (b.status IN (?) OR b.noShowBy IS NOT NULL)
       GROUP BY l.ownerId`,
      [
        [...new Set(ownerIds)],
        [BookingStatus.COMPLETED, BookingStatus.NO_SHOW],
      ],
    );
  return new Map(
    rows.map((row) => [
      Number(row.ownerId),
      {
        reportedNoShowCount: Number(row.reported),
        finishedCount: Number(row.finished),
      },
    ]),
  );
}

/** Which of these bookings are no-shows, to tell where a payout comes from. */
export async function noShowBookingIds(
  manager: EntityManager,
  bookingIds: number[],
): Promise<Set<number>> {
  const rows = await manager.find(TBBooking, {
    select: { id: true },
    where: { id: In(bookingIds), status: BookingStatus.NO_SHOW },
    withDeleted: true,
  });
  return new Set(rows.map(({ id }) => id));
}

export const isCancelledByAdmin = (booking: {
  cancelledBy: number | null;
  userId: number;
}): boolean =>
  booking.cancelledBy != null &&
  Number(booking.cancelledBy) !== Number(booking.userId);

export const completedNotice = (
  booking: Pick<TBBooking, 'id' | 'userId' | 'bookingCode'>,
  locationName: string,
) => ({
  userId: booking.userId,
  type: NotificationType.BOOKING_COMPLETED,
  audience: 'client' as const,
  eventKey: `booking:${booking.id}:completed`,
  title: 'Chuyến đi đã hoàn tất',
  message: `Cảm ơn bạn đã lưu trú tại ${locationName} (đơn ${booking.bookingCode}). Hãy chia sẻ đánh giá của bạn về cơ sở này.`,
  bookingCode: booking.bookingCode,
});
