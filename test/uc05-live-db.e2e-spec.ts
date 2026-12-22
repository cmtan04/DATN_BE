jest.mock('nanoid', () => ({
  customAlphabet: () => () => 'UC05LIVE01',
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
import { signQrTicketToken } from '@/utils/qr-ticket.util';

const describeLive = process.env.LIVE_E2E === '1' ? describe : describe.skip;

describeLive('UC-05 live MySQL migrations & HTTP flow', () => {
  const tag = randomUUID().replaceAll('-', '');
  const schema = `uc05_be_e2e_${tag}`;
  const password = `E2e-${randomUUID()}`;
  let conn: Connection;
  let app: INestApplication;
  let ownerToken = '';
  let otherOwnerToken = '';
  let customerToken = '';
  let bookingCode = '';
  let bookingId = 0;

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

    const applied = await ds.runMigrations();
    expect(
      applied.some((m) => m.name === 'Uc05QrTicketAndCheckin1797724800000'),
    ).toBe(true);
    // Verify reversible down/re-up
    const index = applied.findIndex(
      (m) => m.name === 'Uc05QrTicketAndCheckin1797724800000',
    );
    for (let i = applied.length; i > index; i--) await ds.undoLastMigration();
    await ds.runMigrations();
    await ds.destroy();

    const hash = await bcrypt.hash(password, 10);

    const seedUser = async (label: string, role: number) => {
      const email = `e2e-uc05-${label}-${tag}@example.test`;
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
    const otherOwner = await seedUser('other-owner', 1);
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
       VALUES ('UC05 Villa', 'Test', 1000000, 'đêm', 200000, 1000000, 2, 30, 60, 4, 2, 1, 0, ?, ?, ?)`,
      [owner.id, lt.insertId, addr.insertId],
    )) as [{ insertId: number }, unknown];

    bookingCode = `BK-UC05-${tag.slice(0, 6)}`;
    const [bk] = (await conn.execute(
      `INSERT INTO tb_booking (userId, locationId, bookingCode, bookingType, startDate, endDate, roomNumber, status, totalAmount, quotedDepositAmount, currency)
       VALUES (?, ?, ?, 'NIGHTLY', '2030-05-01', '2030-05-03', 1, ?, 2000000, 300000, 'vnd')`,
      [customer.id, loc.insertId, bookingCode, BookingStatus.CONFIRMED],
    )) as [{ insertId: number }, unknown];
    bookingId = bk.insertId;

    // Seed an invalid secret check won't interfere
    expect(owner.id).not.toBe(otherOwner.id);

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
    ownerToken = await signIn(owner.email, 'cms');
    otherOwnerToken = await signIn(otherOwner.email, 'cms');
    customerToken = await signIn(customer.email, 'client');
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    if (conn) {
      await conn.query(`DROP DATABASE IF EXISTS ${schema}`);
      await conn.end();
    }
  }, 30_000);

  it('runs UC-05.1 -> UC-05.2 -> UC-05.3 with RBAC, tamper rejection, and duplicate guards', async () => {
    const server = app.getHttpServer();

    // UC-05.1: Customer gets signed QR ticket (lazily signed & persisted)
    const ticketRes = await request(server)
      .get(`/booking/${bookingCode}/ticket`)
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(200);
    const qrToken = (ticketRes.body as { qrTicketToken: string }).qrTicketToken;
    expect(qrToken.startsWith('STH1.')).toBe(true);

    // Audience guard: CMS token blocked on ticket route; client token blocked on check-in
    await request(server)
      .get(`/booking/${bookingCode}/ticket`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(403);
    await request(server)
      .post('/booking/check-in')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ qrToken })
      .expect(403);

    // Tampered QR rejected (400)
    await request(server)
      .post('/booking/check-in')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        qrToken: signQrTicketToken(
          { bookingId, bookingCode, userId: 1, locationId: 1 },
          'wrong-secret',
        ),
      })
      .expect(400);

    // Wrong owner rejected (403)
    await request(server)
      .post('/booking/check-in')
      .set('Authorization', `Bearer ${otherOwnerToken}`)
      .send({ qrToken })
      .expect(403);

    // Check-out before check-in rejected (400)
    await request(server)
      .post('/booking/complete')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ bookingCode })
      .expect(400);

    // UC-05.2: Owner checks in with valid QR token
    const checkInRes = await request(server)
      .post('/booking/check-in')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ qrToken })
      .expect(200);
    expect((checkInRes.body as { status: number }).status).toBe(
      BookingStatus.CHECKED_IN,
    );

    // Duplicate check-in rejected (409)
    await request(server)
      .post('/booking/check-in')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ bookingCode })
      .expect(409);

    // UC-05.3: Owner checks out / completes booking
    const completeRes = await request(server)
      .post('/booking/complete')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ bookingCode })
      .expect(200);
    expect((completeRes.body as { status: number }).status).toBe(
      BookingStatus.COMPLETED,
    );

    // Duplicate complete rejected (409)
    await request(server)
      .post('/booking/complete')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ bookingId })
      .expect(409);
  }, 30_000);
});
