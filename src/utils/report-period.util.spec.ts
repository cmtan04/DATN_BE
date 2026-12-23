import { BookingType } from '@/assets/enum/payment.enum';
import {
  buildSeries,
  countRoomDays,
  resolveReportPeriod,
} from './report-period.util';

describe('resolveReportPeriod', () => {
  it('uses Vietnam midnights as boundaries', () => {
    const period = resolveReportPeriod({
      fromDate: '2026-06-01',
      toDate: '2026-06-10',
    });
    expect(period).toMatchObject({
      groupBy: 'day',
      start: new Date('2026-05-31T17:00:00Z'),
      end: new Date('2026-06-10T17:00:00Z'),
    });
    expect(period.days).toHaveLength(10);
  });

  it('defaults to the current month in Vietnam', () => {
    // Already 1 March in Vietnam.
    expect(
      resolveReportPeriod({}, new Date('2028-02-29T17:00:00Z')),
    ).toMatchObject({ fromDate: '2028-03-01', toDate: '2028-03-31' });
    expect(
      resolveReportPeriod({}, new Date('2028-02-29T16:59:00Z')),
    ).toMatchObject({ fromDate: '2028-02-01', toDate: '2028-02-29' });
  });

  it('switches to months after 62 days', () => {
    const group = (toDate: string) =>
      resolveReportPeriod({ fromDate: '2026-01-01', toDate }).groupBy;
    expect(group('2026-03-03')).toBe('day');
    expect(group('2026-03-04')).toBe('month');
  });

  it.each([
    [{ fromDate: '2026-01-01' }],
    [{ toDate: '2026-01-01' }],
    [{ fromDate: '2026-01-02', toDate: '2026-01-01' }],
    [{ fromDate: '2026-01-01', toDate: '2027-01-02' }],
    [{ fromDate: '2026-02-30', toDate: '2026-03-01' }],
  ])('rejects %j', (query) => {
    expect(() => resolveReportPeriod(query)).toThrow();
  });
});

describe('occupancy and series', () => {
  const stay = (
    startDate: string,
    endDate: string,
    roomNumber = 1,
    bookingType = BookingType.NIGHTLY,
  ) => ({
    locationId: 1,
    bookingType,
    startDate,
    endDate,
    startTime: null,
    roomNumber,
  });

  it('gives 15% for one room over three of ten days in a two-room place', () => {
    const period = resolveReportPeriod({
      fromDate: '2026-06-01',
      toDate: '2026-06-10',
    });
    const sold = countRoomDays(period.days, new Map([[1, 2]]), [
      stay('2026-06-03', '2026-06-06'),
    ]);
    const total = [...sold.values()].reduce((sum, value) => sum + value, 0);
    expect(total / 20).toBe(0.15);
    const series = buildSeries(
      period,
      new Map([['2026-06-06', 5]]),
      sold,
      2,
      new Map([['2026-06-03', 4]]),
    );
    expect(series).toHaveLength(10);
    expect(series[2]).toEqual({
      date: '2026-06-03',
      revenue: 0,
      bookings: 4,
      occupancyRate: 50,
    });
    expect(series[5]).toMatchObject({
      revenue: 5,
      bookings: 0,
      occupancyRate: 0,
    });
  });

  it('caps a day at the room count and clips stays to the period', () => {
    const sold = countRoomDays(['2026-06-01'], new Map([[1, 2]]), [
      stay('2026-05-20', '2026-06-20'),
      stay('2026-06-01', '2026-06-01', 1, BookingType.HOURLY),
      stay('2026-06-01', '2026-06-01', 1, BookingType.HOURLY),
    ]);
    expect([...sold]).toEqual([['2026-06-01', 2]]);
  });

  it('reports zeros when there is nothing to sell', () => {
    const period = resolveReportPeriod({
      fromDate: '2026-06-01',
      toDate: '2026-06-01',
    });
    expect(buildSeries(period, new Map(), new Map(), 0, new Map())).toEqual([
      { date: '2026-06-01', revenue: 0, bookings: 0, occupancyRate: 0 },
    ]);
  });
});
