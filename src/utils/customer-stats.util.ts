import { In, Repository } from 'typeorm';
import { BookingStatus } from '@/assets/enum/payment.enum';
import { isContactOpen } from './contact-visibility.util';
import { TBBooking } from '@/entities/booking.entity';
import { TBLocation } from '@/entities/location/location.entity';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBUserProfile } from '@/entities/user/user_profile.entity';

/** Bookings that were paid for and not called off. */
const VALID = [
  BookingStatus.CONFIRMED,
  BookingStatus.CHECKED_IN,
  BookingStatus.COMPLETED,
].join(', ');

export interface CustomerRow {
  id: number;
  fullName: string | null;
  email: string | null;
  phoneNumber: string | null;
  avatarUrl: string | null;
  status: number | null;
  bookingCount: number | string;
  totalAmount: number | string;
  lastBookingAt: Date;
}

/** Bookings `b` with their place `l`, guest `u` and the guest's profile `up`. */
export const bookingsWithGuest = (bookings: Repository<TBBooking>) =>
  bookings
    .createQueryBuilder('b')
    .innerJoin(TBLocation, 'l', 'l.id = b.locationId')
    .leftJoin(TBUserDefault, 'u', 'u.id = b.userId')
    .leftJoin(TBUserProfile, 'up', 'up.id = u.userProfileId');

/** One row per guest; the caller adds its own filters, order and limit. */
export const groupByCustomer = (query: ReturnType<typeof bookingsWithGuest>) =>
  query
    .select([
      'b.userId AS id',
      'up.fullName AS fullName',
      'u.email AS email',
      'up.phoneNumber AS phoneNumber',
      'up.avatarUrl AS avatarUrl',
      'u.status AS status',
      'COUNT(*) AS bookingCount',
      `SUM(IF(b.status IN (${VALID}), b.totalAmount, 0)) AS totalAmount`,
      'MAX(b.createdAt) AS lastBookingAt',
    ])
    .groupBy('b.userId')
    .addGroupBy('up.fullName')
    .addGroupBy('u.email')
    .addGroupBy('up.phoneNumber')
    .addGroupBy('up.avatarUrl')
    .addGroupBy('u.status');

export const toCustomer = (row: CustomerRow) => ({
  ...row,
  id: Number(row.id),
  bookingCount: Number(row.bookingCount),
  totalAmount: Number(row.totalAmount),
});

/** Owners see how to reach a guest only while a booking with them is open. */
export async function hideClosedContacts<T extends Pick<CustomerRow, 'id'>>(
  bookings: Repository<TBBooking>,
  ownerId: number,
  customers: T[],
) {
  const active = await bookings
    .createQueryBuilder('b')
    .innerJoin(TBLocation, 'l', 'l.id = b.locationId AND l.deletedAt IS NULL')
    .where({
      userId: In(customers.map(({ id }) => id)),
      status: In([BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN]),
    })
    .andWhere('l.ownerId = :ownerId', { ownerId })
    .getMany();
  const open = new Set(
    active
      .filter((booking) => isContactOpen(booking))
      .map(({ userId }) => userId),
  );
  return customers.map((customer) =>
    open.has(customer.id)
      ? customer
      : { ...customer, email: null, phoneNumber: null },
  );
}
