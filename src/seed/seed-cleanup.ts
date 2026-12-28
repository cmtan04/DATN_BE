import { EntityManager, In } from 'typeorm';
import { BookingStatus } from '@/assets/enum/payment.enum';
import { TBBankTransfer } from '@/entities/bank_transfer.entity';
import { TBBooking } from '@/entities/booking.entity';
import { TBLocation } from '@/entities/location/location.entity';
import { TBLocationReview } from '@/entities/location/location_review.entity';
import { TBReviewReport } from '@/entities/location/review_report.entity';
import { TBOwnerPayout } from '@/entities/owner_payout.entity';
import { TBPayment } from '@/entities/payment.entity';
import { TBRefundRequest } from '@/entities/refund_request.entity';
import { LocationReviewRepository } from '@/repositories/location-review.repository';

/** Places keep their average rating in a column of their own. */
export async function refreshRatings(manager: EntityManager): Promise<void> {
  const repository = new LocationReviewRepository(
    manager.getRepository(TBLocationReview),
    manager.getRepository(TBLocation),
  );
  const places = await manager.find(TBLocation, { select: { id: true } });
  for (const { id } of places)
    await repository.recalculateLocationAverageRating(id);
}

/** Deletes seeded bookings with everything hanging off them. */
export async function removeBookings(
  manager: EntityManager,
  bookings: TBBooking[],
): Promise<void> {
  if (!bookings.length) return;
  const bookingId = In(bookings.map(({ id }) => id));
  const [refunds, payouts, reviews] = await Promise.all([
    manager.find(TBRefundRequest, { where: { bookingId }, withDeleted: true }),
    manager.find(TBOwnerPayout, { where: { bookingId }, withDeleted: true }),
    manager.find(TBLocationReview, { where: { bookingId }, withDeleted: true }),
  ]);
  const transfers = await manager.count(TBBankTransfer, {
    where: { sourceId: In([...refunds, ...payouts].map(({ id }) => id)) },
  });
  if (transfers)
    throw new Error(
      'Bank transfers may refer to seeded rows. Check them first.',
    );

  // Cancelling already gave the rooms back.
  for (const b of bookings.filter((x) => x.status !== BookingStatus.CANCELLED))
    await manager.query(
      `UPDATE tb_location_availability
       SET bookedCount = GREATEST(0, bookedCount - ?)
       WHERE locationId = ? AND date >= ? AND date < ?`,
      [b.roomNumber, b.locationId, b.startDate, b.endDate],
    );
  await manager.delete(TBReviewReport, {
    reviewId: In(reviews.map(({ id }) => id)),
  });
  await manager.delete(TBLocationReview, { bookingId });
  await manager.delete(TBOwnerPayout, { bookingId });
  await manager.delete(TBRefundRequest, { bookingId });
  await manager.delete(TBPayment, { bookingId });
  await manager.delete(TBBooking, { id: bookingId });
}
