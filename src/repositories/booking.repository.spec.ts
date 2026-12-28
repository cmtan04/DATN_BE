import { BookingRepository } from './booking.repository';
import { BookingStatus } from '@/assets/enum/payment.enum';
import { addMinutes, resolveBookingWindow } from '@/utils/date.util';

it.each([BookingStatus.CREATED, BookingStatus.PENDING_PAYMENT])(
  'binds booking status %s and counts every status independently',
  async (status) => {
    const rows = [
      { status: 0, count: '2' },
      { status: 1, count: '3' },
      { status: 2, count: '1' },
      { status: 5, count: '4' },
    ];
    const query = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      leftJoin: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      offset: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      getCount: jest.fn().mockResolvedValue(2),
      getRawMany: jest
        .fn()
        .mockResolvedValueOnce([
          { holdExpiresAt: null, paymentStatus: 0, depositAmount: 15 },
        ])
        .mockResolvedValueOnce(rows),
    };
    const repository = new BookingRepository(
      { createQueryBuilder: () => query } as never,
      {} as never,
      {} as never,
    );
    const result = await repository.getUserBookings(1, { status });
    expect(query.andWhere).toHaveBeenCalledWith('booking.status = :status', {
      status,
    });
    expect(result.summary).toEqual({
      allCount: 10,
      pendingCount: 5,
      createdCount: 2,
      awaitingPaymentCount: 3,
      confirmedCount: 1,
      checkedInCount: 4,
      completedCount: 0,
      cancelledCount: 0,
      noShowCount: 0,
    });
    expect(result.data[0]).toMatchObject({
      holdExpiresAt: null,
      paymentStatus: 0,
      depositAmount: 15,
    });
    expect(query.leftJoin).toHaveBeenCalledWith(
      expect.any(Function),
      'payment',
      expect.stringContaining('MAX'),
    );
    expect(query.leftJoin).toHaveBeenCalledWith(
      expect.any(Function),
      'refund',
      expect.stringContaining('MAX'),
    );
  },
);

it('reads the bookings once and counts rooms for every window', async () => {
  const builder = (rows: unknown[]) => {
    const query = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue(rows),
    };
    return query;
  };
  const night = (day: number) =>
    resolveBookingWindow({
      startDate: new Date(2030, 0, day),
      endDate: new Date(2030, 0, day + 1),
    });
  const reads: ReturnType<typeof builder>[] = [];
  // Two rooms on the second night, and one night closed by hand.
  const booking = { ...night(11), roomNumber: 2 };
  const bookings = {
    createQueryBuilder: jest.fn(() => {
      const query = builder([booking]);
      reads.push(query);
      return query;
    }),
  };
  const availabilities = {
    createQueryBuilder: jest.fn(() =>
      builder([{ date: '2030-01-13', bookedCount: 3 }]),
    ),
  };
  const repository = new BookingRepository(
    bookings as never,
    availabilities as never,
    {} as never,
  );
  await expect(
    repository.getAvailableRoomsForWindows(
      1,
      [night(10), night(11), night(12), night(13)],
      { quantity: 3, bufferMinutes: 30 },
    ),
  ).resolves.toEqual([3, 1, 0, 0]);
  // The read spans the first window to the last one, cleaning time included.
  const bounds = Object.assign(
    {},
    ...reads[0].andWhere.mock.calls.map(([, values]: unknown[]) => values),
  ) as { reqStartMinusBuffer: Date; reqEndWithBuffer: Date };
  expect(bounds.reqStartMinusBuffer).toEqual(
    addMinutes(night(10).startTime, -30),
  );
  expect(bounds.reqEndWithBuffer).toEqual(addMinutes(night(13).endTime, 30));
  expect(bookings.createQueryBuilder).toHaveBeenCalledTimes(2);
  expect(availabilities.createQueryBuilder).toHaveBeenCalledTimes(1);
});
