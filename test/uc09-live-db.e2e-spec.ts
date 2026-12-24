jest.mock('nanoid', () => ({
  customAlphabet: () => () => 'UC09LIVE01',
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
import { UserStatus } from '@/assets/enum/user.enum';

const describeLive = process.env.LIVE_E2E === '1' ? describe : describe.skip;

describeLive('UC-09 live MySQL admin users & owner application review', () => {
  const tag = randomUUID().replaceAll('-', '');
  const schema = `uc09_be_e2e_${tag}`;
  const password = `E2e-${randomUUID()}`;
  let conn: Connection;
  let app: INestApplication;
  let adminToken = '';
  let adminId = 0;
  let applicantId = 0;
  let userId = 0;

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
    const seedUser = async (label: string, role: number, ownerReq = 0) => {
      const email = `e2e-uc09-${label}-${tag}@example.test`;
      const [p] = (await conn.execute(
        'INSERT INTO tb_user_profile (fullName, phoneNumber) VALUES (?, ?)',
        [`E2E ${label}`, '0912345678'],
      )) as [{ insertId: number }, unknown];
      const [u] = (await conn.execute(
        'INSERT INTO tb_user_default (email, password, userRole, status, isEmailVerified, ownerRequestStatus, userProfileId) VALUES (?, ?, ?, 0, 1, ?, ?)',
        [email, hash, role, ownerReq, p.insertId],
      )) as [{ insertId: number }, unknown];
      return { id: u.insertId, email };
    };

    const admin = await seedUser('admin', 0);
    const applicant = await seedUser('applicant', 2, 1);
    const user = await seedUser('user', 2, 0);
    adminId = admin.id;
    applicantId = applicant.id;
    userId = user.id;

    await conn.execute(
      `INSERT INTO tb_owner_application (userId, businessName, businessAddress, status)
       VALUES (?, 'UC09 Homestay', '10 Test Rd', 'PENDING')`,
      [applicantId],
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

    const res = await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email: admin.email, password, audience: 'cms' })
      .expect(200);
    adminToken = (res.body as { accessToken: string }).accessToken;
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

  it('lists users, blocks user with self-lock guard, shows application details, and enforces rejectReason', async () => {
    const usersRes = await request(app.getHttpServer())
      .get('/admin/users?role=2')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(
      (usersRes.body as { data: unknown[] }).data.length,
    ).toBeGreaterThanOrEqual(2);

    // Self-lock guard -> 400
    await request(app.getHttpServer())
      .patch(`/admin/users/${adminId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: UserStatus.BLOCKED, reason: 'Violation' })
      .expect(400)
      .expect((res) =>
        expect(res.body).toMatchObject({ code: 'USER_CANNOT_CHANGE_SELF' }),
      );

    // Block target user -> 200
    await request(app.getHttpServer())
      .patch(`/admin/users/${userId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: UserStatus.BLOCKED, reason: 'Violation' })
      .expect(200);

    // GET /admin/owners includes application details
    const ownersRes = await request(app.getHttpServer())
      .get('/admin/owners?status=pending')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const found = (
      ownersRes.body as {
        data: Array<{ id: number; application?: { businessName: string } }>;
      }
    ).data.find((o) => o.id === applicantId);
    expect(found?.application?.businessName).toBe('UC09 Homestay');

    // Reject without rejectReason -> 400
    await request(app.getHttpServer())
      .patch(`/admin/owners/${applicantId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'rejected' })
      .expect(400);

    // Reject with rejectReason -> 200 & persisted
    const rejRes = await request(app.getHttpServer())
      .patch(`/admin/owners/${applicantId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'rejected', rejectReason: 'Incomplete documents' })
      .expect(200);
    expect(
      (rejRes.body as { application?: { rejectReason: string } }).application
        ?.rejectReason,
    ).toBe('Incomplete documents');
  });
});
