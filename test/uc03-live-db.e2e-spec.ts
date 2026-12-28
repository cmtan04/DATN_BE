jest.mock('nanoid', () => ({
  customAlphabet: () => () => 'UC03LIVE01',
}));

import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import * as dotenv from 'dotenv';
import { createConnection } from 'mysql2/promise';
import { DataSource } from 'typeorm';
import {
  addTransactionalDataSource,
  initializeTransactionalContext,
} from 'typeorm-transactional';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import request from 'supertest';
import { BookingStatus, BookingType } from '@/assets/enum/payment.enum';
import { UserRole, UserStatus } from '@/assets/enum/user.enum';
import { RolesGuard } from '@/common/guards/role.guard';
import { JwtAuthGuard } from '@/common/jwt/jwt.guard';
import { JwtStrategy } from '@/common/jwt/jwt.strategy';
import { BookingModule } from '@/modules/booking.module';
import { LocationModule } from '@/modules/location.module';
import { TBBooking } from '@/entities/booking.entity';
import { TBLocationAddress } from '@/entities/location/location-address.entity';
import { TBLocationFavourite } from '@/entities/location/location_favourite.entity';
import { TBLocationMedia } from '@/entities/location/location_media.entity';
import { TBLocationReview } from '@/entities/location/location_review.entity';
import { TBLocationService } from '@/entities/location/location_service.entity';
import { TBLocationType } from '@/entities/location/location_type.entity';
import { TBLocation } from '@/entities/location/location.entity';
import { TBLocationAvailability } from '@/entities/location_availability.entity';
import { TBNotification } from '@/entities/notifications.entity';
import { TBOTP } from '@/entities/otp.entity';
import { TBPayment } from '@/entities/payment.entity';
import { TBPayosWebhookEvent } from '@/entities/payos-webhook-event.entity';
import { TBRefundRequest } from '@/entities/refund_request.entity';
import { TBService } from '@/entities/service.entity';
import { TBTokenBlacklist } from '@/entities/token_blacklist.entity';
import { TBOwnerApplication } from '@/entities/user/owner_application.entity';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBUserProfile } from '@/entities/user/user_profile.entity';
import { TBUserDeviceToken } from '@/entities/user_device_token.entity';

dotenv.config({ path: path.resolve(__dirname, '../.env'), quiet: true });

const describeLive = process.env.LIVE_E2E === '1' ? describe : describe.skip;

const ENTITIES = [
  TBLocation,
  TBLocationReview,
  TBLocationAvailability,
  TBLocationAddress,
  TBLocationMedia,
  TBLocationService,
  TBLocationType,
  TBBooking,
  TBNotification,
  TBUserDeviceToken,
  TBPayment,
  TBPayosWebhookEvent,
  TBService,
  TBUserDefault,
  TBUserProfile,
  TBOwnerApplication,
  TBOTP,
  TBLocationFavourite,
  TBRefundRequest,
  TBTokenBlacklist,
];

