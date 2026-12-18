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
