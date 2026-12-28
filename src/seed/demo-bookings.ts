import { BookingStatus, NoShowState } from '@/assets/enum/payment.enum';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const PAST_DAYS = 90;
const FUTURE_DAYS = 14;
const STAYS_PER_DAY = 2;

export interface DemoPlace {
  id: number;
  price: number;
  quantity: number;
}

export interface DemoBooking {
  place: DemoPlace;
  /** Index into the list of demo guests. */
  guest: number;
  rooms: number;
  nights: string[];
  startTime: Date;
  endTime: Date;
  createdAt: Date;
  status: BookingStatus;
  noShowState: NoShowState | null;
  cancelledAt: Date | null;
  /** Share of the deposit that goes back to a guest who cancelled. */
  refundPercentage: number;
  totalAmount: number;
  deposit: number;
}

/** Same numbers on every run, so a reseeded demo looks alike. */
const seededRandom = (seed: number) => () => {
  seed = (seed * 48271) % 2147483647;
  return seed / 2147483647;
};

/**
 * Bookings around `now` that never take more rooms than a place has. `taken`
 * holds the rooms already sold, keyed `<placeId>:<YYYY-MM-DD>`.
 */
export function planDemoBookings(
  places: DemoPlace[],
  guests: number,
  now: Date,
  taken: ReadonlyMap<string, number> = new Map(),
): DemoBooking[] {
  const random = seededRandom(20261223);
  const below = (max: number) => Math.floor(random() * max);
  const sold = new Map(taken);
  // Midnight in Vietnam today, as an instant.
  const today = Math.floor((now.getTime() + 7 * HOUR) / DAY) * DAY - 7 * HOUR;
  const plan: DemoBooking[] = [];

  for (let day = -PAST_DAYS; day <= FUTURE_DAYS; day++) {
    const weekday = new Date(today + day * DAY + 7 * HOUR).getUTCDay();
    const extra = [0, 5, 6].includes(weekday) ? 2 : below(2);
    for (let i = 0; i < STAYS_PER_DAY + extra; i++) {
      // Coming stays keep out of single-unit places, so those stay bookable.
      const open = day < 0 ? places : places.filter((p) => p.quantity >= 5);
      if (!open.length) continue;
      const place = open[below(open.length)];
      const checkIn = today + day * DAY + 14 * HOUR;
      const nightCount = 1 + below(3);
      const rooms = place.quantity >= 5 ? 1 + below(2) : 1;
      const nights = Array.from({ length: nightCount }, (_, n) =>
        new Date(checkIn + n * DAY).toISOString().slice(0, 10),
      );
      const endTime = new Date(checkIn + nightCount * DAY - 2 * HOUR);
      const createdAt = new Date(
        Math.min(
          checkIn - (4 + below(8)) * DAY + below(10) * HOUR,
          now.getTime() - (1 + below(48)) * HOUR,
        ),
      );
      const roll = random();
      const cancelled = roll < 0.16;
      const refundPercentage = [100, 50, 0][below(3)];
      // 100% needs 72 hours' notice, 50% needs 24; see refund.util.
      const notice = { 100: 80, 50: 40, 0: 10 }[refundPercentage]! * HOUR;
      const cancelledAt = new Date(checkIn - notice);
      // A cancellation that has not happened yet is still a live booking.
      const isCancelled =
        cancelled && cancelledAt <= now && cancelledAt > createdAt;
      const isNoShow = !isCancelled && roll < 0.2 && endTime <= now;

      const status = isCancelled
        ? BookingStatus.CANCELLED
        : isNoShow
          ? BookingStatus.NO_SHOW
          : endTime <= now
            ? BookingStatus.COMPLETED
            : checkIn <= now.getTime()
              ? BookingStatus.CHECKED_IN
              : BookingStatus.CONFIRMED;
      if (!isCancelled) {
        const keys = nights.map((night) => `${place.id}:${night}`);
        if (keys.some((k) => (sold.get(k) ?? 0) + rooms > place.quantity))
          continue;
        for (const k of keys) sold.set(k, (sold.get(k) ?? 0) + rooms);
      }
      const totalAmount = place.price * nightCount * rooms;
      plan.push({
        place,
        guest: below(guests),
        rooms,
        nights,
        startTime: new Date(checkIn),
        endTime,
        createdAt,
        status,
        noShowState: isNoShow ? NoShowState.CLOSED : null,
        cancelledAt: isCancelled ? cancelledAt : null,
        refundPercentage: isCancelled ? refundPercentage : 0,
        totalAmount,
        deposit: Math.round(totalAmount * 0.15),
      });
    }
  }
  return plan;
}
