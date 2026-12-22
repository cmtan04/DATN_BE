import { Injectable } from '@nestjs/common';

export const HOLD_SLOT_TTL_MS = 600_000;

interface HoldSlot {
  locationId: number;
  start: number;
  end: number;
  rooms: number;
  expiresAt: number;
}

@Injectable()
export class HoldSlotCacheService {
  // ponytail: process-local pre-check; use Redis if cross-instance fast rejection is needed.
  private readonly holds = new Map<number | symbol, HoldSlot>();

  reserve(
    locationId: number,
    start: number,
    end: number,
    rooms: number,
    capacity: number,
  ): symbol | null {
    if (this.getHeldRooms(locationId, start, end) + rooms > capacity)
      return null;
    const token = Symbol();
    this.holds.set(token, {
      locationId,
      start,
      end,
      rooms,
      expiresAt: Date.now() + HOLD_SLOT_TTL_MS,
    });
    return token;
  }

  attachBooking(token: symbol, bookingId: number, expiresAt: Date): void {
    const hold = this.holds.get(token);
    if (!hold) return;
    this.holds.delete(token);
    this.holds.set(bookingId, { ...hold, expiresAt: expiresAt.getTime() });
  }

  release(id: number | symbol): void {
    this.holds.delete(id);
  }

  getHeldRooms(locationId: number, start: number, end: number): number {
    const now = Date.now();
    const events: { time: number; delta: number }[] = [];
    for (const [id, hold] of this.holds) {
      if (hold.expiresAt <= now) {
        this.holds.delete(id);
        continue;
      }
      const overlapStart = Math.max(start, hold.start);
      const overlapEnd = Math.min(end, hold.end);
      if (hold.locationId === locationId && overlapStart < overlapEnd) {
        events.push(
          { time: overlapStart, delta: hold.rooms },
          { time: overlapEnd, delta: -hold.rooms },
        );
      }
    }
    events.sort((a, b) => a.time - b.time || a.delta - b.delta);
    let peak = 0;
    let held = 0;
    for (const { delta } of events) {
      held += delta;
      peak = Math.max(peak, held);
    }
    return peak;
  }
}
