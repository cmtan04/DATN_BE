import { calculateRefundPercentage } from './refund.util';

describe('refund policy', () => {
  afterEach(() => jest.useRealTimers());
  it.each([
    [72, 100],
    [71.99, 50],
    [24, 50],
    [23 + 50 / 60, 0],
  ])('uses exact lead time of %s hours for both modes', (hours, expected) => {
    const day = new Date('2031-06-01');
    const hourly = new Date('2031-06-01T12:00:00Z');
    const nightly = new Date('2031-06-01T07:00:00Z');
    jest.useFakeTimers({ now: hourly.getTime() - Math.round(hours * 3600000) });
    expect(calculateRefundPercentage(day, hourly)).toBe(expected);
    jest.setSystemTime(nightly.getTime() - Math.round(hours * 3600000));
    expect(calculateRefundPercentage(day)).toBe(expected);
  });
});
