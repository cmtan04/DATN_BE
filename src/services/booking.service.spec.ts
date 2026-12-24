jest.mock('@/utils/nanoID.util', () => ({ generateCode: () => 'CODE123456' }));

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { HoldSlotCacheService } from './hold-slot-cache.service';
import { BookingService } from './booking.service';
import { BookingRepository } from '@/repositories/booking.repository';
import { DataSource } from 'typeorm';
import { NotificationWriter } from '@/services/notification-writer.service';
import { BookingType } from '@/assets/enum/payment.enum';

describe('BookingService - getAvailableRooms (UC-03.3)', () => {
  let service: BookingService;
  let bookingRepository: jest.Mocked<BookingRepository>;

  const activeLocation = {
    id: 1,
    quantity: 5,
    price: 800000,
    hourlyPrice: 150000,
    nightlyPrice: 800000,
    minHours: 2,
    bufferMinutes: 30,
    isActive: true,
    isLocked: false,
  };

  beforeEach(() => {
    bookingRepository = {
      findLocationForAvailability: jest.fn(),
      getAvailableRooms: jest.fn(),
      getAvailableRoomsForWindows: jest.fn(),
    } as unknown as jest.Mocked<BookingRepository>;

    service = new BookingService(
      bookingRepository,
      {} as DataSource,
      {} as NotificationWriter,
      new HoldSlotCacheService(),
    );
  });

  describe('getAvailableRoomsPreview', () => {
    beforeEach(() => {
      jest.useFakeTimers({ now: new Date('2030-01-10T03:30:00.000Z') });
      bookingRepository.findLocationForAvailability.mockResolvedValue(
        activeLocation,
      );
      bookingRepository.getAvailableRoomsForWindows.mockImplementation(
        (_id, windows) => Promise.resolve(windows.map(() => 4)),
      );
    });
    afterEach(() => jest.useRealTimers());

    const windows = () =>
      bookingRepository.getAvailableRoomsForWindows.mock.calls[0][1];

    it('previews one night per day and none for a past night', async () => {
      await expect(
        service.getAvailableRoomsPreview({
          locationId: 1,
          bookingType: BookingType.NIGHTLY,
          from: new Date('2030-01-09'),
          count: 3,
        }),
      ).resolves.toEqual({ availableRooms: [0, 4, 4] });
      expect(windows().map(({ startTime }) => startTime.toISOString())).toEqual(
        [
          '2030-01-09T07:00:00.000Z',
          '2030-01-10T07:00:00.000Z',
          '2030-01-11T07:00:00.000Z',
        ],
      );
    });

    it('previews windows of the asked length, one per hour, none once begun', async () => {
      await expect(
        service.getAvailableRoomsPreview({
          locationId: 1,
          bookingType: BookingType.HOURLY,
          from: new Date('2030-01-10T03:00:00.000Z'),
          count: 2,
          hours: 2,
        }),
      ).resolves.toEqual({ availableRooms: [0, 4] });
      expect(windows()[1]).toMatchObject({
        startTime: new Date('2030-01-10T04:00:00.000Z'),
        endTime: new Date('2030-01-10T06:00:00.000Z'),
      });
    });

    it('refuses windows below minHours and places that are not open', async () => {
      const payload = {
        locationId: 1,
        bookingType: BookingType.HOURLY,
        from: new Date('2030-01-11T03:00:00.000Z'),
        count: 1,
        hours: 1,
      };
      await expect(service.getAvailableRoomsPreview(payload)).rejects.toThrow(
        BadRequestException,
      );
      bookingRepository.findLocationForAvailability.mockResolvedValue({
        ...activeLocation,
        isLocked: true,
      });
      await expect(service.getAvailableRoomsPreview(payload)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  it('computes HOURLY availability, ceil durationUnits, estimatedTotal for roomCount, and 15% depositAmount', async () => {
    bookingRepository.findLocationForAvailability.mockResolvedValue(
      activeLocation,
    );
    bookingRepository.getAvailableRooms.mockResolvedValue(3);

    const startTime = new Date(Date.now() + 24 * 3_600_000);
    const endTime = new Date(startTime.getTime() + 2.5 * 3_600_000); // 2.5h -> ceil 3

    const res = await service.getAvailableRooms({
      locationId: 1,
      bookingType: BookingType.HOURLY,
      startTime,
      endTime,
      roomCount: 2,
    });

    expect(res).toEqual({
      availableRooms: 3,
      bookingType: BookingType.HOURLY,
      unitPrice: 150000,
      durationUnits: 3,
      roomCount: 2,
      estimatedTotal: 900000,
      depositAmount: 135000,
    });
  });

  it('computes NIGHTLY availability defaulting roomCount to 1 and supports sold-out 0 rooms', async () => {
    bookingRepository.findLocationForAvailability.mockResolvedValue(
      activeLocation,
    );
    bookingRepository.getAvailableRooms.mockResolvedValue(0);

    const startDate = new Date(Date.now() + 5 * 86_400_000);
    const endDate = new Date(Date.now() + 7 * 86_400_000); // 2 nights

    const res = await service.getAvailableRooms({
      locationId: 1,
      bookingType: BookingType.NIGHTLY,
      startDate,
      endDate,
    });

    expect(res).toEqual({
      availableRooms: 0,
      bookingType: BookingType.NIGHTLY,
      unitPrice: 800000,
      durationUnits: 2,
      roomCount: 1,
      estimatedTotal: 1600000,
      depositAmount: 240000,
    });
  });

  it('sells nights only at a nightly price, never at the price of one hour', async () => {
    bookingRepository.getAvailableRooms.mockResolvedValue(5);
    const quote = (prices: object) => {
      bookingRepository.findLocationForAvailability.mockResolvedValue({
        ...activeLocation,
        ...prices,
      });
      return service.getAvailableRooms({
        locationId: 1,
        startDate: new Date('2099-01-10'),
        endDate: new Date('2099-01-11'),
      });
    };
    await expect(
      quote({ price: 150000, hourlyPrice: 150000, nightlyPrice: null }),
    ).rejects.toThrow('không hỗ trợ hình thức thuê theo đêm');
    // Rows from before the two price columns keep working.
    await expect(
      quote({ hourlyPrice: null, nightlyPrice: null }),
    ).resolves.toMatchObject({ unitPrice: 800000 });
  });

  it('rejects missing, inactive, or locked location with NotFoundException', async () => {
    const startDate = new Date(Date.now() + 5 * 86_400_000);
    const endDate = new Date(Date.now() + 6 * 86_400_000);

    bookingRepository.findLocationForAvailability.mockResolvedValue(null);
    await expect(
      service.getAvailableRooms({
        locationId: 99,
        bookingType: BookingType.NIGHTLY,
        startDate,
        endDate,
      }),
    ).rejects.toThrow(NotFoundException);

    bookingRepository.findLocationForAvailability.mockResolvedValue({
      ...activeLocation,
      isActive: false,
    });
    await expect(
      service.getAvailableRooms({
        locationId: 1,
        bookingType: BookingType.NIGHTLY,
        startDate,
        endDate,
      }),
    ).rejects.toThrow(NotFoundException);

    bookingRepository.findLocationForAvailability.mockResolvedValue({
      ...activeLocation,
      isLocked: true,
    });
    await expect(
      service.getAvailableRooms({
        locationId: 1,
        bookingType: BookingType.NIGHTLY,
        startDate,
        endDate,
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('rejects past time/date, sub-minHours hourly duration, and unsupported pricing mode with BadRequestException', async () => {
    bookingRepository.findLocationForAvailability.mockResolvedValue({
      ...activeLocation,
      hourlyPrice: null,
    });

    // Past HOURLY
    await expect(
      service.getAvailableRooms({
        locationId: 1,
        bookingType: BookingType.HOURLY,
        startTime: new Date(Date.now() - 3_600_000),
        endTime: new Date(Date.now() + 3_600_000),
      }),
    ).rejects.toThrow(BadRequestException);

    // Past NIGHTLY
    await expect(
      service.getAvailableRooms({
        locationId: 1,
        bookingType: BookingType.NIGHTLY,
        startDate: new Date('2020-01-01'),
        endDate: new Date('2020-01-02'),
      }),
    ).rejects.toThrow(BadRequestException);

    // Unsupported hourlyPrice
    const futureStart = new Date(Date.now() + 24 * 3_600_000);
    await expect(
      service.getAvailableRooms({
        locationId: 1,
        bookingType: BookingType.HOURLY,
        startTime: futureStart,
        endTime: new Date(futureStart.getTime() + 2 * 3_600_000),
      }),
    ).rejects.toThrow(BadRequestException);

    // Below minHours (1h < minHours 2)
    bookingRepository.findLocationForAvailability.mockResolvedValue(
      activeLocation,
    );
    await expect(
      service.getAvailableRooms({
        locationId: 1,
        bookingType: BookingType.HOURLY,
        startTime: futureStart,
        endTime: new Date(futureStart.getTime() + 1 * 3_600_000),
      }),
    ).rejects.toThrow(BadRequestException);
  });
});

describe('UC-04 booking creation', () => {
  const now = new Date('2030-01-01T00:00:00Z');
  const request = {
    locationId: 1,
    roomNumber: 1,
    bookingType: BookingType.HOURLY,
    startTime: new Date('2030-01-02T04:00:00Z'),
    endTime: new Date('2030-01-02T06:30:00Z'),
    totalAmount: 1,
    currency: 'vnd',
    note: 'Quiet room',
  };
  const location = {
    id: 1,
    quantity: 1,
    ownerId: 2,
    isActive: true,
    isLocked: false,
    hourlyPrice: 100000,
    nightlyPrice: 300000,
    minHours: 2,
  };
  const manager = {
    findOne: jest.fn(),
    exists: jest.fn(),
    save: jest.fn(),
    count: jest.fn(),
  };
  const isFull = jest.fn();
  const transaction = jest.fn();
  const repository = {
    seedLocationAvailabilities: jest.fn(),
    lockLocationAvailabilities: jest.fn(),
    getAvailableRooms: jest.fn(),
    updateAvailabilities: jest.fn(),
  };
  const notifications = {
    bookingNotifications: jest.fn(),
    record: jest.fn(),
    publish: jest.fn(),
  };
  let service: BookingService;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers({ now });
    manager.findOne.mockResolvedValue(location);
    manager.exists.mockResolvedValue(false);
    manager.count.mockResolvedValue(0);
    manager.save.mockImplementation((_entity, record: object) =>
      Promise.resolve({ id: 42, ...record }),
    );
    repository.getAvailableRooms.mockResolvedValue(1);
    notifications.record.mockResolvedValue(['notification']);
    isFull.mockResolvedValue(false);
    transaction.mockImplementation(
      async (
        _level: string,
        work: (value: typeof manager) => Promise<unknown>,
      ) => {
        const result = await work(manager);
        expect(notifications.publish).not.toHaveBeenCalled();
        return result;
      },
    );
    service = new BookingService(
      repository as unknown as BookingRepository,
      { manager: { transaction, exists: isFull } } as unknown as DataSource,
      notifications as unknown as NotificationWriter,
      new HoldSlotCacheService(),
    );
  });
  afterEach(() => jest.useRealTimers());

  it('prices hourly from the server, persists note and a ten-minute hold, and publishes after commit', async () => {
    await expect(service.createBooking(1, request)).resolves.toMatchObject({
      id: 42,
      note: 'Quiet room',
      totalAmount: 300000,
      depositAmount: 45000,
      holdExpiresAt: new Date(now.getTime() + 600000),
    });
    expect(notifications.publish).toHaveBeenCalledWith(['notification']);
    await expect(service.createBooking(1, request)).rejects.toThrow(
      BadRequestException,
    );
    expect(repository.lockLocationAvailabilities).toHaveBeenCalledTimes(1);
  });

  it('refuses a room that is held without waiting for the lock', async () => {
    await service.createBooking(1, request);
    expect(isFull).not.toHaveBeenCalled(); // nothing held: no extra query

    isFull.mockResolvedValue(true);
    await expect(service.createBooking(3, request)).rejects.toMatchObject({
      response: { code: 'BOOKING_SOLD_OUT' },
    });
    expect(transaction).toHaveBeenCalledTimes(1);

    notifications.publish.mockClear();
    // Other hours are free, so they go through the lock as before.
    await service.createBooking(3, {
      ...request,
      startTime: new Date('2030-01-03T04:00:00Z'),
      endTime: new Date('2030-01-03T06:30:00Z'),
    });
    expect(transaction).toHaveBeenCalledTimes(2);

    notifications.publish.mockClear();
    // The hold is over after ten minutes.
    jest.setSystemTime(new Date(now.getTime() + 600_000));
    await service.createBooking(3, request);
    expect(transaction).toHaveBeenCalledTimes(3);
  });

  it('releases the cache reservation if the DB rejects the booking', async () => {
    repository.getAvailableRooms.mockResolvedValueOnce(0);
    await expect(service.createBooking(1, request)).rejects.toThrow(
      BadRequestException,
    );
    await expect(service.createBooking(1, request)).resolves.toMatchObject({
      id: 42,
    });
  });

  it('stops a customer from holding more than three unpaid bookings', async () => {
    manager.count.mockResolvedValueOnce(3);
    await expect(service.createBooking(1, request)).rejects.toThrow(
      ConflictException,
    );
    expect(manager.save).not.toHaveBeenCalled();
    manager.count.mockResolvedValueOnce(2);
    await expect(service.createBooking(1, request)).resolves.toMatchObject({
      id: 42,
    });
  });

  it('takes a night until the Vietnam day is over, whatever the server zone', async () => {
    const tonight = (startDate: string, endDate: string) =>
      service.createBooking(1, {
        locationId: 1,
        roomNumber: 1,
        bookingType: BookingType.NIGHTLY,
        startDate,
        endDate,
      } as never);
    // 23:30 on 1 January in Vietnam.
    jest.setSystemTime(new Date('2030-01-01T16:30:00Z'));
    await expect(tonight('2030-01-01', '2030-01-02')).resolves.toMatchObject({
      id: 42,
    });
    // 00:30 on 2 January in Vietnam, still 1 January in UTC.
    jest.setSystemTime(new Date('2030-01-01T17:30:00Z'));
    await expect(tonight('2030-01-01', '2030-01-02')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rejects self-booking, inactive or locked locations, blocked owners, past starts and short stays', async () => {
    await expect(service.createBooking(2, request)).rejects.toThrow(
      ForbiddenException,
    );
    manager.findOne
      .mockResolvedValueOnce({ ...location, isActive: false })
      .mockResolvedValueOnce({ ...location, isLocked: true });
    await expect(service.createBooking(1, request)).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.createBooking(1, request)).rejects.toThrow(
      NotFoundException,
    );
    manager.exists.mockResolvedValueOnce(true);
    await expect(service.createBooking(1, request)).rejects.toThrow(
      NotFoundException,
    );
    await expect(
      service.createBooking(1, { ...request, startTime: new Date(0) }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.createBooking(1, {
        ...request,
        endTime: new Date('2030-01-02T05:00:00Z'),
      }),
    ).rejects.toThrow(BadRequestException);
    expect(manager.save).not.toHaveBeenCalled();
  });
});

it('maps nullable joined fields, preserving payment status zero', async () => {
  const holdExpiresAt = new Date();
  const raw = {
    holdExpiresAt,
    paymentStatus: 0,
    depositAmount: '15000',
    paidAt: null,
    refundStatus: 'PENDING',
    refundAmount: '7500',
  };
  const repo = {
    getUserBookings: jest.fn().mockResolvedValue({
      data: [raw],
      totalCount: 1,
      summary: { pendingCount: 1 },
    }),
  };
  const service = new BookingService(
    repo as unknown as BookingRepository,
    {} as DataSource,
    {} as NotificationWriter,
    new HoldSlotCacheService(),
  );
  const result = await service.getUserBookings(1, {});
  expect(result.data[0]).toMatchObject({
    holdExpiresAt,
    paymentStatus: 0,
    depositAmount: 15000,
    paidAt: null,
    refundStatus: 'PENDING',
    refundAmount: 7500,
  });
  expect(result.summary.pendingCount).toBe(1);

  const statusShown = async (refundStatus: string) => {
    repo.getUserBookings.mockResolvedValue({
      data: [{ ...raw, refundStatus, refundAdminNote: 'Sai số' }],
      totalCount: 1,
      summary: {},
    });
    return (await service.getUserBookings(1, {})).data[0];
  };
  // How the money is sent is not the guest's problem.
  for (const status of ['PROCESSING', 'FAILED', 'MANUAL'])
    expect(await statusShown(status)).toMatchObject({
      refundStatus: 'PROCESSING',
      refundBankUpdateReason: null,
      refundRejectReason: null,
    });
  expect(await statusShown('NEEDS_BANK_INFO')).toMatchObject({
    refundStatus: 'NEEDS_BANK_INFO',
    refundBankUpdateReason: 'Sai số',
  });
});

it('checks the refund account and only trusts exact bank names', () => {
  const service = new BookingService(
    {} as BookingRepository,
    {} as DataSource,
    {} as NotificationWriter,
    new HoldSlotCacheService(),
  );
  const account = {
    accountNumber: '0123 456 789',
    accountHolder: ' NGUYEN A ',
  };
  const stored = { accountNumber: '0123456789', accountHolder: 'NGUYEN A' };
  expect(
    service.validateBankDetails({
      ...account,
      bankBin: '970436',
      bankName: 'x',
    }),
  ).toEqual({ ...stored, bankBin: '970436', bankName: 'Vietcombank' });
  expect(
    service.validateBankDetails({ ...account, bankName: 'mb bank' }),
  ).toEqual({ ...stored, bankBin: '970422', bankName: 'mb bank' });
  expect(service.validateBankDetails({ ...account, bankName: 'MB' })).toEqual({
    ...stored,
    bankBin: null,
    bankName: 'MB',
  });
  for (const bad of [
    account,
    { ...account, bankName: 'ACB', accountNumber: '123' },
    { ...account, bankName: 'ACB', accountNumber: '0123-456-789' },
    { ...account, bankName: 'ACB', accountHolder: '  ' },
  ])
    expect(() => service.validateBankDetails(bad)).toThrow(BadRequestException);
});
