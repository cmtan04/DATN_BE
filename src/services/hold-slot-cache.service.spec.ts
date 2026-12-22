import {
  HOLD_SLOT_TTL_MS,
  HoldSlotCacheService,
} from './hold-slot-cache.service';

describe('HoldSlotCacheService', () => {
  afterEach(() => jest.useRealTimers());

  it('checks overlap peak, releases booking holds, and expires pending holds', () => {
    jest.useFakeTimers({ now: 0 });
    const cache = new HoldSlotCacheService();
    const first = cache.reserve(1, 100, 200, 1, 2);
    expect(first).not.toBeNull();
    cache.attachBooking(first!, 7, new Date(HOLD_SLOT_TTL_MS));
    expect(cache.reserve(1, 200, 300, 1, 2)).not.toBeNull();
    expect(cache.getHeldRooms(1, 100, 300)).toBe(1);
    expect(cache.getHeldRooms(2, 100, 300)).toBe(0);
    expect(cache.reserve(1, 150, 250, 2, 2)).toBeNull();
    cache.release(7);
    expect(cache.getHeldRooms(1, 100, 200)).toBe(0);
    jest.advanceTimersByTime(HOLD_SLOT_TTL_MS);
    expect(cache.getHeldRooms(1, 100, 300)).toBe(0);
  });
});
