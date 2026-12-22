import { formatDateString } from './date.util';

export function calculateRefundPercentage(
  bookingStartDate: Date | string,
  bookingStartTime?: Date | null,
): number {
  const checkIn =
    bookingStartTime ??
    new Date(formatDateString(bookingStartDate) + 'T14:00:00+07:00');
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
