jest.mock('@/utils/nanoID.util', () => ({ generateCode: () => 'CODE123456' }));

import { BadRequestException, NotFoundException } from '@nestjs/common';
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
    } as unknown as jest.Mocked<BookingRepository>;

    service = new BookingService(
      bookingRepository,
      {} as DataSource,
      {} as NotificationWriter,
    );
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
