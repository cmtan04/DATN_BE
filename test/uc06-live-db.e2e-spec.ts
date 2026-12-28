jest.mock('nanoid', () => ({
  customAlphabet: () => () => 'UC06LIVE01',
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

describeLive('UC-06 live MySQL migrations & HTTP flow', () => {
  const tag = randomUUID().replaceAll('-', '');
  const schema = `uc06_be_e2e_${tag}`;
  const password = `E2e-${randomUUID()}`;
  let conn: Connection;
  let app: INestApplication;
  let ownerToken = '';
  let adminToken = '';
  let customerToken = '';
  let ownerId = 0;
  let adminId = 0;
  let locationId = 0;
  let bookingId = 0;
  let ownerSelfBookingId = 0;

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
      PAYOS_PAYOUT_CLIENT_ID: '',
      PAYOS_PAYOUT_API_KEY: '',
      PAYOS_PAYOUT_CHECKSUM_KEY: '',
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

    const applied = await ds.runMigrations();
    expect(
      applied.some(
        (m) => m.name === 'Uc06ReviewReportAndRepliedAt1797811200000',
      ),
    ).toBe(true);
    const index = applied.findIndex(
      (m) => m.name === 'Uc06ReviewReportAndRepliedAt1797811200000',
    );
    for (let i = applied.length; i > index; i--) await ds.undoLastMigration();
    await ds.runMigrations();
    await ds.destroy();

    const hash = await bcrypt.hash(password, 10);
    const seedUser = async (label: string, role: number) => {
      const email = `e2e-uc06-${label}-${tag}@example.test`;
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

    const admin = await seedUser('admin', 0);
    const owner = await seedUser('owner', 1);
    const customer = await seedUser('customer', 2);
    adminId = admin.id;
    ownerId = owner.id;

    const [lt] = (await conn.execute(
      "INSERT INTO tb_location_type (name, typeUnit, code) VALUES ('Villa', 'phòng', 'VILLA')",
    )) as [{ insertId: number }, unknown];
    const [addr] = (await conn.execute(
      `INSERT INTO tb_location_address (fullAddress, normalFullAddress, province, district, country, lat, lng)
       VALUES ('10 Test St', '10 test st', 'Hà Nội', 'Tây Hồ', 'Việt Nam', 21.05, 105.82)`,
    )) as [{ insertId: number }, unknown];
    const [loc] = (await conn.execute(
      `INSERT INTO tb_location (name, description, price, priceUnit, hourlyPrice, nightlyPrice, minHours, bufferMinutes, area, maxGuestCount, quantity, isActive, isLocked, ownerId, locationTypeId, locationAddressId)
       VALUES ('UC06 Villa', 'Test', 1000000, 'đêm', 200000, 1000000, 2, 30, 60, 4, 2, 1, 0, ?, ?, ?)`,
      [owner.id, lt.insertId, addr.insertId],
    )) as [{ insertId: number }, unknown];
    locationId = loc.insertId;

    const [bk] = (await conn.execute(
      `INSERT INTO tb_booking (userId, locationId, bookingCode, bookingType, startDate, endDate, roomNumber, status, totalAmount, quotedDepositAmount, currency)
       VALUES (?, ?, ?, 'NIGHTLY', '2030-05-01', '2030-05-03', 1, ?, 2000000, 300000, 'vnd')`,
      [
        customer.id,
        locationId,
        `BK-UC06-${tag.slice(0, 6)}`,
        BookingStatus.COMPLETED,
      ],
    )) as [{ insertId: number }, unknown];
    bookingId = bk.insertId;

    const [selfBk] = (await conn.execute(
      `INSERT INTO tb_booking (userId, locationId, bookingCode, bookingType, startDate, endDate, roomNumber, status, totalAmount, quotedDepositAmount, currency)
       VALUES (?, ?, ?, 'NIGHTLY', '2030-05-05', '2030-05-07', 1, ?, 2000000, 300000, 'vnd')`,
      [
        owner.id,
        locationId,
        `BK-SELF-${tag.slice(0, 6)}`,
        BookingStatus.COMPLETED,
      ],
    )) as [{ insertId: number }, unknown];
    ownerSelfBookingId = selfBk.insertId;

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

    const signIn = async (email: string, audience: 'client' | 'cms') => {
      const res = await request(app.getHttpServer())
        .post('/auth/sign-in')
        .send({ email, password, audience })
        .expect(200);
      return (res.body as { accessToken: string }).accessToken;
    };
    adminToken = await signIn(admin.email, 'cms');
    ownerToken = await signIn(owner.email, 'cms');
    customerToken = await signIn(customer.email, 'client');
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

  it('runs UC-06.1 -> UC-06.4 with self-review block, breakdown, hasReply, repliedAt, and report', async () => {
    expect(adminToken).toBeTruthy();

    // Anti-self-review guard
    await request(app.getHttpServer())
      .post('/location-reviews')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ bookingId: ownerSelfBookingId, rating: 5, comment: 'Self' })
      .expect(403);

    // UC-06.1 create review
    const createRes = await request(app.getHttpServer())
      .post('/location-reviews')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ bookingId, rating: 5, comment: 'Great place!' })
      .expect(201);
    const reviewId = (createRes.body as { id: number }).id;

    // Owner notified
    const [ownerNotices] = (await conn.execute(
      'SELECT type FROM tb_notification WHERE userId = ? AND type = ?',
      [ownerId, 'REVIEW_CREATED'],
    )) as [Array<{ type: string }>, unknown];
    expect(ownerNotices.length).toBeGreaterThan(0);

    // UC-06.2 filter hasReply=false
    const unrepliedRes = await request(app.getHttpServer())
      .get(`/location-reviews/location/${locationId}?rating=5&hasReply=false`)
      .expect(200);
    expect(
      (
        unrepliedRes.body as {
          items: unknown[];
          ratingBreakdown: Record<string, number>;
        }
      ).items,
    ).toHaveLength(1);
    expect(
      (unrepliedRes.body as { ratingBreakdown: Record<string, number> })
        .ratingBreakdown['5'],
    ).toBe(1);

    // UC-06.4 owner reply sets repliedAt
    const replyRes = await request(app.getHttpServer())
      .patch(`/location-reviews/${reviewId}/reply`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ ownerReply: 'Thank you!' })
      .expect(200);
    expect(
      (replyRes.body as { repliedAt: string | null }).repliedAt,
    ).toBeTruthy();

    const [replyNotices] = await conn.execute(
      'SELECT locationId FROM tb_notification WHERE type = ?',
      ['REVIEW_REPLIED'],
    );
    expect(replyNotices).toEqual([{ locationId }]);

    // UC-06.2 filter hasReply=true
    const repliedRes = await request(app.getHttpServer())
      .get(`/location-reviews/location/${locationId}?hasReply=true`)
      .expect(200);
    expect((repliedRes.body as { items: unknown[] }).items).toHaveLength(1);

    // UC-06.3 report review + duplicate 409 + admin notified
    await request(app.getHttpServer())
      .post(`/location-reviews/${reviewId}/report`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ reason: 'Inappropriate content' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/location-reviews/${reviewId}/report`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ reason: 'Duplicate' })
      .expect(409);

    const [adminNotices] = (await conn.execute(
      'SELECT type FROM tb_notification WHERE userId = ? AND type = ?',
      [adminId, 'REVIEW_REPORTED'],
    )) as [Array<{ type: string }>, unknown];
    expect(adminNotices.length).toBeGreaterThan(0);
  });
});
