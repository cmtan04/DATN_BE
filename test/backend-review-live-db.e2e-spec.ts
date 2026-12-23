jest.mock('nanoid', () => ({
  customAlphabet: () => () =>
    'R2' + Math.random().toString(36).slice(2, 10).toUpperCase(),
}));

import { randomUUID } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import * as dotenv from 'dotenv';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import { createConnection, type Connection } from 'mysql2/promise';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { StoreTimesInUtc1798416000000 } from '@/migrations/1798416000000-store-times-in-utc';
import { AuthRepository } from '@/repositories/auth.repository';
import { AuthService } from '@/services/auth.service';
import { MailService } from '@/services/mail.service';
import { initializeTransactionalContext } from 'typeorm-transactional';
import { BookingStatus } from '@/assets/enum/payment.enum';
import { OwnerRequestStatus, UserRole } from '@/assets/enum/user.enum';

const describeLive = process.env.LIVE_E2E === '1' ? describe : describe.skip;

describeLive('Backend review round 2 live MySQL regressions', () => {
  const tag = randomUUID().replaceAll('-', '');
  const schema = `review2_be_e2e_${tag}`;
  const password = `E2e-${randomUUID()}`;
  let conn: Connection;
  let app: INestApplication;
  let ownerToken = '';
  let adminToken = '';
  let ownerId = 0;
  let locationTypeId = 0;
  let customerToken = '';
  let customerId = 0;
  let locationId = 0;
  let codes = 0;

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
      CLOUDINARY_CLOUD_NAME: 'local-e2e',
      CLOUDINARY_API_KEY: 'local-e2e',
      CLOUDINARY_API_SECRET: 'local-e2e',
      NODEMAILER_USER: 'local-e2e',
      NODEMAILER_PASS: 'local-e2e',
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
      const email = `e2e-review2-${label}-${tag}@example.test`;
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
    const admin = await seedUser('admin', 0);
    ownerId = owner.id;
    const customer = await seedUser('customer', 2);
    customerId = customer.id;

    const [lt] = (await conn.execute(
      "INSERT INTO tb_location_type (name, typeUnit, code) VALUES ('Villa', 'phòng', 'VILLA')",
    )) as [{ insertId: number }, unknown];
    locationTypeId = lt.insertId;
    const [addr] = (await conn.execute(
      `INSERT INTO tb_location_address (fullAddress, normalFullAddress, province, district, country, lat, lng)
       VALUES ('10 Test St', '10 test st', 'Hà Nội', 'Tây Hồ', 'Việt Nam', 21.05, 105.82)`,
    )) as [{ insertId: number }, unknown];
    const [loc] = (await conn.execute(
      `INSERT INTO tb_location (name, description, price, priceUnit, hourlyPrice, nightlyPrice, minHours, bufferMinutes, area, maxGuestCount, quantity, isActive, isLocked, ownerId, locationTypeId, locationAddressId)
       VALUES ('Review2 Villa', 'Test', 1000000, 'đêm', 200000, 1000000, 2, 30, 60, 4, 3, 1, 0, ?, ?, ?)`,
      [owner.id, lt.insertId, addr.insertId],
    )) as [{ insertId: number }, unknown];
    locationId = loc.insertId;

    initializeTransactionalContext();
    const { AppModule } =
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('@/app.module') as typeof import('@/app.module');
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(MailService)
      .useValue({ sendMail: jest.fn().mockResolvedValue(undefined) })
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ transform: true, whitelist: true }),
    );
    await app.init();

    const signIn = async (email: string, audience = 'cms') => {
      const res = await request(app.getHttpServer())
        .post('/auth/sign-in')
        .send({ email, password, audience })
        .expect(200);
      return (res.body as { accessToken: string }).accessToken;
    };
    ownerToken = await signIn(owner.email);
    adminToken = await signIn(admin.email);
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

  const http = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
  const rows = async <T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ) => (await conn.query(sql, params))[0] as T[];
  const insert = async (sql: string, params: unknown[] = []) =>
    ((await conn.query(sql, params))[0] as { insertId: number }).insertId;
  const seedLocation = (name: string) =>
    insert(
      `INSERT INTO tb_location (name, description, price, priceUnit, hourlyPrice, nightlyPrice, minHours, bufferMinutes, area, maxGuestCount, quantity, isActive, isLocked, ownerId, locationTypeId, locationAddressId)
       SELECT ?, description, price, priceUnit, hourlyPrice, nightlyPrice, minHours, bufferMinutes, area, maxGuestCount, 5, 1, 0, ownerId, locationTypeId, locationAddressId
       FROM tb_location WHERE id = ?`,
      [name, locationId],
    );
  const seedCompletedBooking = (id: number) =>
    insert(
      `INSERT INTO tb_booking (userId, locationId, bookingCode, bookingType, startDate, endDate, roomNumber, status, totalAmount, quotedDepositAmount, currency)
       VALUES (?, ?, ?, 'NIGHTLY', '2025-05-10', '2025-05-12', 1, ?, 2000000, 300000, 'vnd')`,
      [
        customerId,
        id,
        `R2${tag.slice(0, 8)}${codes++}`,
        BookingStatus.COMPLETED,
      ],
    );
  const review = (bookingId: number, rating: number) =>
    http()
      .post('/location-reviews')
      .set(bearer(customerToken))
      .send({ bookingId, rating });
  const averageOf = async (id: number) =>
    Number(
      (
        await rows<{ a: string }>(
          'SELECT averageRating a FROM tb_location WHERE id = ?',
          [id],
        )
      )[0].a,
    );
  const image = (name: string, displayOrder?: number) => ({
    type: 'image',
    url: `https://example.com/${name}.jpg`,
    ...(displayOrder ? { displayOrder } : {}),
  });
  const createLocation = (media: object[], extra: object = {}) =>
    http()
      .post('/owner/location')
      .set(bearer(ownerToken))
      .send({
        name: 'Review2 Created',
        price: 1000,
        priceUnit: 'đêm',
        nightlyPrice: 1000,
        area: 10,
        maxGuestCount: 2,
        quantity: 2,
        locationTypeId,
        media,
        address: {
          fullAddress: '1 Test',
          province: 'Hà Nội',
          district: 'Tây Hồ',
          country: 'Việt Nam',
          lat: 21,
          lng: 105,
        },
        ...extra,
      });
  const patchLocation = (id: number, body: object) =>
    http().patch(`/owner/location/${id}`).set(bearer(ownerToken)).send(body);

  it('keeps the average rating right under concurrent reviews and hides', async () => {
    for (let round = 0; round < 3; round++) {
      const id = await seedLocation(`Race ${round}`);
      const bookings: number[] = [];
      for (let i = 0; i < 4; i++) bookings.push(await seedCompletedBooking(id));
      const created = await Promise.all(
        bookings.map((b, i) => review(b, i === 0 ? 1 : 5)),
      );
      expect(created.map((r) => r.status)).toEqual([201, 201, 201, 201]);
      expect(await averageOf(id)).toBe(4);

      const reviews = created.map((r) => (r.body as { id: number }).id);
      const report = await insert(
        "INSERT INTO tb_review_report (reviewId, reporterId, reason, status) VALUES (?, ?, 'x', 'PENDING')",
        [reviews[1], ownerId],
      );
      const hidden = await Promise.all([
        http()
          .patch(`/location-reviews/${reviews[0]}/visibility`)
          .set(bearer(adminToken))
          .send({ isHidden: true }),
        http()
          .patch(`/admin/review-reports/${report}`)
          .set(bearer(adminToken))
          .send({ status: 'RESOLVED', hideReview: true }),
      ]);
      expect(hidden.map((r) => r.status)).toEqual([200, 200]);
      expect(await averageOf(id)).toBe(5);
    }
  });

  it('answers a double click with 409 instead of 500', async () => {
    const id = await seedLocation('Double click');
    const booking = await seedCompletedBooking(id);
    const statuses = (list: { status: number }[]) =>
      list.map((r) => r.status).sort();
    expect(
      statuses(await Promise.all([1, 2, 3].map(() => review(booking, 5)))),
    ).toEqual([201, 409, 409]);
    const [{ id: reviewId }] = await rows<{ id: number }>(
      'SELECT id FROM tb_location_review WHERE bookingId = ?',
      [booking],
    );
    expect(
      statuses(
        await Promise.all(
          [1, 2, 3].map(() =>
            http()
              .post(`/location-reviews/${reviewId}/report`)
              .set(bearer(ownerToken))
              .send({ reason: 'spam' }),
          ),
        ),
      ),
    ).toEqual([201, 409, 409]);
    const toggle = () =>
      http()
        .post(`/locations/${id}/toggle-favourite`)
        .set(bearer(customerToken));
    expect(statuses(await Promise.all([1, 2, 3].map(() => toggle())))).toEqual([
      201, 201, 201,
    ]);
    const before = (await toggle()).body as { isFavourite: boolean };
    const after = (await toggle()).body as { isFavourite: boolean };
    expect(after.isFavourite).toBe(!before.isFavourite);
  });

  it('creates one account when the same email signs up twice at once', async () => {
    const email = `e2e-review2-twice-${tag}@example.test`;
    const signUp = () =>
      http().post('/auth/sign-up').send({
        email,
        password: 'Password1',
        fullName: 'E2E Twice',
        phoneNumber: '0912345678',
      });
    const profiles = async () =>
      (await rows('SELECT id FROM tb_user_profile')).length;
    const before = await profiles();
    const statuses = (await Promise.all([signUp(), signUp()])).map(
      (r) => r.status,
    );
    expect(statuses).toContain(201);
    expect(statuses).not.toContain(500);
    expect(
      await rows('SELECT id FROM tb_user_default WHERE email = ?', [email]),
    ).toHaveLength(1);
    expect(await profiles()).toBe(before + 1);
  });

  it('finds a place searched at its exact coordinates', async () => {
    let point: [number, number] | undefined;
    for (let i = 0; i < 5000 && !point; i++) {
      const lat = 8.5 + (i % 1400) / 100;
      const lng = 102.5 + (i % 650) / 100;
      const [{ d }] = await rows<{ d: number | null }>(
        'SELECT acos(cos(radians(?))*cos(radians(?))*cos(radians(?)-radians(?))+sin(radians(?))*sin(radians(?))) d',
        [lat, lat, lng, lng, lat, lat],
      );
      if (d === null) point = [lat, lng];
    }
    expect(point).toBeDefined();
    const [lat, lng] = point!;
    const address = await insert(
      "INSERT INTO tb_location_address (fullAddress, normalFullAddress, province, district, country, lat, lng) VALUES ('Exact', 'exact', 'A', 'B', 'C', ?, ?)",
      [lat, lng],
    );
    const id = await seedLocation('Exact point');
    await conn.query(
      'UPDATE tb_location SET locationAddressId = ? WHERE id = ?',
      [address, id],
    );
    const res = await http()
      .get(`/locations?page=1&limit=100&lat=${lat}&lng=${lng}&radiusKm=1`)
      .expect(200);
    expect(
      (res.body as { data: { id: number }[] }).data.map((l) => l.id),
    ).toContain(id);
  });

  it('orders photos itself and always has one thumbnail', async () => {
    const unordered = await createLocation([image('a'), image('b')]);
    expect(unordered.status).toBe(201);
    expect(
      (
        unordered.body as { media: { url: string; displayOrder: number }[] }
      ).media.map((m) => [m.url, m.displayOrder]),
    ).toEqual([
      ['https://example.com/a.jpg', 1],
      ['https://example.com/b.jpg', 2],
    ]);
    const { id } = unordered.body as { id: number };
    await patchLocation(id, { media: [image('d', 5), image('c', 2)] }).expect(
      200,
    );
    // Rows written before this fix may still have no photo number 1, or two.
    await conn.query(
      'UPDATE tb_location_media SET displayOrder = 3 WHERE locationId = ?',
      [id],
    );
    const booking = await seedCompletedBooking(id);
    const list = await http()
      .get('/owner/location?page=1&limit=100')
      .set(bearer(ownerToken))
      .expect(200);
    expect(
      (
        list.body as { data: { id: number; thumbnailMedia: { url: string } }[] }
      ).data.find((l) => l.id === id)?.thumbnailMedia?.url,
    ).toBe('https://example.com/c.jpg');
    const mine = await http()
      .get('/booking/me?page=1&limit=100')
      .set(bearer(customerToken))
      .expect(200);
    expect(
      (
        mine.body as {
          data: { id: number; location: { thumbnailUrl: string } }[];
        }
      ).data
        .filter((b) => b.id === booking)
        .map((b) => b.location.thumbnailUrl),
    ).toEqual(['https://example.com/c.jpg']);
  });

  it('rejects bad location data with 400', async () => {
    const serviceId = await insert(
      "INSERT INTO tb_service (name) VALUES ('Review2 service')",
    );
    for (const body of [
      { name: null },
      { quantity: null },
      { services: null },
      { media: null },
      { media: [] },
      { price: 3_000_000_000 },
      { bufferMinutes: 1441 },
      { services: [{ serviceId, isFree: false, price: -5 }] },
      { services: [{ serviceId, isFree: false }] },
    ]) {
      const res = await patchLocation(locationId, body);
      expect([body, res.status]).toEqual([body, 400]);
    }
    await createLocation([image('a')], { price: 3_000_000_000 }).expect(400);
    await createLocation([image('a')], { address: undefined }).expect(400);
    await createLocation([image('a')], { address: [] }).expect(400);
    await patchLocation(locationId, {
      hourlyPrice: null,
      services: [{ serviceId, isFree: false, price: 50000, priceUnit: 'lần' }],
    }).expect(200);
    await patchLocation(locationId, {
      hourlyPrice: 200000,
      services: [{ serviceId, isFree: true, priceUnit: 'x'.repeat(100) }],
    }).expect(200);
  });

  it('caps page sizes and pages through notifications', async () => {
    for (const [path, token] of [
      ['/booking/me?page=1&limit=101', customerToken],
      ['/admin/users?limit=101', adminToken],
      ['/admin/owners?limit=101', adminToken],
      ['/admin/review-reports?limit=101', adminToken],
      ['/admin/refunds?limit=101', adminToken],
    ]) {
      const res = await http()
        .get(path)
        .set(token ? bearer(token) : {});
      expect([path, res.status]).toEqual([path, 400]);
    }
    // The web map asks for every match at once, so this one is cut, not refused.
    const all = await http().get('/locations?page=1&limit=5000').expect(200);
    expect((all.body as { meta: { limit: number } }).meta.limit).toBe(100);
    await http().get('/locations?page=1&limit=abc').expect(400);
    await http().get('/locations?page=1&limit=0').expect(400);

    await conn.query('DELETE FROM tb_notification WHERE userId = ?', [
      customerId,
    ]);
    await conn.query(
      'INSERT INTO tb_notification (userId, title, message, type, isRead) VALUES ' +
        Array.from({ length: 103 }, () => '(?, ?, ?, ?, 0)').join(','),
      Array.from({ length: 103 }, (_, i) => [
        customerId,
        `N${i}`,
        'x',
        'GENERAL',
      ]).flat(),
    );
    const page = async (n: number) =>
      (
        await http()
          .get(`/notifications/me?includeUnreadCount=true&page=${n}`)
          .set(bearer(customerToken))
          .expect(200)
      ).body as { items: { id: number }[]; unreadCount: number };
    const [first, second] = [await page(1), await page(2)];
    expect([first.items.length, first.unreadCount]).toEqual([100, 103]);
    expect([second.items.length, second.unreadCount]).toEqual([3, 103]);
    expect(
      new Set([...first.items, ...second.items].map((i) => i.id)).size,
    ).toBe(103);
    for (const bad of ['0', '99999999999999999999'])
      await http()
        .get(`/notifications/me?page=${bad}`)
        .set(bearer(customerToken))
        .expect(400);
  });

  it('refuses an oversized upload while it is still arriving', async () => {
    const res = await http()
      .post('/upload/image')
      .set(bearer(customerToken))
      .attach('image', Buffer.alloc(11 * 1024 * 1024), {
        filename: 'a.jpg',
        contentType: 'image/jpeg',
      });
    expect(res.status).toBe(413);
  });

  it('stops push to a phone after logout, for that user only', async () => {
    const signIn = async () =>
      (
        (
          await http()
            .post('/auth/sign-in')
            .send({
              email: `e2e-review2-customer-${tag}@example.test`,
              password,
              audience: 'client',
            })
            .expect(200)
        ).body as { accessToken: string }
      ).accessToken;
    const active = async () =>
      (
        await rows(
          "SELECT id FROM tb_user_device_token WHERE token = 'e2e-phone' AND deletedAt IS NULL",
        )
      ).length;
    const token = await signIn();
    await http()
      .post('/notifications/device-token')
      .set(bearer(token))
      .send({ token: 'e2e-phone', platform: 'android', provider: 'fcm' })
      .expect(201);
    await http()
      .post('/auth/logout')
      .set(bearer(ownerToken + 'x'))
      .send({ deviceToken: 'e2e-phone' })
      .expect(200);
    expect(await active()).toBe(1);
    await http()
      .post('/auth/logout')
      .set(bearer(token))
      .send({ deviceToken: 'e2e-phone' })
      .expect(200);
    expect(await active()).toBe(0);
  });

  it('hides places of a blocked owner and brings them back on unblock', async () => {
    const id = await seedLocation('Blocked owner');
    const other = await seedLocation('Blocked owner related');
    await http()
      .post(`/locations/${id}/toggle-favourite`)
      .set(bearer(customerToken))
      .expect(201);
    const setStatus = (status: number) =>
      http()
        .patch(`/admin/users/${ownerId}/status`)
        .set(bearer(adminToken))
        .send({ status })
        .expect(200);
    const visible = async () => {
      const stay = `locationId=${id}&bookingType=NIGHTLY&startDate=2030-07-01&endDate=2030-07-02`;
      const list = await http().get('/locations?page=1&limit=100').expect(200);
      const favourite = await http()
        .get('/locations?page=1&limit=100&isFavourite=true')
        .set(bearer(customerToken))
        .expect(200);
      return {
        listed: (list.body as { data: { id: number }[] }).data.some(
          (l) => l.id === id,
        ),
        favouriteActive: (
          favourite.body as { data: { id: number; isActive: boolean }[] }
        ).data.find((l) => l.id === id)?.isActive,
        detail: (await http().get(`/locations/${id}`)).status,
        related: (await http().get(`/locations/${id}/related`)).status,
        rooms: (await http().get(`/booking/available-rooms?${stay}`)).status,
        favouriteNew: (
          await http()
            .post(`/locations/${other}/toggle-favourite`)
            .set(bearer(customerToken))
        ).status,
        booking: (
          await http().post('/booking').set(bearer(customerToken)).send({
            locationId: id,
            roomNumber: 1,
            bookingType: 'NIGHTLY',
            startDate: '2030-07-01',
            endDate: '2030-07-02',
          })
        ).status,
      };
    };
    await setStatus(2);
    expect(await visible()).toEqual({
      listed: false,
      favouriteActive: false,
      detail: 404,
      related: 404,
      rooms: 404,
      favouriteNew: 404,
      booking: 404,
    });
    await setStatus(0);
    // Blocking ended the owner's sessions for good.
    await http().get('/users/me').set(bearer(ownerToken)).expect(401);
    const again = await http()
      .post('/auth/sign-in')
      .send({
        email: `e2e-review2-owner-${tag}@example.test`,
        password,
        audience: 'cms',
      })
      .expect(200);
    ownerToken = (again.body as { accessToken: string }).accessToken;
    expect(await visible()).toEqual({
      listed: true,
      favouriteActive: true,
      detail: 200,
      related: 200,
      rooms: 200,
      favouriteNew: 201,
      booking: 201,
    });
  });

  it('searches for the typed characters, not for wildcards', async () => {
    const id = await seedLocation('Giảm 50% cuối_tuần');
    await conn.query(
      "UPDATE tb_location_address SET normalFullAddress = '10 test st, ha noi'",
    );
    const found = async (keyword: string) => {
      const { body } = await http()
        .get(
          `/locations?page=1&limit=100&keyword=${encodeURIComponent(keyword)}`,
        )
        .expect(200);
      return (body as { data: { id: number }[] }).data.map((l) => l.id);
    };
    expect(await found('@@@')).toEqual([]);
    expect(await found('@,@')).toEqual([]);
    expect(await found('%')).toEqual([id]);
    expect(await found('i_t')).toEqual([id]);
    expect(await found('giam 50')).toEqual([id]);
    const users = await http()
      .get('/admin/users?search=%25')
      .set(bearer(adminToken))
      .expect(200);
    expect((users.body as { data: unknown[] }).data).toEqual([]);
  });

  it('lists places oldest first when asked to', async () => {
    for (const [path, token] of [
      ['/locations', customerToken],
      ['/admin/locations', adminToken],
    ]) {
      const { body } = await http()
        .get(path + '?page=1&limit=100&sortOrder=ASC')
        .set(bearer(token))
        .expect(200);
      const ids = (body as { data: { id: number }[] }).data.map((l) => l.id);
      expect(ids.length).toBeGreaterThan(1);
      expect(ids).toEqual([...ids].sort((a, b) => a - b));
    }
  });

  it('refuses bad location types and never stores a name or code twice', async () => {
    const admin = (method: 'post' | 'patch', path: string, body: object) =>
      http()[method](path).set(bearer(adminToken)).send(body);
    const type = { name: 'Lều', code: 'TENT', typeUnit: 'lều' };
    await admin('post', '/admin/location-types', {
      ...type,
      code: 'ABCDEFGHIJKLMNOP',
    }).expect(400);
    for (const field of ['name', 'code', 'typeUnit', 'canHaveMultiRoom'])
      await admin('patch', `/admin/location-types/${locationTypeId}`, {
        [field]: null,
      }).expect(400);

    await insert("INSERT INTO tb_service (name) VALUES ('Có sẵn')");
    const services = await Promise.all(
      Array.from({ length: 5 }, () =>
        admin('post', '/services', { name: 'Wifi hai lần' }).expect(201),
      ),
    );
    expect(
      new Set(services.map((r) => (r.body as { id: number }).id)).size,
    ).toBe(1);
    const types = await Promise.all(
      Array.from({ length: 5 }, () =>
        admin('post', '/admin/location-types', type),
      ),
    );
    expect(types.map((r) => r.status).sort()).toEqual([
      201, 409, 409, 409, 409,
    ]);
  });

  it('refuses stays longer than a year before doing any work', async () => {
    await http()
      .get(
        `/booking/available-rooms?locationId=${locationId}&bookingType=NIGHTLY&startDate=2031-01-01&endDate=9999-12-31`,
      )
      .expect(400);
    await http()
      .post('/booking')
      .set(bearer(customerToken))
      .send({
        locationId,
        roomNumber: 1,
        bookingType: 'NIGHTLY',
        startDate: '2031-01-01',
        endDate: '9999-12-31',
      })
      .expect(400);
  });

  it('keeps the first password when somebody else signs up with the email', async () => {
    const email = `e2e-review3-takeover-${tag}@example.test`;
    const signUp = (password: string) =>
      http().post('/auth/sign-up').send({
        email,
        password,
        fullName: 'E2E Takeover',
        phoneNumber: '0912345678',
      });
    const signInStatus = async (password: string) =>
      (
        await http()
          .post('/auth/sign-in')
          .send({ email, password, audience: 'client' })
      ).status;
    await signUp('Victim123').expect(201);
    await signUp('Attack123').expect(409);
    const [{ otp }] = await rows<{ otp: string }>(
      'SELECT otp FROM otp WHERE email = ? ORDER BY id DESC LIMIT 1',
      [email],
    );
    await http().post('/auth/verify-email').send({ email, otp }).expect(200);
    expect(await signInStatus('Attack123')).toBe(401);
    expect(await signInStatus('Victim123')).toBe(200);
  });

  it('cancels nothing without a code and caps the unpaid bookings', async () => {
    // Holds left by the tests above would count towards the cap.
    await conn.query(
      'UPDATE tb_booking SET status = 3 WHERE userId = ? AND status IN (0, 1)',
      [customerId],
    );
    const id = await seedLocation('Review3 holds');
    const book = (day: number) =>
      http()
        .post('/booking')
        .set(bearer(customerToken))
        .send({
          locationId: id,
          roomNumber: 1,
          bookingType: 'NIGHTLY',
          startDate: `2033-01-${day}`,
          endDate: `2033-01-${day + 1}`,
          note: 'Tầng cao',
        });
    // Parallel, because a count without the lock would let them all pass.
    const results = await Promise.all([10, 12, 14, 16, 18].map(book));
    expect(results.map((r) => r.status).sort()).toEqual([
      201, 201, 201, 409, 409,
    ]);
    await http()
      .post('/transactions/cancel-booking')
      .set(bearer(customerToken))
      .send({ reason: 'x' })
      .expect(400);
    const held = () =>
      rows<{ note: string }>(
        'SELECT note FROM tb_booking WHERE locationId = ? AND status = 0',
        [id],
      );
    expect(await held()).toHaveLength(3);
    // Holds that ran out no longer count, even before the timer cancels them.
    await conn.query(
      'UPDATE tb_booking SET holdExpiresAt = ? WHERE locationId = ?',
      [new Date(Date.now() - 2 * 86_400_000), id],
    );
    expect((await book(20)).status).toBe(201);
    await conn.query('DELETE FROM tb_booking WHERE locationId = ?', [id]);
  });

  // MySQL compares "a" and "á" as equal: the code went to the look-alike
  // address, and then changed the password of the real one.
  it('never takes a look-alike email for the account of somebody else', async () => {
    const victim = `e2e-review2-customer-${tag}@example.test`;
    for (const email of [
      victim.replace('review2', 'réview2'),
      victim.replace('example', 'éxample'),
    ]) {
      const send = (path: string, body: object) =>
        http()
          .post(path)
          .send({ email, ...body });
      for (const purpose of ['RESET', 'REG', 'OWN'])
        await send('/otp/send', { purpose }).expect(400);
      await send('/auth/sign-in', { password, audience: 'client' }).expect(400);
      expect(await app.get(AuthRepository).findByEmail(email)).toBeNull();
    }
    expect((await app.get(AuthRepository).findByEmail(victim))?.id).toBe(
      customerId,
    );
  });

  it('reads the times written by the database as the current time', async () => {
    const id = await insert(
      "INSERT INTO tb_notification (userId, title, message, type, eventKey) VALUES (?, 'x', 'x', 'GENERAL', 'clock')",
      [customerId],
    );
    const { body } = await http()
      .get('/notifications/me')
      .set(bearer(customerToken))
      .expect(200);
    const { createdAt } = (body as { id: number; createdAt: string }[]).find(
      (n) => n.id === id,
    )!;
    expect(Math.abs(Date.parse(createdAt) - Date.now())).toBeLessThan(60_000);
    const zones = await Promise.all(
      Array.from({ length: 5 }, () =>
        app
          .get(DataSource)
          .query<{ z: string }[]>('SELECT @@session.time_zone z, SLEEP(0.1)'),
      ),
    );
    expect(zones.map(([{ z }]) => z)).toEqual(Array(5).fill('+00:00'));
  });

  it('moves times stored in the server time zone to UTC once, and back', async () => {
    const written = new Date('2026-03-01T03:00:00Z');
    const hold = new Date('2026-03-01T03:10:00Z');
    const runner = app.get(DataSource).createQueryRunner();
    try {
      // As the previous version wrote them: UTC text in a +07:00 session.
      await runner.query("SET time_zone = '+07:00'");
      const [wrong, right] = await Promise.all([
        seedCompletedBooking(locationId),
        seedCompletedBooking(locationId),
      ]);
      const application = (
        (await runner.query(
          "INSERT INTO tb_owner_application (userId, businessName, businessAddress, status, reviewedAt, updatedAt) VALUES (?, 'x', 'x', 2, ?, '2026-03-02 00:00:00')",
          [customerId, written],
        )) as { insertId: number }
      ).insertId;
      await runner.query(
        'UPDATE tb_booking SET createdAt = ?, holdExpiresAt = ? WHERE id = ?',
        [written, hold, wrong],
      );
      await runner.query("SET time_zone = '+00:00'");
      await runner.query(
        'UPDATE tb_booking SET createdAt = ?, holdExpiresAt = ? WHERE id = ?',
        [written, hold, right],
      );
      const read = async () => {
        const [a] = (await runner.query(
          'SELECT reviewedAt, updatedAt FROM tb_owner_application WHERE id = ?',
          [application],
        )) as { reviewedAt: Date; updatedAt: Date }[];
        const b = (await runner.query(
          'SELECT createdAt FROM tb_booking WHERE id IN (?, ?) ORDER BY id = ? DESC',
          [wrong, right, wrong],
        )) as { createdAt: Date }[];
        return [a.reviewedAt, a.updatedAt, ...b.map((x) => x.createdAt)].map(
          (d) => d.toISOString().slice(0, 16),
        );
      };
      const before = [
        '2026-02-28T20:00',
        '2026-03-01T17:00',
        '2026-02-28T20:00',
        '2026-03-01T03:00',
      ];
      expect(await read()).toEqual(before);
      const migration = new StoreTimesInUtc1798416000000();
      // `conn` still follows the server, so it shows the real offset.
      const [{ m }] = await rows<{ m: number }>(
        'SELECT ROUND(TIMESTAMPDIFF(SECOND, UTC_TIMESTAMP(), NOW()) / 60) m',
      );
      expect(await migration.serverOffsetMinutes(runner)).toBe(Number(m));
      migration.serverOffsetMinutes = () => Promise.resolve(420);
      await migration.up(runner);
      const after = [
        '2026-03-01T03:00',
        '2026-03-01T17:00',
        '2026-03-01T03:00',
        '2026-03-01T03:00',
      ];
      expect(await read()).toEqual(after);
      // A server already on UTC has nothing to move.
      migration.serverOffsetMinutes = () => Promise.resolve(0);
      await migration.up(runner);
      expect(await read()).toEqual(after);
    } finally {
      await runner.release();
    }
  });

  it('never sells a night at the price of one hour', async () => {
    const res = await createLocation([image('hourly')], {
      price: 150000,
      priceUnit: 'VND/giờ',
      hourlyPrice: 150000,
      nightlyPrice: undefined,
    }).expect(201);
    const stay = {
      locationId: (res.body as { id: number }).id,
      bookingType: 'NIGHTLY',
      startDate: '2034-01-10',
      endDate: '2034-01-11',
    };
    await http().get('/booking/available-rooms').query(stay).expect(400);
    await http()
      .post('/booking')
      .set(bearer(customerToken))
      .send({ ...stay, roomNumber: 1 })
      .expect(400);
    await http()
      .get('/booking/available-rooms')
      .query({
        locationId: stay.locationId,
        bookingType: 'HOURLY',
        startTime: '2034-01-10T07:00:00Z',
        endTime: '2034-01-10T09:00:00Z',
      })
      .expect(200);
  });

  describe('an account whose email was never confirmed', () => {
    const profile = { fullName: 'E2E Half', phoneNumber: '0912345678' };
    const signUp = async (label: string) => {
      const email = `e2e-review8-${label}-${tag}@example.test`;
      await http()
        .post('/auth/sign-up')
        .send({ ...profile, email, password: 'Stranger1' })
        .expect(201);
      return email;
    };
    const mailedCode = async (email: string, purpose: string) => {
      await http().post('/otp/send').send({ email, purpose }).expect(200);
      const [{ otp }] = await rows<{ otp: string }>(
        'SELECT otp FROM otp WHERE email = ? AND purpose = ? ORDER BY id DESC LIMIT 1',
        [email, purpose],
      );
      return otp;
    };
    const passwordIs = async (email: string, secret: string) => {
      const [user] = await rows<{ password: string }>(
        'SELECT password FROM tb_user_default WHERE email = ?',
        [email],
      );
      return bcrypt.compare(secret, user.password);
    };
    // Not over HTTP: this whole file shares one sign-in limit.
    const signIn = (email: string, secret: string) =>
      app.get(AuthService).signIn({ email, password: secret });

    it('can become an owner application with a mailed code only', async () => {
      const email = await signUp('owner');
      const apply = (otp: string) =>
        http().post('/auth/owner-register').send({
          fullName: 'E2E Owner',
          phoneNumber: '0987654321',
          email,
          password: 'Realowner1',
          businessName: 'E2E',
          businessAddress: '1 Test',
          otp,
        });
      const code = await mailedCode(email, 'OWN');
      await apply(code === '111111' ? '222222' : '111111').expect(400);
      expect(await passwordIs(email, 'Stranger1')).toBe(true);
      await apply(code).expect(201);
      await signIn(email, 'Realowner1');
      expect(
        await rows(
          `SELECT u.userRole, u.ownerRequestStatus, p.fullName, p.phoneNumber,
             (SELECT COUNT(*) FROM tb_owner_application a WHERE a.userId = u.id) AS applications
           FROM tb_user_default u JOIN tb_user_profile p ON p.id = u.userProfileId
           WHERE u.email = ?`,
          [email],
        ),
      ).toEqual([
        {
          userRole: UserRole.USER,
          ownerRequestStatus: OwnerRequestStatus.PENDING,
          fullName: 'E2E Owner',
          phoneNumber: '0987654321',
          applications: 1,
        },
      ]);
    });

    it('can sign in after a password reset', async () => {
      const email = await signUp('reset');
      const otp = await mailedCode(email, 'RESET');
      const { body } = await http()
        .post('/otp/verify')
        .send({ email, otp, purpose: 'RESET' })
        .expect(200);
      await http()
        .post('/auth/reset-password')
        .send({
          resetToken: (body as { resetToken: string }).resetToken,
          password: 'Mailbox12',
        })
        .expect(200);
      await signIn(email, 'Mailbox12');
    });
  });

  it('shows the calendar of the month it is asked for', async () => {
    const id = await seedCompletedBooking(locationId);
    await conn.query(
      "UPDATE tb_booking SET startDate = '2035-03-20', endDate = '2035-03-21' WHERE id = ?",
      [id],
    );
    const { body } = await http()
      .get('/owner/calendar')
      .query({ fromDate: '2035-03-01' })
      .set(bearer(ownerToken))
      .expect(200);
    expect(body).toMatchObject({ toDate: '2035-03-31', bookings: [{ id }] });
  });

  it('answers 400 for days that do not exist and for a cleared name', async () => {
    for (const path of ['/owner/bookings', '/owner/calendar'])
      for (const day of ['2026-02-30', '2026-W05', '2026-12-01T10:00:00Z'])
        await http()
          .get(path)
          .query({ fromDate: day, toDate: day })
          .set(bearer(ownerToken))
          .expect(400);
    await http()
      .patch('/users/me')
      .set(bearer(ownerToken))
      .send({ fullName: null, phoneNumber: null })
      .expect(400);
  });

  it('signs in with exactly the password that was set, spaces included', async () => {
    // The whole suite shares one address, so these sign-ins are not counted.
    const counter = jest
      .spyOn(app.get<ThrottlerStorage>(ThrottlerStorage), 'increment')
      .mockResolvedValue({
        totalHits: 1,
        timeToExpire: 60,
        isBlocked: false,
        timeToBlockExpire: 0,
      });
    const email = `spaces-${tag}@example.com`;
    await conn.query(
      'INSERT INTO tb_user_profile (fullName, phoneNumber) VALUES (?, ?)',
      ['Spaces', '0900000009'],
    );
    await conn.query(
      `INSERT INTO tb_user_default
         (email, password, userRole, status, isEmailVerified, isApplyingForOwner,
          ownerRequestStatus, userProfileId)
       VALUES (?, ?, 2, 0, 1, 0, 0, LAST_INSERT_ID())`,
      [email, await bcrypt.hash('Before12 ', 4)],
    );
    const login = (typed: string) =>
      http().post('/auth/sign-in').send({ email, password: typed });
    const { body } = await login('Before12 ').expect(200);
    await http()
      .post('/users/me/change-password')
      .set(bearer((body as { accessToken: string }).accessToken))
      .send({ currentPassword: 'Before12 ', newPassword: ' After123 ' })
      .expect(200);
    await login(' After123 ').expect(200);
    await login('After123').expect(401);
    counter.mockRestore();
  });

  // TiDB creates text columns as utf8mb4_bin, which tells "A" from "a".
  it('ignores letter case on a database with case-sensitive columns', async () => {
    const lowercase = await new DataSource({
      type: 'mysql',
      host: '127.0.0.1',
      port: 3306,
      username: process.env.DB_USERNAME,
      password: process.env.DB_PASSWORD,
      database: schema,
      synchronize: false,
      migrations: [
        'dist/migrations/*lowercase-user-email.js',
        'dist/migrations/*booking-closure.js',
        'dist/migrations/*store-times-in-utc.js',
      ],
    }).initialize();
    try {
      await lowercase.undoLastMigration(); // store-times-in-utc
      await lowercase.undoLastMigration(); // booking-closure
      await lowercase.undoLastMigration();
      await conn.query(
        'ALTER TABLE tb_user_default MODIFY email varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL',
      );
      await conn.query(
        'ALTER TABLE tb_location MODIFY name varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL',
      );
      const email = `e2e-review2-case-${tag}@example.test`;
      const mixed = email.replace('e2e', 'E2E');
      const copy = (address: string) =>
        insert(
          'INSERT INTO tb_user_default (email, password, userRole, status, isEmailVerified, userProfileId) SELECT ?, password, userRole, status, isEmailVerified, userProfileId FROM tb_user_default WHERE id = ?',
          [address, customerId],
        );
      const id = await copy(mixed);
      const twin = await copy(email);
      await expect(lowercase.runMigrations()).rejects.toThrow(
        `[${id},${twin}]`,
      );
      await conn.query('DELETE FROM tb_user_default WHERE id = ?', [twin]);
      await lowercase.runMigrations();
      expect(
        await rows('SELECT email FROM tb_user_default WHERE id = ?', [id]),
      ).toEqual([{ email }]);

      await http()
        .post('/auth/sign-in')
        .send({ email: mixed, password, audience: 'client' })
        .expect(200);
      const users = await http()
        .get(`/admin/users?search=${encodeURIComponent(mixed)}`)
        .set(bearer(adminToken))
        .expect(200);
      expect(JSON.stringify(users.body)).toContain(email);
      const place = await seedLocation('Căn Hộ Review Hoa Sữa');
      const found = await http()
        .get(
          `/locations?page=1&limit=100&keyword=${encodeURIComponent('hoa sua')}`,
        )
        .expect(200);
      expect(
        (found.body as { data: { id: number }[] }).data.map((l) => l.id),
      ).toContain(place);
    } finally {
      await lowercase.destroy();
    }
  });

  // Last on purpose: it takes the unique index away for a moment.
  it('refuses to make email unique while accounts share one, and changes nothing', async () => {
    const ds = await new DataSource({
      type: 'mysql',
      host: '127.0.0.1',
      port: 3306,
      username: process.env.DB_USERNAME,
      password: process.env.DB_PASSWORD,
      database: schema,
      synchronize: false,
      // Everything from the tested migration on, so undo can reach it.
      migrations: [
        'dist/migrations/*unique-user-email.js',
        'dist/migrations/*booking-closure.js',
        'dist/migrations/*store-times-in-utc.js',
        'dist/migrations/*bank-transfer.js',
        'dist/migrations/*lowercase-user-email.js',
      ],
    }).initialize();
    const indexes = async () =>
      (
        await rows(
          "SELECT DISTINCT index_name FROM information_schema.statistics WHERE table_schema = ? AND index_name IN ('UQ_USER_EMAIL', 'IDX_LOCATION_MEDIA_LOCATION_ORDER')",
          [schema],
        )
      ).length;
    try {
      expect(await indexes()).toBe(2);
      await ds.undoLastMigration(); // store-times-in-utc
      await ds.undoLastMigration(); // booking-closure
      await ds.undoLastMigration(); // lowercase-user-email
      await ds.undoLastMigration(); // bank-transfer
      await ds.undoLastMigration();
      expect(await indexes()).toBe(0);
      const twin = await insert(
        'INSERT INTO tb_user_default (email, password, userRole, status, isEmailVerified, userProfileId) SELECT email, password, userRole, status, isEmailVerified, userProfileId FROM tb_user_default WHERE id = ?',
        [customerId],
      );
      await expect(ds.runMigrations()).rejects.toThrow(
        `[${customerId},${twin}]`,
      );
      expect(await indexes()).toBe(0);
      await conn.query('DELETE FROM tb_user_default WHERE id = ?', [twin]);
      await ds.runMigrations();
      expect(await indexes()).toBe(2);
    } finally {
      await ds.destroy();
    }
  });
});
