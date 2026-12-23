import { BookingStatus, BookingType } from '@/assets/enum/payment.enum';
import { calculateRefundPercentage } from './refund.util';
import { contactOpensAt, isContactOpen } from './contact-visibility.util';

const HOUR = 3_600_000;
const at = (iso: string) => new Date(iso).getTime();

const hourly = {
  bookingType: BookingType.HOURLY,
  startDate: '2031-06-04',
  endDate: '2031-06-04',
  startTime: new Date('2031-06-04T03:00:00Z'),
  endTime: new Date('2031-06-04T06:00:00Z'),
};
const nightly = {
  bookingType: BookingType.NIGHTLY,
  startDate: '2031-06-04',
  endDate: '2031-06-06',
  startTime: null,
  endTime: null,
};

describe('contact visibility', () => {
  it.each([
    ['hourly', hourly, '2031-06-01T03:00:00Z', '2031-06-04T06:00:00Z'],
    ['nightly', nightly, '2031-06-01T07:00:00Z', '2031-06-06T05:00:00Z'],
  ])('opens a confirmed %s stay for its last 72 hours', (_, stay, from, to) => {
    const booking = { ...stay, status: BookingStatus.CONFIRMED };
    expect(contactOpensAt(booking)).toEqual(new Date(from));
    expect(isContactOpen(booking, at(from) - HOUR)).toBe(false);
    expect(isContactOpen(booking, at(from))).toBe(false);
    expect(isContactOpen(booking, at(from) + 1)).toBe(true);
    expect(isContactOpen(booking, at(to) - 1)).toBe(true);
    expect(isContactOpen(booking, at(to))).toBe(false);
  });

  it.each([
    ['hourly', hourly],
    ['nightly', nightly],
  ])('never opens while a %s stay cancels for free', (_, stay) => {
    const booking = { ...stay, status: BookingStatus.CONFIRMED };
    const opensAt = contactOpensAt(booking).getTime();
    const refundAt = (now: number) => {
      jest.useFakeTimers({ now });
      return calculateRefundPercentage(booking.startDate, booking.startTime);
    };
    try {
      expect(refundAt(opensAt)).toBe(100);
      expect(refundAt(opensAt + 1)).toBe(50);
    } finally {
      jest.useRealTimers();
    }
  });

  it('stays open for a checked-in guest and closed for every other status', () => {
    const open = at('2031-06-04T04:00:00Z');
    const late = at('2031-06-09T04:00:00Z');
    expect(
      isContactOpen({ ...hourly, status: BookingStatus.CHECKED_IN }, late),
    ).toBe(true);
    for (const status of [
      BookingStatus.CREATED,
      BookingStatus.PENDING_PAYMENT,
      BookingStatus.CANCELLED,
      BookingStatus.COMPLETED,
      BookingStatus.NO_SHOW,
    ])
      expect(isContactOpen({ ...hourly, status }, open)).toBe(false);
  });
});
