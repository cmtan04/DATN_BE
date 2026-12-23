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
import { NotificationWriter } from '@/services/notification-writer.service';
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
  let customerId = 0;
  let locationId = 0;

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

    customerId = customer.id;
    locationId = loc.insertId;
    bookingCode = `BK-UC05-${tag.slice(0, 6)}`.toUpperCase();
    bookingId = await seedBooking(bookingCode, 0, 2);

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

  const vnDay = (offset: number) =>
    new Date(Date.now() + 7 * 3_600_000 + offset * 86_400_000)
      .toISOString()
      .slice(0, 10);
  /** Nightly stay from today + `from` to today + `to`, in Vietnam days. */
  const seedBooking = async (
    code: string,
    from: number,
    to: number,
    status = BookingStatus.CONFIRMED,
  ) => {
    const [row] = (await conn.execute(
      `INSERT INTO tb_booking (userId, locationId, bookingCode, bookingType, startDate, endDate, startTime, endTime, roomNumber, status, totalAmount, quotedDepositAmount, currency, cancelledAt)
       VALUES (?, ?, ?, 'NIGHTLY', ?, ?, ?, ?, 1, ?, 2000000, 300000, 'vnd', ?)`,
      [
        customerId,
        locationId,
        code,
        vnDay(from),
        vnDay(to),
        `${vnDay(from)} 07:00:00`,
        `${vnDay(to)} 05:00:00`,
        status,
        status === BookingStatus.CANCELLED ? '2026-01-02 03:04:05' : null,
      ],
    )) as [{ insertId: number }, unknown];
    return row.insertId;
  };
  const guestNotices = async (type: string, id: number) => {
    const [found] = await conn.query(
      'SELECT userId, message FROM tb_notification WHERE type = ? AND eventKey LIKE ?',
      [type, `booking:${id}:%`],
    );
    return found as { userId: number; message: string }[];
  };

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

    // QR of one booking with the code of another rejected (400)
    await request(server)
      .post('/booking/check-in')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ qrToken, bookingCode: 'OTHER123' })
      .expect(400);

    // UC-05.2: Owner checks in with valid QR token; letter case is ignored
    const checkInRes = await request(server)
      .post('/booking/check-in')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ qrToken, bookingCode: bookingCode.toLowerCase() })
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

  it('only checks in from midnight of the arrival day until the stay ends', async () => {
    const checkIn = (code: string) =>
      request(app.getHttpServer())
        .post('/booking/check-in')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ bookingCode: code });
    const early = await seedBooking('BK05-EARLY', 1, 2);
    const late = await seedBooking('BK05-LATE', -3, -1);
    await seedBooking('BK05-GONE', 0, 1, BookingStatus.CANCELLED);
    const tomorrow = (await checkIn('BK05-EARLY').expect(400)).body as {
      message: string;
    };
    expect(tomorrow.message).toContain('Chưa đến ngày nhận phòng');
    await checkIn('BK05-LATE').expect(400);
    const gone = await checkIn('BK05-GONE').expect(409);
    expect(gone.body).toMatchObject({
      processedAt: '2026-01-02T03:04:05.000Z',
    });
    const [untouched] = await conn.query(
      'SELECT status, checkedInAt FROM tb_booking WHERE id IN (?, ?)',
      [early, late],
    );
    expect(untouched).toEqual(
      Array(2).fill({ status: BookingStatus.CONFIRMED, checkedInAt: null }),
    );
  });

  it('tells the guest once about check-in and check-out', async () => {
    const id = await seedBooking('BK05-ONCE', 0, 1);
    const post = (action: string) =>
      request(app.getHttpServer())
        .post(`/booking/${action}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ bookingCode: 'BK05-ONCE' });
    const twice = async (action: string) =>
      (await Promise.all([post(action), post(action)]))
        .map(({ status }) => status)
        .sort();

    // The second argument is what makes it a push, not only an in-app notice.
    const publish = jest.spyOn(
      app.get(NotificationWriter, { strict: false }),
      'publish',
    );
    await post('complete').expect(400);
    expect(await twice('check-in')).toEqual([200, 409]);
    const again = await post('check-in').expect(409);
    expect((again.body as { processedAt: string }).processedAt).toEqual(
      expect.any(String),
    );
    expect(await guestNotices('BOOKING_CHECKED_IN', id)).toHaveLength(1);
    expect(await guestNotices('BOOKING_COMPLETED', id)).toHaveLength(0);

    expect(await twice('complete')).toEqual([200, 409]);
    const pushedTo = publish.mock.calls.map(([, recipient]) => recipient);
    expect(pushedTo).toEqual([customerId, customerId]);
    const completedAgain = await post('complete').expect(409);
    expect(
      (completedAgain.body as { processedAt: string }).processedAt,
    ).toEqual(expect.any(String));
    const done = await guestNotices('BOOKING_COMPLETED', id);
    expect(done).toHaveLength(1);
    expect(done[0].userId).toBe(customerId);
    expect(done[0].message).toContain('đánh giá');
  });
});
