import { BookingRepository } from './booking.repository';
import { BookingStatus } from '@/assets/enum/payment.enum';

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
