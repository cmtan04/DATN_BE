import { HoldSlotCacheService } from '@/services/hold-slot-cache.service';
jest.mock('nanoid', () => ({
  customAlphabet: () => () => 'UC03TEST01',
}));
jest.mock('typeorm-transactional', () => ({
  Transactional: () => () => undefined,
}));

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { BookingType } from '@/assets/enum/payment.enum';
import { UserRole, UserStatus } from '@/assets/enum/user.enum';
import { RolesGuard } from '@/common/guards/role.guard';
import { JwtAuthGuard } from '@/common/jwt/jwt.guard';
import { JwtStrategy } from '@/common/jwt/jwt.strategy';
import { BookingController } from '@/controllers/booking.controller';
import { LocationController } from '@/controllers/location.controller';
import { TBTokenBlacklist } from '@/entities/token_blacklist.entity';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { BookingRepository } from '@/repositories/booking.repository';
import { LocationRepository } from '@/repositories/location.repository';
import { BookingService } from '@/services/booking.service';
import { LocationService } from '@/services/location.service';
import { NotificationWriter } from '@/services/notification-writer.service';

describe('UC-03 Location Discovery, Availability & Favourites E2E (HTTP)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let customerToken: string;

  let locationRepository: jest.Mocked<LocationRepository>;
  let bookingRepository: jest.Mocked<BookingRepository>;

  const activeLocationRecord = {
    id: 1,
    quantity: 4,
    price: 800000,
    hourlyPrice: 150000,
    nightlyPrice: 800000,
    minHours: 2,
    bufferMinutes: 30,
    isActive: true,
    isLocked: false,
  };

  beforeAll(async () => {
    locationRepository = {
      getLocations: jest.fn(),
      getLocationDetail: jest.fn(),
      getAllLocationTypes: jest.fn(),
      findRelatedLocations: jest.fn(),
      isLocationFavourited: jest.fn(),
      isPublicLocationAvailable: jest.fn(),
      toggleFavouriteLocation: jest.fn(),
    } as unknown as jest.Mocked<LocationRepository>;

    bookingRepository = {
      findLocationForAvailability: jest.fn(),
      getAvailableRooms: jest.fn(),
    } as unknown as jest.Mocked<BookingRepository>;

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_ACCESS_SECRET: 'uc03-e2e-secret' })],
        }),
        PassportModule.register({ defaultStrategy: 'jwt' }),
        JwtModule.register({ secret: 'uc03-e2e-secret' }),
      ],
      controllers: [LocationController, BookingController],
      providers: [
        LocationService,
        BookingService,
        HoldSlotCacheService,
        JwtStrategy,
        { provide: LocationRepository, useValue: locationRepository },
        { provide: BookingRepository, useValue: bookingRepository },
        { provide: DataSource, useValue: {} },
        {
          provide: NotificationWriter,
          useValue: { stage: jest.fn(), record: jest.fn(), publish: jest.fn() },
        },
        {
          provide: getRepositoryToken(TBUserDefault),
          useValue: {
            findOne: jest.fn().mockResolvedValue({
              id: 42,
              email: 'cust@example.com',
              userRole: UserRole.USER,
              status: UserStatus.ACTIVE,
              isEmailVerified: true,
            }),
          },
        },
        {
          provide: getRepositoryToken(TBTokenBlacklist),
          useValue: {
            exists: jest.fn().mockResolvedValue(false),
            findOne: jest.fn().mockResolvedValue(null),
          },
        },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
      }),
    );
    await app.init();

    jwtService = moduleRef.get(JwtService);
    customerToken = jwtService.sign({
      sub: 42,
      email: 'cust@example.com',
      role: UserRole.USER,
      aud: 'client',
      jti: 'uc03-jti-1',
    });
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('UC-03.1: GET /locations transforms/deduplicates serviceIds and validates bad filters', async () => {
    locationRepository.getLocations.mockResolvedValue({
      data: [],
      meta: { page: 1, limit: 10, total: 0, totalPages: 0 },
    });

    const okRes = await request(app.getHttpServer())
      .get('/locations?page=1&limit=10&keyword=Đà%20Lạt&serviceIds=1,2,1')
      .expect(200);

    expect(okRes.body).toEqual({
      data: [],
      meta: { page: 1, limit: 10, total: 0, totalPages: 0 },
    });
    expect(locationRepository.getLocations).toHaveBeenCalledWith(
      expect.objectContaining({
        keyword: 'Đà Lạt',
        serviceIds: [1, 2],
      }),
      undefined,
    );

    await request(app.getHttpServer())
      .get('/locations?page=1&limit=10&serviceIds=abc')
      .expect(400);

    await request(app.getHttpServer())
      .get('/locations?page=1&limit=10&minPrice=500&maxPrice=100')
      .expect(400);

    await request(app.getHttpServer())
      .get('/locations?page=1&limit=10&lat=21.02')
      .expect(400);
  });

  it('UC-03.5: GET /locations?isFavourite=true rejects guests (401) and allows authenticated customer', async () => {
    await request(app.getHttpServer())
      .get('/locations?page=1&limit=10&isFavourite=true')
      .expect(401);

    locationRepository.getLocations.mockResolvedValue({
      data: [
        {
          id: 9,
          name: 'Saved Locked Stay',
          description: null,
          price: 500000,
          priceUnit: 'VND',
          area: 30,
          maxGuestCount: 2,
          averageRating: 4.7,
          isFavourite: true,
          isActive: true,
          isLocked: true,
          address: null,
          type: null,
          thumbnailMedia: null,
        },
      ],
      meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });

    const authRes = await request(app.getHttpServer())
      .get('/locations?page=1&limit=10&isFavourite=true')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);

    expect(authRes.body.data[0].isLocked).toBe(true);
    expect(locationRepository.getLocations).toHaveBeenCalledWith(
      expect.objectContaining({ isFavourite: true }),
      42,
    );
  });

  it('UC-03.2: GET /locations/:id and /related return full details or 404 when unavailable', async () => {
    locationRepository.getLocationDetail.mockResolvedValueOnce(null);
    await request(app.getHttpServer()).get('/locations/999').expect(404);

    locationRepository.findRelatedLocations.mockResolvedValueOnce(null);
    await request(app.getHttpServer())
      .get('/locations/999/related')
      .expect(404);

    locationRepository.getLocationDetail.mockResolvedValueOnce({
      id: 1,
      name: 'Homestay Ho Tay',
      description: 'Cozy',
      price: 800000,
      hourlyPrice: 150000,
      nightlyPrice: 800000,
      minHours: 2,
      bufferMinutes: 30,
      quantity: 4,
      priceUnit: 'VND',
      area: 45,
      maxGuestCount: 4,
      averageRating: 4.9,
      isFavourite: false,
      isActive: true,
      isLocked: false,
      createdAt: new Date('2026-12-01T00:00:00.000Z'),
      owner: {
        id: 12,
        fullName: 'Owner A',
        phoneNumber: '0901234567',
        avatarUrl: null,
      },
      address: null,
      type: null,
      media: [],
      services: [],
    });

    const detailRes = await request(app.getHttpServer())
      .get('/locations/1')
      .expect(200);
    expect(detailRes.body).toEqual(
      expect.objectContaining({
        id: 1,
        quantity: 4,
        hourlyPrice: 150000,
        nightlyPrice: 800000,
        minHours: 2,
        bufferMinutes: 30,
        owner: expect.objectContaining({ id: 12, fullName: 'Owner A' }),
      }),
    );
  });

  it('UC-03.3: GET /booking/available-rooms enforces 404/400 and returns cost & 15% deposit estimate', async () => {
    bookingRepository.findLocationForAvailability.mockResolvedValue(
      activeLocationRecord,
    );
    bookingRepository.getAvailableRooms.mockResolvedValue(2);

    const startTime = new Date(Date.now() + 24 * 3_600_000).toISOString();
    const endTime = new Date(Date.now() + 27 * 3_600_000).toISOString();

    const okRes = await request(app.getHttpServer())
      .get(
        `/booking/available-rooms?locationId=1&bookingType=${BookingType.HOURLY}&startTime=${encodeURIComponent(startTime)}&endTime=${encodeURIComponent(endTime)}&roomCount=2`,
      )
      .expect(200);

    expect(okRes.body).toEqual({
      availableRooms: 2,
      bookingType: BookingType.HOURLY,
      unitPrice: 150000,
      durationUnits: 3,
      roomCount: 2,
      estimatedTotal: 900000,
      depositAmount: 135000,
    });

    // Past range -> 400
    await request(app.getHttpServer())
      .get(
        `/booking/available-rooms?locationId=1&bookingType=${BookingType.NIGHTLY}&startDate=2020-01-01&endDate=2020-01-02`,
      )
      .expect(400);

    // Locked location -> 404
    bookingRepository.findLocationForAvailability.mockResolvedValueOnce({
      ...activeLocationRecord,
      isLocked: true,
    });
    await request(app.getHttpServer())
      .get(
        `/booking/available-rooms?locationId=1&bookingType=${BookingType.HOURLY}&startTime=${encodeURIComponent(startTime)}&endTime=${encodeURIComponent(endTime)}`,
      )
      .expect(404);
  });

  it('UC-03.4: POST /locations/:id/toggle-favourite enforces auth, allows removing saved unavailable, rejects adding unavailable', async () => {
    await request(app.getHttpServer())
      .post('/locations/1/toggle-favourite')
      .expect(401);

    locationRepository.isLocationFavourited.mockResolvedValueOnce(false);
    locationRepository.isPublicLocationAvailable.mockResolvedValueOnce(false);
    await request(app.getHttpServer())
      .post('/locations/99/toggle-favourite')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(404);

    locationRepository.isLocationFavourited.mockResolvedValueOnce(true);
    locationRepository.toggleFavouriteLocation.mockResolvedValueOnce({
      isFavourite: false,
    });
    const removeRes = await request(app.getHttpServer())
      .post('/locations/9/toggle-favourite')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(201);
    expect(removeRes.body).toEqual({ isFavourite: false });
  });
});
