import { BookingStatus } from '@/assets/enum/payment.enum';
import { stayEndOf } from './booking-closure.util';
import { refundCheckInAt } from './refund.util';

/** Cancelling is free until then: guests cannot call first, then cancel. */
const CONTACT_LEAD_MS = 72 * 3_600_000;

type Stay = Parameters<typeof refundCheckInAt>[0] &
  Parameters<typeof stayEndOf>[0];
type Booking = Stay & { status: BookingStatus | number };

export const contactOpensAt = (booking: Stay): Date =>
  new Date(refundCheckInAt(booking).getTime() - CONTACT_LEAD_MS);

/** Whether guest and owner may see how to reach each other. */
export function isContactOpen(booking: Booking, now = Date.now()): boolean {
  const status = Number(booking.status);
  if (status === Number(BookingStatus.CHECKED_IN)) return true;
  return (
    status === Number(BookingStatus.CONFIRMED) &&
    now > contactOpensAt(booking).getTime() &&
    now < stayEndOf(booking).getTime()
  );
}

/** What the owner sees of a guest; null when it will not open any more. */
export function guestContact(
  booking: Booking,
  email: string | null | undefined,
  phoneNumber: string | null | undefined,
) {
  const open = isContactOpen(booking);
  const opensAt = contactOpensAt(booking);
  const upcoming =
    Number(booking.status) === Number(BookingStatus.CONFIRMED) &&
    opensAt.getTime() >= Date.now();
  return {
    guest: {
      email: open ? (email ?? null) : null,
      phoneNumber: open ? phoneNumber || null : null,
    },
    contactOpensAt: open || upcoming ? opensAt : null,
  };
}
