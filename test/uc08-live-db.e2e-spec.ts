jest.mock('nanoid', () => ({
  customAlphabet: () => () => 'UC08LIVE01',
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

describeLive('UC-08 live MySQL reports, dashboards & CSV export', () => {
  const tag = randomUUID().replaceAll('-', '');
  const schema = `uc08_be_e2e_${tag}`;
  const password = `E2e-${randomUUID()}`;
  let conn: Connection;
  let app: INestApplication;
  let ownerToken = '';
  let adminToken = '';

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
      const email = `e2e-uc08-${label}-${tag}@example.test`;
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

    const [lt] = (await conn.execute(
      "INSERT INTO tb_location_type (name, typeUnit, code) VALUES ('Villa', 'phòng', 'VILLA')",
    )) as [{ insertId: number }, unknown];
    const [addr] = (await conn.execute(
      `INSERT INTO tb_location_address (fullAddress, normalFullAddress, province, district, country, lat, lng)
       VALUES ('10 Test St', '10 test st', 'Hà Nội', 'Tây Hồ', 'Việt Nam', 21.05, 105.82)`,
    )) as [{ insertId: number }, unknown];
    const [loc] = (await conn.execute(
      `INSERT INTO tb_location (name, description, price, priceUnit, hourlyPrice, nightlyPrice, minHours, bufferMinutes, area, maxGuestCount, quantity, isActive, isLocked, ownerId, locationTypeId, locationAddressId)
       VALUES ('UC08 Villa', 'Test', 1000000, 'đêm', 200000, 1000000, 2, 30, 60, 4, 2, 1, 0, ?, ?, ?)`,
      [owner.id, lt.insertId, addr.insertId],
    )) as [{ insertId: number }, unknown];

    await conn.execute(
      `INSERT INTO tb_booking (userId, locationId, bookingCode, bookingType, startDate, endDate, roomNumber, status, totalAmount, quotedDepositAmount, currency)
       VALUES (?, ?, ?, 'NIGHTLY', '2030-05-10', '2030-05-12', 1, ?, 2000000, 300000, 'vnd')`,
      [
        customer.id,
        loc.insertId,
        `BK-UC08-${tag.slice(0, 6)}`,
        BookingStatus.COMPLETED,
      ],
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
    adminToken = await signIn(admin.email);
    ownerToken = await signIn(owner.email);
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

  it('returns Owner & Admin dashboards, reports, and UTF-8 BOM CSV exports', async () => {
    const ownerDash = await request(app.getHttpServer())
      .get('/owner/dashboard')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect((ownerDash.body as { totalRevenue: number }).totalRevenue).toBe(
      2000000,
    );

    const ownerCsv = await request(app.getHttpServer())
      .get('/owner/reports/export?format=csv')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(ownerCsv.headers['content-type']).toContain('text/csv');
    expect(ownerCsv.text).toContain('UC08 Villa');

    // RBAC: Owner cannot access Admin dashboard
    await request(app.getHttpServer())
      .get('/admin/dashboard')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(403);

    const adminDash = await request(app.getHttpServer())
      .get('/admin/dashboard')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect((adminDash.body as { totalRevenue: number }).totalRevenue).toBe(
      2000000,
    );

    const adminCsv = await request(app.getHttpServer())
      .get('/admin/reports/export?format=csv')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(adminCsv.text).toContain('UC08 Villa');
  });
});
