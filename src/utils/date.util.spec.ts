import { BookingType } from '@/assets/enum/payment.enum';
import {
  getCheckInWindow,
  peakRooms,
  resolveRequestedWindow,
  toVnDateString,
} from './date.util';

describe('resolveRequestedWindow', () => {
  const nightly = (startDate: string, endDate: string) =>
    resolveRequestedWindow({ startDate, endDate });
  const hourly = (startTime: string, endTime: string) =>
    resolveRequestedWindow({
      bookingType: BookingType.HOURLY,
      startTime,
      endTime,
    });

  it('accepts up to 365 nights and refuses anything longer', () => {
    expect(nightly('2031-01-01', '2032-01-01').startDate.getFullYear()).toBe(
      2031,
    );
    expect(() => nightly('2031-01-01', '2032-01-02')).toThrow('365');
    expect(() => nightly('2031-01-01', '9999-12-31')).toThrow('365');
  });

  it('applies the same limit to hourly stays', () => {
    expect(
      hourly('2031-01-01T00:00:00Z', '2031-01-01T05:00:00Z'),
    ).toBeDefined();
    expect(() =>
      hourly('2031-01-01T00:00:00Z', '9999-01-01T00:00:00Z'),
    ).toThrow('365');
  });
});

describe('getCheckInWindow', () => {
  const day = (value: string) => value as unknown as Date;

  it('opens a nightly stay at midnight in Vietnam and closes at its end time', () => {
    expect(
      getCheckInWindow({
        bookingType: BookingType.NIGHTLY,
        startDate: day('2031-06-01'),
        endDate: day('2031-06-03'),
        startTime: new Date('2031-06-01T07:00:00Z'),
        endTime: new Date('2031-06-03T05:00:00Z'),
      }),
    ).toEqual({
      opensAt: new Date('2031-05-31T17:00:00Z'),
      closesAt: new Date('2031-06-03T05:00:00Z'),
    });
  });

  it('falls back to noon on the checkout date', () => {
    expect(
      getCheckInWindow({
        bookingType: BookingType.NIGHTLY,
        startDate: day('2031-06-01'),
        endDate: day('2031-06-02'),
      }).closesAt,
    ).toEqual(new Date('2031-06-02T05:00:00Z'));
  });

  it('derives an hourly day from startTime, not from the server-local date', () => {
    // 06:00 in Vietnam on 2 June is still 1 June in UTC.
    expect(
      getCheckInWindow({
        bookingType: BookingType.HOURLY,
        startDate: day('2031-06-01'),
        endDate: day('2031-06-01'),
        startTime: new Date('2031-06-01T23:00:00Z'),
        endTime: new Date('2031-06-02T02:00:00Z'),
      }),
    ).toEqual({
      opensAt: new Date('2031-06-01T17:00:00Z'),
      closesAt: new Date('2031-06-02T02:00:00Z'),
    });
  });

  it('reads the Vietnam calendar day', () => {
    expect(toVnDateString(new Date('2031-06-01T16:59:59Z'))).toBe('2031-06-01');
    expect(toVnDateString(new Date('2031-06-01T17:00:00Z'))).toBe('2031-06-02');
  });
});

describe('peakRooms', () => {
  it('counts only rooms held at the same moment', () => {
    expect(peakRooms([])).toBe(0);
    expect(
      peakRooms([
        { start: 0, end: 10, rooms: 1 },
        { start: 10, end: 20, rooms: 2 },
      ]),
    ).toBe(2);
    expect(
      peakRooms([
        { start: 0, end: 11, rooms: 1 },
        { start: 10, end: 20, rooms: 2 },
      ]),
    ).toBe(3);
  });
});
