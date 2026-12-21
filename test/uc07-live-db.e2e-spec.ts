jest.mock('nanoid', () => ({
  customAlphabet: () => () => 'UC07LIVE01',
}));

import { randomUUID } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import * as dotenv from 'dotenv';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createConnection, type Connection } from 'mysql2/promise';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { initializeTransactionalContext } from 'typeorm-transactional';
import { BookingStatus } from '@/assets/enum/payment.enum';

const describeLive = process.env.LIVE_E2E === '1' ? describe : describe.skip;

describeLive('UC-07 live MySQL owner management, bookings & calendar', () => {
  const tag = randomUUID().replaceAll('-', '');
  const schema = `uc07_be_e2e_${tag}`;
  const password = `E2e-${randomUUID()}`;
  let conn: Connection;
  let app: INestApplication;
  let ownerToken = '';
  let otherOwnerToken = '';
  let locationId = 0;
  let lockedLocationId = 0;
  let bookingCode = '';

  beforeAll(async () => {
    dotenv.config({ quiet: true });
    const username = process.env.DB_USERNAME || 'root';
    const dbPassword = process.env.DB_PASSWORD ?? '';

    conn = await createConnection({
      host: '127.0.0.1',
      port: 3306,
      user: username,
      password: dbPassword,
      connectTimeout: 5000,
    });
    await conn.query(`CREATE DATABASE ${schema}`);
    await conn.changeUser({ database: schema });

    Object.assign(process.env, {
      DB_HOST: '127.0.0.1',
      DB_PORT: '3306',
      DB_USERNAME: username,
      DB_PASSWORD: dbPassword,
      DB_DATABASE: schema,
      DB_CA: '',
      DB_SSL: 'false',
      TYPEORM_SYNC: 'false',
      JWT_ACCESS_SECRET: randomUUID(),
      JWT_REFRESH_SECRET: randomUUID(),
      QR_TICKET_SECRET: randomUUID(),
      PAYOS_CLIENT_ID: 'local-e2e',
      PAYOS_API_KEY: 'local-e2e',
      PAYOS_CHECKSUM_KEY: 'local-e2e',
      UC02_FCM_ENABLED: 'false',
    });

    const ds = await new DataSource({
      type: 'mysql',
      host: '127.0.0.1',
      port: 3306,
      username,
      password: dbPassword,
      database: schema,
      synchronize: false,
      migrations: ['dist/migrations/*.js'],
    }).initialize();
    await ds.runMigrations();
    await ds.destroy();

    const hash = await bcrypt.hash(password, 10);
    const seedUser = async (label: string, role: number) => {
      const email = `e2e-uc07-${label}-${tag}@example.test`;
      const [p] = (await conn.execute(
        'INSERT INTO tb_user_profile (fullName, phoneNumber) VALUES (?, ?)',
        [`E2E ${label}`, '0912345678'],
      )) as [{ insertId: number }, unknown];
      const [u] = (await conn.execute(
        'INSERT INTO tb_user_default (email, password, userRole, status, isEmailVerified, userProfileId) VALUES (?, ?, ?, 0, 1, ?)',
        [email, hash, role, p.insertId],
      )) as [{ insertId: number }, unknown];
      return { id: u.insertId, email };
    };

    const owner = await seedUser('owner', 1);
    const otherOwner = await seedUser('other', 1);
    const customer = await seedUser('customer', 2);

    const [lt] = (await conn.execute(
      "INSERT INTO tb_location_type (name, typeUnit, code) VALUES ('Villa', 'phòng', 'VILLA')",
    )) as [{ insertId: number }, unknown];
    const [addr] = (await conn.execute(
      `INSERT INTO tb_location_address (fullAddress, normalFullAddress, province, district, country, lat, lng)
       VALUES ('10 Test St', '10 test st', 'Hà Nội', 'Tây Hồ', 'Việt Nam', 21.05, 105.82)`,
    )) as [{ insertId: number }, unknown];
    const [loc] = (await conn.execute(
      `INSERT INTO tb_location (name, description, price, priceUnit, hourlyPrice, nightlyPrice, minHours, bufferMinutes, area, maxGuestCount, quantity, isActive, isLocked, ownerId, locationTypeId, locationAddressId)
       VALUES ('UC07 Villa', 'Test', 1000000, 'đêm', 200000, 1000000, 2, 30, 60, 4, 3, 1, 0, ?, ?, ?)`,
      [owner.id, lt.insertId, addr.insertId],
    )) as [{ insertId: number }, unknown];
    locationId = loc.insertId;

    const [lockedLoc] = (await conn.execute(
      `INSERT INTO tb_location (name, description, price, priceUnit, hourlyPrice, nightlyPrice, minHours, bufferMinutes, area, maxGuestCount, quantity, isActive, isLocked, ownerId, locationTypeId, locationAddressId)
       VALUES ('UC07 Locked', 'Locked', 1000000, 'đêm', 200000, 1000000, 2, 30, 60, 4, 2, 0, 1, ?, ?, ?)`,
      [owner.id, lt.insertId, addr.insertId],
    )) as [{ insertId: number }, unknown];
    lockedLocationId = lockedLoc.insertId;

    bookingCode = `BK-UC07-${tag.slice(0, 6)}`;
    await conn.execute(
      `INSERT INTO tb_booking (userId, locationId, bookingCode, bookingType, startDate, endDate, roomNumber, status, totalAmount, quotedDepositAmount, currency)
       VALUES (?, ?, ?, 'NIGHTLY', '2030-05-10', '2030-05-12', 2, ?, 2000000, 300000, 'vnd')`,
      [customer.id, locationId, bookingCode, BookingStatus.CONFIRMED],
    );

    initializeTransactionalContext();
    const { AppModule } =
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('@/app.module') as typeof import('@/app.module');
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ transform: true, whitelist: true }),
    );
    await app.init();

    const signIn = async (email: string) => {
      const res = await request(app.getHttpServer())
        .post('/auth/sign-in')
        .send({ email, password, audience: 'cms' })
        .expect(200);
      return (res.body as { accessToken: string }).accessToken;
    };
    ownerToken = await signIn(owner.email);
    otherOwnerToken = await signIn(otherOwner.email);
  }, 60_000);

  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      try {
        await conn?.query(`DROP DATABASE IF EXISTS ${schema}`);
      } finally {
        await conn?.end();
      }
    }
  });

  it('enforces isLocked & quantity guards and returns owner bookings & calendar', async () => {
    // Block re-enabling admin-locked location -> 403
    await request(app.getHttpServer())
      .patch(`/owner/location/${lockedLocationId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ isActive: true })
      .expect(403);

    // Block reducing quantity below active rooms (2 active rooms) -> 409
    await request(app.getHttpServer())
      .patch(`/owner/location/${locationId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ quantity: 1 })
      .expect(409);

    // Allow toggling isActive=false on unlocked location -> 200
    await request(app.getHttpServer())
      .patch(`/owner/location/${locationId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ isActive: false })
      .expect(200);

    // Reject hourlyPrice = 0 -> 400
    await request(app.getHttpServer())
      .patch(`/owner/location/${locationId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ hourlyPrice: 0 })
      .expect(400);

    // GET /owner/bookings
    const listRes = await request(app.getHttpServer())
      .get('/owner/bookings?status=2')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(
      (listRes.body as { data: Array<{ bookingCode: string }> }).data[0]
        ?.bookingCode,
    ).toBe(bookingCode);
    expect(
      (listRes.body as { statusCounts: { confirmed: number } }).statusCounts
        .confirmed,
    ).toBe(1);

    // GET /owner/bookings/:bookingCode RBAC
    await request(app.getHttpServer())
      .get(`/owner/bookings/${bookingCode}`)
      .set('Authorization', `Bearer ${otherOwnerToken}`)
      .expect(403);
    const detailRes = await request(app.getHttpServer())
      .get(`/owner/bookings/${bookingCode}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect((detailRes.body as { bookingCode: string }).bookingCode).toBe(
      bookingCode,
    );

    // GET /owner/calendar
    const calRes = await request(app.getHttpServer())
      .get('/owner/calendar?fromDate=2030-05-01&toDate=2030-05-31')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(
      (calRes.body as { bookings: Array<{ bookingCode: string }> }).bookings,
    ).toHaveLength(1);
  });
});
