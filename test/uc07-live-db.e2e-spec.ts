jest.mock('nanoid', () => ({
  customAlphabet: () => () =>
    'U7' + Math.random().toString(36).slice(2, 10).toUpperCase(),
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
  let customerToken = '';
  let customerId = 0;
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
    customerId = customer.id;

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

    const signIn = async (email: string, audience = 'cms') => {
      const res = await request(app.getHttpServer())
        .post('/auth/sign-in')
        .send({ email, password, audience })
        .expect(200);
      return (res.body as { accessToken: string }).accessToken;
    };
    ownerToken = await signIn(owner.email);
    otherOwnerToken = await signIn(otherOwner.email);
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

  const patch = (id: number, body: object, token = ownerToken) =>
    request(app.getHttpServer())
      .patch(`/owner/location/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send(body);
  const seedLocation = async (name: string, quantity: number) => {
    // Reuses the address row of the first location on purpose.
    const [row] = (await conn.execute(
      `INSERT INTO tb_location (name, description, price, priceUnit, hourlyPrice, nightlyPrice, minHours, bufferMinutes, area, maxGuestCount, quantity, isActive, isLocked, ownerId, locationTypeId, locationAddressId)
       SELECT ?, description, price, priceUnit, hourlyPrice, nightlyPrice, minHours, bufferMinutes, area, maxGuestCount, ?, 1, 0, ownerId, locationTypeId, locationAddressId
       FROM tb_location WHERE id = ?`,
      [name, quantity, locationId],
    )) as [{ insertId: number }, unknown];
    return row.insertId;
  };
  const seedStay = (id: number, from: string, to: string) =>
    conn.execute(
      `INSERT INTO tb_booking (userId, locationId, bookingCode, bookingType, startDate, endDate, roomNumber, status, totalAmount, quotedDepositAmount, currency)
       VALUES (?, ?, ?, 'NIGHTLY', ?, ?, 1, ?, 1000000, 150000, 'vnd')`,
      [
        customerId,
        id,
        `BK07-${id}-${from}-${to}`.slice(0, 32),
        from,
        to,
        BookingStatus.CONFIRMED,
      ],
    );
  type ListRow = {
    id: number;
    name: string;
    quantity: number;
    hourlyPrice: number;
    nightlyPrice: number;
    minHours: number;
    bufferMinutes: number;
    address: Record<string, string>;
  };
  const listed = async (id: number) => {
    const res = await request(app.getHttpServer())
      .get('/owner/location?page=1&limit=50')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    return (res.body as { data: ListRow[] }).data.find((l) => l.id === id)!;
  };

  it('round-trips the list into an edit without losing fields', async () => {
    const id = await seedLocation('UC07 Round trip', 5);
    const row = await listed(id);
    expect(row).toMatchObject({
      quantity: 5,
      hourlyPrice: 200000,
      nightlyPrice: 1000000,
      minHours: 2,
      bufferMinutes: 30,
      address: { province: 'Hà Nội', district: 'Tây Hồ', country: 'Việt Nam' },
    });
    const { address, quantity, hourlyPrice, nightlyPrice, ...rest } = row;
    const edit = {
      name: rest.name,
      price: 1200000,
      quantity,
      hourlyPrice,
      nightlyPrice,
      minHours: rest.minHours,
      bufferMinutes: rest.bufferMinutes,
    };
    await patch(id, { ...edit, address }).expect(200);
    // A CMS tab opened before the upgrade sends these three as "".
    await patch(id, {
      ...edit,
      address: { ...address, province: '', district: '', country: '' },
    }).expect(200);
    // The shared address row was split, so only its id may differ.
    expect(await listed(id)).toMatchObject({
      ...edit,
      address: { ...address, id: expect.any(Number) as number },
    });
  });

  it('moves the address atomically and search follows', async () => {
    const id = await seedLocation('UC07 Moving', 2);
    const address = {
      fullAddress: '99 Đường Biển Xanh, Đà Nẵng',
      province: 'Đà Nẵng',
      district: 'Sơn Trà',
      country: 'Việt Nam',
      lat: 16.07,
      lng: 108.24,
    };
    await patch(id, { address: { ...address, province: '' } }).expect(400);
    await patch(id, { address: { ...address, lat: 123 } }).expect(400);
    await patch(id, { address }, otherOwnerToken).expect(403);
    await patch(id, {
      name: 'UC07 Half saved',
      address,
      services: [{ serviceId: 99999, isFree: true }],
    }).expect(400);
    expect(await listed(id)).toMatchObject({
      name: 'UC07 Moving',
      address: { fullAddress: '10 Test St' },
    });

    await patch(id, { address }).expect(200);
    const search = async (query: string) => {
      const res = await request(app.getHttpServer())
        .get(`/locations?page=1&limit=50&${query}`)
        .expect(200);
      return (res.body as { data: { id: number }[] }).data.map((l) => l.id);
    };
    expect(await search('keyword=duong%20bien%20xanh')).toEqual([id]);
    expect(await search('lat=16.07&lng=108.24&radiusKm=2')).toEqual([id]);
    // Locations sharing the old address row did not move with it.
    expect((await listed(locationId)).address.fullAddress).toBe('10 Test St');
  });

  it('limits the room count by simultaneous stays only', async () => {
    const apart = await seedLocation('UC07 Apart', 2);
    await seedStay(apart, '2030-07-01', '2030-07-02');
    await seedStay(apart, '2030-07-05', '2030-07-06');
    await patch(apart, { quantity: 1 }).expect(200);

    const overlap = await seedLocation('UC07 Overlap', 3);
    await seedStay(overlap, '2030-07-01', '2030-07-04');
    await seedStay(overlap, '2030-07-03', '2030-07-06');
    const refused = await patch(overlap, { quantity: 1 }).expect(409);
    expect((refused.body as { message: string }).message).toContain('dưới 2');
    await patch(overlap, { quantity: 2 }).expect(200);
  });

  it('never ends with fewer rooms than a booking made at the same time', async () => {
    const id = await seedLocation('UC07 Race', 2);
    for (let round = 1; round <= 8; round++) {
      await conn.execute('UPDATE tb_location SET quantity = 2 WHERE id = ?', [
        id,
      ]);
      const [shrink, book] = await Promise.all([
        patch(id, { quantity: 1 }),
        request(app.getHttpServer())
          .post('/booking')
          .set('Authorization', `Bearer ${customerToken}`)
          .send({
            locationId: id,
            bookingType: 'NIGHTLY',
            startDate: `2031-0${round}-10`,
            endDate: `2031-0${round}-12`,
            roomNumber: 2,
          }),
      ]);
      // Whoever takes the location lock first wins; the other is refused.
      expect([
        [200, 400],
        [409, 201],
      ]).toContainEqual([shrink.status, book.status]);
      await conn.execute(
        'UPDATE tb_booking SET status = ? WHERE locationId = ?',
        [BookingStatus.CANCELLED, id],
      );
    }
  });
});
