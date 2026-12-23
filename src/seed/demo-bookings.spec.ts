import { BookingStatus } from '@/assets/enum/payment.enum';
import { calculateRefundPercentage } from '@/utils/refund.util';
import { planDemoBookings } from './demo-bookings';

describe('planDemoBookings', () => {
  const now = new Date('2026-12-23T05:00:00Z');
  const places = [
    { id: 1, price: 1_500_000, quantity: 1 },
    { id: 2, price: 400_000, quantity: 6 },
  ];
  const taken = new Map([['2:2026-12-23', 5]]);
  const plan = planDemoBookings(places, 4, now, taken);

  afterEach(() => jest.useRealTimers());

  it('never sells more rooms than a place has', () => {
    const sold = new Map(taken);
    for (const { place, nights, rooms, status } of plan) {
      if (status === BookingStatus.CANCELLED) continue;
      for (const night of nights) {
        const key = `${place.id}:${night}`;
        sold.set(key, (sold.get(key) ?? 0) + rooms);
        expect(sold.get(key)).toBeLessThanOrEqual(place.quantity);
      }
    }
  });

  it('gives every booking a status that fits its dates', () => {
    expect(new Set(plan.map(({ status }) => status)).size).toBe(5);
    for (const b of plan) {
      expect(b.createdAt < now && b.createdAt < b.startTime).toBe(true);
      if (b.status === BookingStatus.CONFIRMED)
        expect(b.startTime > now).toBe(true);
      else if (b.status === BookingStatus.CHECKED_IN)
        expect(b.startTime <= now && b.endTime > now).toBe(true);
      else if (b.status !== BookingStatus.CANCELLED)
        expect(b.endTime <= now).toBe(true);
    }
  });

  it('refunds what the cancellation rules allow', () => {
    for (const b of plan.filter(({ cancelledAt }) => cancelledAt)) {
      jest.useFakeTimers().setSystemTime(b.cancelledAt!);
      expect(calculateRefundPercentage(b.nights[0], b.startTime)).toBe(
        b.refundPercentage,
      );
    }
  });
});
