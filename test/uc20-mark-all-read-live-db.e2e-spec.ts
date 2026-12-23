jest.mock('nanoid', () => ({ customAlphabet: () => () => 'UC20' }));

import { randomUUID } from 'node:crypto';
import * as dotenv from 'dotenv';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { createConnection, type Connection } from 'mysql2/promise';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { initializeTransactionalContext } from 'typeorm-transactional';
import { BankTransferScheduler } from '@/services/bank-transfer.scheduler';
import { BookingExpirationScheduler } from '@/services/booking-expiration.scheduler';
import { MailService } from '@/services/mail.service';

const describeLive = process.env.LIVE_E2E === '1' ? describe : describe.skip;

type Audience = 'client' | 'cms';
interface Row {
  id: number;
  title: string;
  isRead: number;
  updatedAt: Date;
}

describeLive('020 mark every notification as read (live MySQL)', () => {
  const tag = randomUUID().replaceAll('-', '');
  const schema = `uc20_be_e2e_${tag}`;
  // Marking changes updatedAt, so a row left alone keeps this one.
  const before = new Date('2026-01-01T00:00:00Z');
  let conn: Connection;
  let ds: DataSource;
  let app: INestApplication;
  let jwt: JwtService;
  let ownerId = 0;
  let otherId = 0;

  const insert = async (table: string, row: object) => {
    const [result] = await conn.query(`INSERT INTO ${table} SET ?`, [row]);
    return (result as { insertId: number }).insertId;
  };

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
      timezone: 'Z',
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
    ds = await new DataSource({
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

    const seedUser = async (label: string, userRole: number) =>
      insert('tb_user_default', {
        email: `e2e-uc20-${label}-${tag}@example.test`,
        password: 'x',
        userRole,
        status: 0,
        isEmailVerified: 1,
        userProfileId: await insert('tb_user_profile', {
          fullName: `E2E ${label}`,
          phoneNumber: '0912345678',
        }),
      });
    ownerId = await seedUser('owner', 1);
    otherId = await seedUser('other', 1);

    initializeTransactionalContext();
    /* eslint-disable @typescript-eslint/no-require-imports */
    const { AppModule } =
      require('@/app.module') as typeof import('@/app.module');
    /* eslint-enable @typescript-eslint/no-require-imports */
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailService)
      .useValue({ sendMail: jest.fn() })
      .overrideProvider(BankTransferScheduler)
      .useValue({})
      .overrideProvider(BookingExpirationScheduler)
      .useValue({})
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ transform: true, whitelist: true }),
    );
    await app.listen(0, '127.0.0.1');
    jwt = app.get(JwtService, { strict: false });
  }, 60_000);

  afterAll(async () => {
    try {
      await app?.close();
      await ds?.destroy();
    } finally {
      try {
        await conn?.query(`DROP DATABASE IF EXISTS ${schema}`);
      } finally {
        await conn?.end();
      }
    }
  });

  beforeEach(async () => {
    await conn.query('DELETE FROM tb_notification');
  });

  const add = (
    userId: number,
    title: string,
    audience: Audience | null,
    extra: object = {},
  ) =>
    insert('tb_notification', {
      userId,
      title,
      message: 'x',
      audience,
      createdAt: before,
      updatedAt: before,
      ...extra,
    });
  const all = async () =>
    (await conn.query('SELECT * FROM tb_notification ORDER BY id'))[0] as Row[];
  const call = (method: 'get' | 'patch', url: string, aud: Audience) =>
    request(app.getHttpServer())
      [method](url)
      .set(
        'Authorization',
        `Bearer ${jwt.sign({ sub: ownerId, aud, jti: randomUUID(), tokenType: 'access' })}`,
      );
  const markAll = (aud: Audience) =>
    call('patch', '/notifications/read-all', aud);
  const unread = async (aud: Audience) =>
    (
      (await call('get', '/notifications/me?includeUnreadCount=true', aud))
        .body as { unreadCount: number }
    ).unreadCount;

  it('reaches a thousand at once, is safe to repeat, and leaves new ones unread', async () => {
    await conn.query(
      'INSERT INTO tb_notification (userId, title, message, audience) VALUES ?',
      [Array.from({ length: 1000 }, () => [ownerId, 'bulk', 'x', 'client'])],
    );
    expect(await unread('client')).toBe(1000);

    const start = Date.now();
    await markAll('client').expect(200, { updated: 1000 });
    expect(Date.now() - start).toBeLessThan(1000);
    expect(await unread('client')).toBe(0);
    await markAll('client').expect(200, { updated: 0 });

    await add(ownerId, 'new', 'client');
    expect(await unread('client')).toBe(1);
  });

  it.each([
    ['client', ['mine', 'shared']],
    ['cms', ['manage', 'shared']],
  ] as const)(
    'from %s changes only %j, and only their read state',
    async (aud, expected) => {
      await add(ownerId, 'mine', 'client');
      await add(ownerId, 'manage', 'cms');
      await add(ownerId, 'shared', null);
      await add(ownerId, 'read', aud, { isRead: 1 });
      await add(ownerId, 'deleted', aud, { deletedAt: before });
      await add(otherId, 'theirs', aud);
      await add(otherId, 'their shared', null);
      const old = await all();

      await request(app.getHttpServer())
        .patch('/notifications/read-all')
        .expect(401);
      expect(await all()).toEqual(old);

      await markAll(aud).expect(200, { updated: 2 });
      const now = await all();
      expect(
        now
          .filter((row, i) => row.isRead !== old[i].isRead)
          .map((r) => r.title),
      ).toEqual(expected);
      expect(now).toEqual(
        old.map((row, i) =>
          (expected as readonly string[]).includes(row.title)
            ? { ...row, isRead: 1, updatedAt: now[i].updatedAt }
            : row,
        ),
      );
      expect(await unread(aud)).toBe(0);
      expect(await unread(aud === 'client' ? 'cms' : 'client')).toBe(1);
    },
  );
});
