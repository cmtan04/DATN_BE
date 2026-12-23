import { BookingType } from '@/assets/enum/payment.enum';
import { formatDateString } from './date.util';

/** Check-in time the refund policy counts from. Nightly stays start at 14:00. */
export const refundCheckInAt = (booking: {
  bookingType: BookingType;
  startDate: Date | string;
  startTime?: Date | null;
}): Date =>
  // Nightly bookings of old versions hold a start time that means nothing.
  booking.bookingType === BookingType.HOURLY && booking.startTime
    ? booking.startTime
    : new Date(formatDateString(booking.startDate) + 'T14:00:00+07:00');

export function calculateRefundPercentage(
  bookingStartDate: Date | string,
  bookingStartTime?: Date | null,
): number {
  const checkIn = refundCheckInAt({
    bookingType: bookingStartTime ? BookingType.HOURLY : BookingType.NIGHTLY,
    startDate: bookingStartDate,
    startTime: bookingStartTime,
  });
  const diffHours = (checkIn.getTime() - Date.now()) / 3_600_000;
  if (diffHours >= 72) return 100;
  if (diffHours >= 24) return 50;
  return 0;
}

/** Cancellation fee is shared 50/50; the odd dong stays with the platform. */
export function splitCancellationFee(fee: number): {
  ownerShare: number;
  platformShare: number;
} {
  const ownerShare = Math.floor(fee / 2);
  return { ownerShare, platformShare: fee - ownerShare };
}
