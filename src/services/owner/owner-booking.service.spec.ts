import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Repository } from 'typeorm';
import { RefundStatus } from '@/assets/enum/payment.enum';
import { TBBooking } from '@/entities/booking.entity';
import { TBLocation } from '@/entities/location/location.entity';
import { TBPayment } from '@/entities/payment.entity';
import { TBRefundRequest } from '@/entities/refund_request.entity';
import { OwnerBookingService } from './owner-booking.service';

describe('OwnerBookingService', () => {
  let service: OwnerBookingService;
  let bookingRepo: jest.Mocked<Repository<TBBooking>>;
  let locationRepo: jest.Mocked<Repository<TBLocation>>;
  let paymentRepo: jest.Mocked<Repository<TBPayment>>;
  let refundRepo: jest.Mocked<Repository<TBRefundRequest>>;

  beforeEach(() => {
    bookingRepo = {
      findOne: jest.fn(),
    } as unknown as jest.Mocked<Repository<TBBooking>>;
    locationRepo = {
      findOne: jest.fn(),
      createQueryBuilder: jest.fn(),
    } as unknown as jest.Mocked<Repository<TBLocation>>;
    paymentRepo = {
      findOne: jest.fn().mockResolvedValue(null),
    } as unknown as jest.Mocked<Repository<TBPayment>>;
    refundRepo = {
      findOne: jest.fn().mockResolvedValue(null),
    } as unknown as jest.Mocked<Repository<TBRefundRequest>>;

    service = new OwnerBookingService(
      bookingRepo,
      locationRepo,
      paymentRepo,
      refundRepo,
    );
  });

  it('completes the month of the one date it is given', async () => {
    const none = {
      select: () => none,
      where: () => none,
      andWhere: () => none,
    } as {
      select: () => unknown;
      where: () => unknown;
      andWhere: () => unknown;
      getMany: () => Promise<[]>;
    };
    none.getMany = () => Promise.resolve([]);
    locationRepo.createQueryBuilder.mockReturnValue(none as never);
    // 1 March, 01:00 in Vietnam.
    jest.useFakeTimers({ now: new Date('2026-02-28T18:00:00Z') });
    try {
      expect(await service.getOwnerCalendar(1, {})).toMatchObject({
        fromDate: '2026-03-01',
        toDate: '2026-03-31',
      });
      expect(
        await service.getOwnerCalendar(1, { fromDate: '2026-06-10' }),
      ).toMatchObject({ fromDate: '2026-06-10', toDate: '2026-06-30' });
      expect(
        await service.getOwnerCalendar(1, { toDate: '2026-01-20' }),
      ).toMatchObject({ fromDate: '2026-01-01', toDate: '2026-01-20' });
      await expect(
        service.getOwnerCalendar(1, { fromDate: '2026-02-30' }),
      ).rejects.toThrow(BadRequestException);
    } finally {
      jest.useRealTimers();
    }
  });

  it('throws NotFoundException when bookingCode does not exist', async () => {
    bookingRepo.findOne.mockResolvedValue(null);
    await expect(
      service.getOwnerBookingDetail(1, 'BK-MISSING'),
    ).rejects.toThrow(NotFoundException);
  });

  it('throws ForbiddenException when booking belongs to another owner', async () => {
    bookingRepo.findOne.mockResolvedValue({
      id: 10,
      bookingCode: 'BK-OTHER',
      locationId: 5,
    } as TBBooking);
    locationRepo.findOne.mockResolvedValue({
      id: 5,
      ownerId: 99,
      name: 'Other Villa',
    } as TBLocation);
    await expect(service.getOwnerBookingDetail(1, 'BK-OTHER')).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('does not show the owner how a refund is being sent', async () => {
    const none = { findOne: jest.fn().mockResolvedValue(null) };
    Object.assign(bookingRepo, { manager: { getRepository: () => none } });
    bookingRepo.findOne.mockResolvedValue({
      id: 10,
      locationId: 5,
    } as TBBooking);
    locationRepo.findOne.mockResolvedValue({
      id: 5,
      ownerId: 1,
    } as TBLocation);
    refundRepo.findOne.mockResolvedValue({
      id: 3,
      status: RefundStatus.FAILED,
      refundAmount: 100,
    } as TBRefundRequest);
    const { refund } = await service.getOwnerBookingDetail(1, 'BK-1');
    expect(refund).toEqual({ id: 3, status: 'PROCESSING', amount: 100 });
  });

  it('returns empty bookings when owner has no locations in calendar query', async () => {
    const qb = {
      select: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([]),
    };
    locationRepo.createQueryBuilder.mockReturnValue(qb as never);

    const res = await service.getOwnerCalendar(1, {
      fromDate: '2030-05-01',
      toDate: '2030-05-31',
    });
    expect(res).toEqual({
      fromDate: '2030-05-01',
      toDate: '2030-05-31',
      locations: [],
      bookings: [],
    });
  });
});
