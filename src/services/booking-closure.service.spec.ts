jest.mock('@/utils/nanoID.util', () => ({ generateCode: () => 'TEST' }));
jest.mock('typeorm-transactional', () => ({
  IsolationLevel: { READ_COMMITTED: 'READ COMMITTED' },
  Transactional: () => () => undefined,
  runOnTransactionCommit: jest.fn(),
}));

import { ConflictException, NotFoundException } from '@nestjs/common';
import {
  BookingStatus,
  BookingType,
  NoShowState,
} from '@/assets/enum/payment.enum';
import type { TBBooking } from '@/entities/booking.entity';
import { BookingClosureService } from './booking-closure.service';

const HOUR = 3_600_000;
const ago = (hours: number) => new Date(Date.now() - hours * HOUR);

describe('BookingClosureService', () => {
  const page = { getMany: jest.fn() };
  const builder: Record<string, jest.Mock> = {};
  for (const name of ['select', 'where', 'andWhere', 'orderBy', 'take'])
    builder[name] = jest.fn(() => ({ ...builder, ...page }));
  const manager = {
    findOne: jest.fn(),
    save: jest.fn(),
    createQueryBuilder: () => ({ ...builder, ...page }),
  };
  const bookings = { lockBooking: jest.fn() };
  const process = { createOwnerPayout: jest.fn() };
  const payments = { findPayments: jest.fn() };
  const notifications = { stage: jest.fn(), activeAdminIds: jest.fn() };
  const emails = { stage: jest.fn() };
  const service = new BookingClosureService(
    { manager } as never,
    bookings as never,
    process as never,
    payments as never,
    notifications as never,
    emails as never,
  );

  const make = (changes: Partial<TBBooking>) =>
    ({
      id: 5,
      userId: 11,
      locationId: 8,
      bookingCode: 'BK',
      bookingType: BookingType.HOURLY,
      startTime: ago(30),
      endTime: ago(1),
      status: BookingStatus.CONFIRMED,
      noShowState: null,
      noShowAt: null,
      noShowBy: null,
      ...changes,
    }) as TBBooking;
  const lockable = (changes: Partial<TBBooking>, ownerId = 9) => {
    const booking = make(changes);
    manager.findOne
      .mockResolvedValueOnce(booking)
      .mockResolvedValueOnce({ id: 8, ownerId, name: 'Villa' });
    return booking;
  };
  const close = async (changes: Partial<TBBooking>) => {
    const booking = make(changes);
    page.getMany.mockResolvedValueOnce([{ id: 5 }]);
    bookings.lockBooking.mockResolvedValueOnce(booking);
    await service.closeDueBookings();
    return booking;
  };

  beforeEach(() => {
    for (const mock of [
      page.getMany,
      manager.findOne,
      manager.save,
      bookings.lockBooking,
      process.createOwnerPayout,
      payments.findPayments,
      notifications.stage,
      notifications.activeAdminIds,
      emails.stage,
    ])
      mock.mockReset();
    notifications.activeAdminIds.mockResolvedValue([1, 2]);
    payments.findPayments.mockResolvedValue([{ amount: 100_001 }]);
  });

  it('records the report, tells the guest until when, and pays nothing yet', async () => {
    const booking = lockable({});
    const result = await service.reportNoShow(9, 'bk');
    expect(booking).toMatchObject({
      status: BookingStatus.NO_SHOW,
      noShowState: NoShowState.WAITING_GUEST,
      noShowBy: 9,
    });
    expect(result.guestDeadline?.getTime()).toBe(
      booking.noShowAt!.getTime() + 24 * HOUR,
    );
    expect(notifications.stage).toHaveBeenCalledWith(
      [expect.objectContaining({ userId: 11, bookingCode: 'BK' })],
      11,
    );
    expect(emails.stage).toHaveBeenCalledTimes(1);
    expect(process.createOwnerPayout).not.toHaveBeenCalled();
  });

  it.each([
    ['the stay is not over', { endTime: new Date(Date.now() + 1000) }],
    ['24 hours passed', { endTime: ago(24) }],
    ['the guest checked in', { status: BookingStatus.CHECKED_IN }],
    ['it was already reported', { status: BookingStatus.NO_SHOW }],
  ])('refuses a report when %s', async (_, changes) => {
    lockable(changes);
    await expect(service.reportNoShow(9, 'BK')).rejects.toThrow(
      ConflictException,
    );
    expect(manager.save).not.toHaveBeenCalled();
  });

  it('hides bookings of other owners and guests', async () => {
    lockable({}, 10);
    await expect(service.reportNoShow(9, 'BK')).rejects.toThrow(
      NotFoundException,
    );
    manager.findOne.mockReset();
    lockable({ noShowState: NoShowState.WAITING_GUEST });
    await expect(service.claimArrival(12, 'BK', 'x')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('lets the guest object once and alerts every admin', async () => {
    const booking = lockable({
      status: BookingStatus.NO_SHOW,
      noShowState: NoShowState.WAITING_GUEST,
      // Late, but not settled yet.
      noShowAt: ago(25),
    });
    await service.claimArrival(11, 'BK', 'Tôi đã ở');
    expect(booking).toMatchObject({
      noShowState: NoShowState.DISPUTED,
      arrivalNote: 'Tôi đã ở',
    });
    const [items] = notifications.stage.mock.calls[0] as [{ userId: number }[]];
    expect(items.map(({ userId }) => userId)).toEqual([1, 2]);
    manager.findOne.mockReset();
    manager.findOne.mockResolvedValue(booking);
    await expect(service.claimArrival(11, 'BK', 'x')).rejects.toThrow(
      ConflictException,
    );
  });

  it.each([
    [true, 9, BookingStatus.COMPLETED, null, 0],
    [false, 9, BookingStatus.NO_SHOW, NoShowState.CLOSED, 1],
    [false, null, BookingStatus.NO_SHOW, NoShowState.CLOSED, 0],
  ])(
    'decides guestStayed=%s reported by %s',
    async (guestStayed, noShowBy, status, noShowState, payouts) => {
      const booking = make({
        status: BookingStatus.NO_SHOW,
        noShowState: NoShowState.DISPUTED,
        noShowBy,
      });
      bookings.lockBooking.mockResolvedValue(booking);
      manager.findOne.mockResolvedValue({ ownerId: 9, name: 'Villa' });
      await expect(
        service.decide(5, 1, { guestStayed, note: 'Có ảnh' }),
      ).resolves.toEqual({ id: 5, status, noShowState });
      expect(booking).toMatchObject({
        noShowBy,
        noShowDecidedBy: 1,
        noShowDecisionNote: 'Có ảnh',
      });
      const notices = (
        notifications.stage.mock.calls as [
          { type: string; userId: number; bookingCode: string | null }[],
        ][]
      ).map(([[{ type, userId, bookingCode }]]) => [type, userId, bookingCode]);
      // Only the guest can open the booking in the app.
      expect(notices).toEqual([
        ...(guestStayed ? [['BOOKING_COMPLETED', 11, 'BK']] : []),
        ['NO_SHOW_DECIDED', 11, 'BK'],
        ['NO_SHOW_DECIDED', 9, null],
      ]);
      if (guestStayed) expect(booking.checkedOutAt).toEqual(booking.endTime);
      expect(process.createOwnerPayout).toHaveBeenCalledTimes(payouts);
      if (payouts)
        expect(process.createOwnerPayout).toHaveBeenCalledWith(
          booking,
          100_001,
          true,
        );
    },
  );

  it.each([null, NoShowState.WAITING_GUEST, NoShowState.CLOSED])(
    'decides only disputes, not %s',
    async (noShowState) => {
      bookings.lockBooking.mockResolvedValue(make({ noShowState }));
      await expect(
        service.decide(5, 1, { guestStayed: true, note: 'x' }),
      ).rejects.toThrow(ConflictException);
    },
  );

  it('closes an old confirmed booking without an email or a share', async () => {
    const booking = await close({ endTime: ago(24) });
    expect(booking).toMatchObject({
      status: BookingStatus.NO_SHOW,
      noShowState: NoShowState.WAITING_GUEST,
      noShowBy: null,
    });
    expect(emails.stage).not.toHaveBeenCalled();
    expect(process.createOwnerPayout).not.toHaveBeenCalled();
  });

  it('settles a silent guest and shares only what an owner reported', async () => {
    const waiting = {
      status: BookingStatus.NO_SHOW,
      noShowState: NoShowState.WAITING_GUEST,
      noShowAt: ago(24),
    };
    expect(await close({ ...waiting, noShowBy: 9 })).toMatchObject({
      noShowState: NoShowState.CLOSED,
    });
    expect(process.createOwnerPayout).toHaveBeenCalledTimes(1);
    expect(await close(waiting)).toMatchObject({
      noShowState: NoShowState.CLOSED,
    });
    expect(process.createOwnerPayout).toHaveBeenCalledTimes(1);
  });

  it('completes a forgotten check-out on the booked day', async () => {
    const booking = await close({
      status: BookingStatus.CHECKED_IN,
      endTime: ago(50),
    });
    expect(booking.status).toBe(BookingStatus.COMPLETED);
    expect(booking.checkedOutAt).toEqual(booking.endTime);
  });

  it.each([
    { status: BookingStatus.CONFIRMED, endTime: ago(23.9) },
    { status: BookingStatus.CHECKED_IN, endTime: ago(23.9) },
    { status: BookingStatus.COMPLETED, endTime: ago(50) },
    { status: BookingStatus.CANCELLED, endTime: ago(50) },
    {
      status: BookingStatus.NO_SHOW,
      noShowState: NoShowState.WAITING_GUEST,
      noShowAt: ago(23.9),
      endTime: ago(50),
    },
    {
      status: BookingStatus.NO_SHOW,
      noShowState: NoShowState.DISPUTED,
      noShowAt: ago(50),
      endTime: ago(70),
    },
  ])('leaves %j alone once it holds the lock', async (changes) => {
    await close(changes);
    expect(manager.save).not.toHaveBeenCalled();
  });

  it('goes on after a failing booking and past the first page', async () => {
    const ids = Array.from({ length: 200 }, (_, i) => ({ id: i + 1 }));
    page.getMany
      .mockResolvedValueOnce(ids)
      .mockResolvedValueOnce([{ id: 300 }]);
    bookings.lockBooking
      .mockRejectedValueOnce(new Error('x'))
      .mockResolvedValue(null);
    await service.closeDueBookings();
    expect(bookings.lockBooking).toHaveBeenCalledTimes(201);
    expect(bookings.lockBooking).toHaveBeenLastCalledWith(300);
  });
});