describeLive('UC-03 Live MySQL + Migrations + HTTP E2E', () => {
  jest.setTimeout(60000);

  const tempDb = `uc03_e2e_${randomUUID().replaceAll('-', '')}`;
  const dbHost = process.env.DB_HOST || '127.0.0.1';
  const dbPort = Number(process.env.DB_PORT || 3306);
  const dbUser = process.env.DB_USERNAME || 'root';
  const dbPassword = process.env.DB_PASSWORD || '';

  let adminConn: Awaited<ReturnType<typeof createConnection>> | undefined;
  let migrationDs: DataSource | undefined;
  let app: INestApplication | undefined;
  let dbCreated = false;
  let customerToken = '';

  let activeLocationId = 0;
  let relatedLocationId = 0;
  let inactiveLocationId = 0;
  let lockedLocationId = 0;
  let wifiServiceId = 0;
  let poolServiceId = 0;

  beforeAll(async () => {
    adminConn = await createConnection({
      host: dbHost,
      port: dbPort,
      user: dbUser,
      password: dbPassword,
      charset: 'utf8mb4',
    });
    await adminConn.query(
      `CREATE DATABASE \`${tempDb}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
    );
    dbCreated = true;

    migrationDs = new DataSource({
      type: 'mysql',
      host: dbHost,
      port: dbPort,
      username: dbUser,
      password: dbPassword,
      database: tempDb,
      charset: 'utf8mb4',
      timezone: 'Z',
      entities: ENTITIES,
      migrations: [path.resolve(__dirname, '../src/migrations/*.ts')],
      synchronize: false,
    });
    await migrationDs.initialize();
    const applied = await migrationDs.runMigrations();
    expect(
      applied.some((m) => m.name === 'AddLocationIsLocked1797552000000'),
    ).toBe(true);
    await migrationDs.destroy();
    migrationDs = undefined;

    initializeTransactionalContext();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_ACCESS_SECRET: 'uc03-live-secret' })],
        }),
        EventEmitterModule.forRoot(),
        TypeOrmModule.forRootAsync({
          useFactory: () => ({
            type: 'mysql' as const,
            host: dbHost,
            port: dbPort,
            username: dbUser,
            password: dbPassword,
            database: tempDb,
            charset: 'utf8mb4',
            timezone: 'Z',
            entities: ENTITIES,
            synchronize: false,
            retryAttempts: 1,
          }),
          dataSourceFactory: (options) => {
            if (!options) throw new Error('Missing TypeORM options');
            return Promise.resolve(
              addTransactionalDataSource(new DataSource(options)),
            );
          },
        }),
        TypeOrmModule.forFeature([TBTokenBlacklist, TBUserDefault]),
        PassportModule.register({ defaultStrategy: 'jwt' }),
        JwtModule.register({ secret: 'uc03-live-secret' }),
        LocationModule,
        BookingModule,
      ],
      providers: [
        JwtStrategy,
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

    const ds = moduleRef.get(DataSource);

    const ownerProfile = await ds.getRepository(TBUserProfile).save({
      fullName: 'E2E Owner',
      phoneNumber: '0901111222',
      avatarUrl: 'https://example.com/owner.jpg',
    });
    const ownerUser = await ds.getRepository(TBUserDefault).save({
      email: 'e2e-uc03-owner@example.com',
      password: 'hashed-password',
      userRole: UserRole.OWNER,
      status: UserStatus.ACTIVE,
      isEmailVerified: true,
      userProfileId: ownerProfile.id,
    });

    const custProfile = await ds.getRepository(TBUserProfile).save({
      fullName: 'E2E Customer',
      phoneNumber: '0903333444',
      avatarUrl: null,
    });
    const custUser = await ds.getRepository(TBUserDefault).save({
      email: 'e2e-uc03-cust@example.com',
      password: 'hashed-password',
      userRole: UserRole.USER,
      status: UserStatus.ACTIVE,
      isEmailVerified: true,
      userProfileId: custProfile.id,
    });

    const locType = await ds.getRepository(TBLocationType).save({
      name: 'Homestay',
      code: 'HOMESTAY',
      typeUnit: 'phòng',
      canHaveMultiRoom: true,
    });

    const wifi = await ds.getRepository(TBService).save({ name: 'Wifi' });
    const pool = await ds.getRepository(TBService).save({ name: 'Hồ bơi' });
    wifiServiceId = wifi.id;
    poolServiceId = pool.id;

    const addr1 = await ds.getRepository(TBLocationAddress).save({
      fullAddress: '12 Xuân Diệu, Tây Hồ, Hà Nội',
      province: 'Hà Nội',
      district: 'Tây Hồ',
      country: 'Việt Nam',
      lat: 21.06,
      lng: 105.82,
      normalFullAddress: '12 xuan dieu, tay ho, ha noi',
    });
    const addr2 = await ds.getRepository(TBLocationAddress).save({
      fullAddress: '45 Quảng An, Tây Hồ, Hà Nội',
      province: 'Hà Nội',
      district: 'Tây Hồ',
      country: 'Việt Nam',
      lat: 21.07,
      lng: 105.83,
      normalFullAddress: '45 quang an, tay ho, ha noi',
    });

    const locRepo = ds.getRepository(TBLocation);
    const activeLoc = await locRepo.save({
      name: 'Đà Lạt Villa Hồ Tây',
      description: 'Active unlocked',
      ownerId: ownerUser.id,
      price: 800000,
      hourlyPrice: 150000,
      nightlyPrice: 800000,
      minHours: 2,
      bufferMinutes: 30,
      priceUnit: 'VND',
      area: 45,
      maxGuestCount: 4,
      locationAddressId: addr1.id,
      locationTypeId: locType.id,
      quantity: 3,
      averageRating: 4.8,
      isActive: true,
      isLocked: false,
    });
    activeLocationId = activeLoc.id;

    const relatedLoc = await locRepo.save({
      name: 'Studio Quảng An',
      description: 'Related active',
      ownerId: ownerUser.id,
      price: 600000,
      hourlyPrice: 120000,
      nightlyPrice: 600000,
      minHours: 2,
      bufferMinutes: 0,
      priceUnit: 'VND',
      area: 35,
      maxGuestCount: 2,
      locationAddressId: addr2.id,
      locationTypeId: locType.id,
      quantity: 2,
      averageRating: 4.5,
      isActive: true,
      isLocked: false,
    });
    relatedLocationId = relatedLoc.id;

    const inactiveLoc = await locRepo.save({
      name: 'Paused Villa',
      description: 'Inactive',
      ownerId: ownerUser.id,
      price: 500000,
      hourlyPrice: 100000,
      nightlyPrice: 500000,
      minHours: 1,
      bufferMinutes: 0,
      priceUnit: 'VND',
      area: 30,
      maxGuestCount: 2,
      locationAddressId: addr1.id,
      locationTypeId: locType.id,
      quantity: 2,
      averageRating: 4.0,
      isActive: false,
      isLocked: false,
    });
    inactiveLocationId = inactiveLoc.id;

    const lockedLoc = await locRepo.save({
      name: 'Locked Villa',
      description: 'Admin locked',
      ownerId: ownerUser.id,
      price: 500000,
      hourlyPrice: 100000,
      nightlyPrice: 500000,
      minHours: 1,
      bufferMinutes: 0,
      priceUnit: 'VND',
      area: 30,
      maxGuestCount: 2,
      locationAddressId: addr1.id,
      locationTypeId: locType.id,
      quantity: 2,
      averageRating: 4.0,
      isActive: true,
      isLocked: true,
    });
    lockedLocationId = lockedLoc.id;

    await ds.getRepository(TBLocationMedia).save({
      locationId: activeLocationId,
      type: 'IMAGE',
      url: 'https://example.com/1.jpg',
      displayOrder: 1,
    });

    await ds.getRepository(TBLocationService).save([
      {
        locationId: activeLocationId,
        serviceId: wifiServiceId,
        isFree: true,
        isActive: true,
      },
      {
        locationId: activeLocationId,
        serviceId: poolServiceId,
        isFree: true,
        isActive: true,
      },
      {
        locationId: relatedLocationId,
        serviceId: wifiServiceId,
        isFree: true,
        isActive: true,
      },
    ]);

    // Seed an active confirmed booking occupying 2 of 3 rooms on activeLocationId for tomorrow 10:00-12:00 UTC
    const tomorrow = new Date(Date.now() + 2 * 86_400_000);
    const yyyy = tomorrow.getUTCFullYear();
    const mm = String(tomorrow.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(tomorrow.getUTCDate()).padStart(2, '0');
    const dateStr = `${yyyy}-${mm}-${dd}`;
    const bStart = new Date(`${dateStr}T10:00:00.000Z`);
    const bEnd = new Date(`${dateStr}T12:00:00.000Z`);

    await ds.getRepository(TBBooking).save({
      userId: custUser.id,
      locationId: activeLocationId,
      bookingCode: 'E2EUC03001',
      bookingType: BookingType.HOURLY,
      startDate: new Date(`${dateStr}T00:00:00.000Z`),
      endDate: new Date(`${dateStr}T00:00:00.000Z`),
      startTime: bStart,
      endTime: bEnd,
      roomNumber: 2,
      status: BookingStatus.CONFIRMED,
      totalAmount: 300000,
      currency: 'vnd',
    });

    // Seed a pre-existing favourite on the locked location to test Q-02
    await ds.getRepository(TBLocationFavourite).save({
      userId: custUser.id,
      locationId: lockedLocationId,
    });

    customerToken = moduleRef.get(JwtService).sign({
      sub: custUser.id,
      email: custUser.email,
      role: UserRole.USER,
      aud: 'client',
      jti: 'uc03-live-jti',
    });
  });

  afterAll(async () => {
    if (app) await app.close();
    if (migrationDs?.isInitialized) await migrationDs.destroy();
    try {
      if (dbCreated && adminConn) {
        await adminConn.query(`DROP DATABASE IF EXISTS \`${tempDb}\``);
      }
    } finally {
      if (adminConn) await adminConn.end();
    }
  });

  it('verifies UC-03.1..UC-03.5 end-to-end against real MySQL schema & NestJS HTTP', async () => {
    const server = app!.getHttpServer();

    // UC-03.1: public search excludes inactive & locked, supports accent-insensitive name search ("Da Lat") & ALL serviceIds
    const searchAll = await request(server)
      .get('/locations?page=1&limit=10')
      .expect(200);
    const allIds = searchAll.body.data.map((d: { id: number }) => d.id);
    expect(allIds).toContain(activeLocationId);
    expect(allIds).toContain(relatedLocationId);
    expect(allIds).not.toContain(inactiveLocationId);
    expect(allIds).not.toContain(lockedLocationId);

    const searchName = await request(server)
      .get('/locations?page=1&limit=10&keyword=Da%20Lat')
      .expect(200);
    expect(searchName.body.data.map((d: { id: number }) => d.id)).toEqual([
      activeLocationId,
    ]);

    const searchAmenities = await request(server)
      .get(
        `/locations?page=1&limit=10&serviceIds=${wifiServiceId},${poolServiceId}`,
      )
      .expect(200);
    expect(searchAmenities.body.data.map((d: { id: number }) => d.id)).toEqual([
      activeLocationId,
    ]);

    // UC-03.2: detail returns owner/pricing/quantity; inactive & locked return 404
    const detailOk = await request(server)
      .get(`/locations/${activeLocationId}`)
      .expect(200);
    expect(detailOk.body).toEqual(
      expect.objectContaining({
        id: activeLocationId,
        quantity: 3,
        hourlyPrice: 150000,
        nightlyPrice: 800000,
        minHours: 2,
        bufferMinutes: 30,
        owner: expect.objectContaining({ fullName: 'E2E Owner' }),
      }),
    );

    await request(server).get(`/locations/${inactiveLocationId}`).expect(404);
    await request(server).get(`/locations/${lockedLocationId}`).expect(404);
    await request(server)
      .get(`/locations/${lockedLocationId}/related`)
      .expect(404);

    const relatedOk = await request(server)
      .get(`/locations/${activeLocationId}/related`)
      .expect(200);
    expect(relatedOk.body.data.map((d: { id: number }) => d.id)).toEqual([
      relatedLocationId,
    ]);

    // UC-03.3: availability checks Sweep-Line (3 - 2 = 1 remaining room) & 15% deposit
    const futureDay = new Date(Date.now() + 2 * 86_400_000);
    const dateStr = futureDay.toISOString().slice(0, 10);
    const availRes = await request(server)
      .get(
        `/booking/available-rooms?locationId=${activeLocationId}&bookingType=${BookingType.HOURLY}&startTime=${encodeURIComponent(`${dateStr}T10:00:00.000Z`)}&endTime=${encodeURIComponent(`${dateStr}T12:00:00.000Z`)}&roomCount=1`,
      )
      .expect(200);
    expect(availRes.body).toEqual({
      availableRooms: 1,
      bookingType: BookingType.HOURLY,
      unitPrice: 150000,
      durationUnits: 2,
      roomCount: 1,
      estimatedTotal: 300000,
      depositAmount: 45000,
    });

    // The preview gives for every hour what the single request gives.
    const previewRes = await request(server)
      .get(
        `/booking/available-rooms/preview?locationId=${activeLocationId}&bookingType=${BookingType.HOURLY}&from=${encodeURIComponent(`${dateStr}T00:00:00.000Z`)}&count=16&hours=2`,
      )
      .expect(200);
    const singles: number[] = [];
    for (let hour = 0; hour < 16; hour += 1) {
      const at = (h: number) =>
        encodeURIComponent(
          `${dateStr}T${String(h).padStart(2, '0')}:00:00.000Z`,
        );
      const single = await request(server)
        .get(
          `/booking/available-rooms?locationId=${activeLocationId}&bookingType=${BookingType.HOURLY}&startTime=${at(hour)}&endTime=${at(hour + 2)}`,
        )
        .expect(200);
      singles.push((single.body as { availableRooms: number }).availableRooms);
    }
    expect(previewRes.body).toEqual({ availableRooms: singles });
    expect(new Set(singles).size).toBeGreaterThan(1);

    const day = (offset: number) =>
      new Date(Date.parse(dateStr) + offset * 86_400_000)
        .toISOString()
        .slice(0, 10);
    const nightsRes = await request(server)
      .get(
        `/booking/available-rooms/preview?locationId=${activeLocationId}&bookingType=${BookingType.NIGHTLY}&from=${day(-1)}&count=4`,
      )
      .expect(200);
    const nights: number[] = [];
    for (let offset = -1; offset < 3; offset += 1) {
      const single = await request(server)
        .get(
          `/booking/available-rooms?locationId=${activeLocationId}&bookingType=${BookingType.NIGHTLY}&startDate=${day(offset)}&endDate=${day(offset + 1)}`,
        )
        .expect(200);
      nights.push((single.body as { availableRooms: number }).availableRooms);
    }
    expect(nightsRes.body).toEqual({ availableRooms: nights });
    expect(new Set(nights).size).toBeGreaterThan(1);
    await request(server)
      .get(
        `/booking/available-rooms/preview?locationId=${activeLocationId}&bookingType=${BookingType.HOURLY}&from=${dateStr}&count=61&hours=2`,
      )
      .expect(400);

    await request(server)
      .get(
        `/booking/available-rooms?locationId=${lockedLocationId}&bookingType=${BookingType.HOURLY}&startTime=${encodeURIComponent(`${dateStr}T10:00:00.000Z`)}&endTime=${encodeURIComponent(`${dateStr}T12:00:00.000Z`)}`,
      )
      .expect(404);

    // UC-03.5 & UC-03.4: 401 guest on isFavourite=true; Q-02 shows pre-saved locked favourite; toggle removes locked favourite & blocks adding inactive
    await request(server)
      .get('/locations?page=1&limit=10&isFavourite=true')
      .expect(401);

    const favList = await request(server)
      .get('/locations?page=1&limit=10&isFavourite=true')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);
    expect(favList.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: lockedLocationId,
          isFavourite: true,
          isLocked: true,
        }),
      ]),
    );

    const removeLockedFav = await request(server)
      .post(`/locations/${lockedLocationId}/toggle-favourite`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(201);
    expect(removeLockedFav.body).toEqual({ isFavourite: false });

    await request(server)
      .post(`/locations/${inactiveLocationId}/toggle-favourite`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(404);

    const addActiveFav = await request(server)
      .post(`/locations/${activeLocationId}/toggle-favourite`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(201);
    expect(addActiveFav.body).toEqual({ isFavourite: true });
  });
});
