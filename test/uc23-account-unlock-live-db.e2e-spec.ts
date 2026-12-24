jest.mock('nanoid', () => ({ customAlphabet: () => () => 'UC23000001' }));

import { randomUUID } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import * as dotenv from 'dotenv';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Test } from '@nestjs/testing';
import { createConnection, type Connection } from 'mysql2/promise';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { initializeTransactionalContext } from 'typeorm-transactional';
import { MailService } from '@/services/mail.service';
import { undoDownTo } from './undo-down-to';

const describeLive = process.env.LIVE_E2E === '1' ? describe : describe.skip;

interface UnlockRequest {
  id: number;
  message: string;
  status: string;
  rejectReason: string | null;
  createdAt: string;
  decidedAt: string | null;
}
interface Failure {
  statusCode: number;
  code: string;
  message: string;
  errors?: { field: string }[];
  lock?: {
    reason: string | null;
    lockedAt: string | null;
    unlockRequest: UnlockRequest | null;
  };
}
interface Queue {
  data: (UnlockRequest & { user: Record<string, unknown> })[];
  meta: Record<string, number>;
  pendingCount: number;
}
interface Account {
  id: number;
  email: string;
}

const [ACTIVE, INACTIVE, BLOCKED] = [0, 1, 2];
const REASON = 'Đăng nội dung sai sự thật';

describeLive('023 unlock requests of blocked accounts (live MySQL)', () => {
  const tag = randomUUID().replaceAll('-', '');
  const schema = `uc23_be_e2e_${tag}`;
  const password = `E2e-${randomUUID()}`;
  const sendMail = jest.fn<Promise<void>, [string, string, string]>();
  let hash = '';
  let conn: Connection;
  let ds: DataSource;
  let app: INestApplication;
  let admin: Account;
  let admin2: Account;
  let adminToken = '';
  let admin2Token = '';
  let users = 0;

  const insert = async (sql: string, values: unknown[] = []) => {
    const [result] = (await conn.query(sql, values)) as unknown as [
      { insertId: number },
      unknown,
    ];
    return result.insertId;
  };
  const rows = async (sql: string, values: unknown[] = []) => {
    const [result] = await conn.query(sql, values);
    return result as Record<string, unknown>[];
  };
  const http = (
    method: 'get' | 'post' | 'patch',
    path: string,
    token?: string,
    body?: object,
  ) => {
    const req = request(app.getHttpServer())[method](path);
    if (token) void req.set('Authorization', `Bearer ${token}`);
    return body ? req.send(body) : req;
  };

  const seedUser = async (
    label: string,
    role = 2,
    extra: Record<string, unknown> = {},
  ): Promise<Account> => {
    const profile = await insert(
      'INSERT INTO tb_user_profile (fullName, phoneNumber) VALUES (?, ?)',
      [`E2E ${label}`, `09870${String(++users).padStart(5, '0')}`],
    );
    const email = `e2e-uc23-${label}-${tag}@example.test`.toLowerCase();
    const id = await insert('INSERT INTO tb_user_default SET ?', [
      {
        email,
        password: hash,
        userRole: role,
        status: ACTIVE,
        isEmailVerified: 1,
        userProfileId: profile,
        ...extra,
      },
    ]);
    return { id, email };
  };
  const setStatus = (id: number, status: number, reason?: string) =>
    http('patch', `/admin/users/${id}/status`, adminToken, { status, reason });
  const seedBlocked = async (label: string, role = 2, reason = REASON) => {
    const user = await seedUser(label, role);
    await setStatus(user.id, BLOCKED, reason).expect(200);
    return user;
  };

  const signIn = ({ email }: Account, secret = password, audience = 'client') =>
    http('post', '/auth/sign-in', undefined, {
      email,
      password: secret,
      audience,
    });
  const tokenOf = async (user: Account, audience = 'client') =>
    (
      (await signIn(user, password, audience).expect(200)).body as {
        accessToken: string;
      }
    ).accessToken;
  const lockOf = async (user: Account) => {
    const body = (await signIn(user).expect(401)).body as Failure;
    expect(body.code).toBe('AUTH_ACCOUNT_BLOCKED');
    return body.lock;
  };

  const ask = (
    { email }: Account,
    message = 'Tôi đã gỡ nội dung',
    secret = password,
  ) =>
    http('post', '/auth/unlock-requests', undefined, {
      email,
      password: secret,
      message,
    });
  const asked = async (user: Account, message?: string) =>
    (await ask(user, message).expect(201)).body as UnlockRequest;
  const reject = (id: number, reason?: string, token = adminToken) =>
    http('patch', `/admin/account-unlock-requests/${id}/reject`, token, {
      reason,
    });
  const queue = async (query = '') =>
    (
      await http(
        'get',
        `/admin/account-unlock-requests${query}`,
        adminToken,
      ).expect(200)
    ).body as Queue;
  const requestsOf = (id: number) =>
    rows(
      'SELECT * FROM tb_account_unlock_request WHERE userId = ? ORDER BY id',
      [id],
    );
  const userRow = async (id: number) =>
    (await rows('SELECT * FROM tb_user_default WHERE id = ?', [id]))[0];
  const statusNotices = (id: number) =>
    rows(
      "SELECT * FROM tb_notification WHERE userId = ? AND eventKey LIKE 'user-status:%'",
      [id],
    );
  const mailsTo = ({ email }: Account) =>
    sendMail.mock.calls.filter(([to]) => to === email);
  const settle = () => new Promise((resolve) => setTimeout(resolve, 150));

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
    hash = await bcrypt.hash(password, 4);
    admin = await seedUser('admin', 0);
    admin2 = await seedUser('admin2', 0);

    initializeTransactionalContext();
    const { AppModule } =
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('@/app.module') as typeof import('@/app.module');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailService)
      .useValue({ sendMail })
      .compile();
    jest.spyOn(ThrottlerGuard.prototype, 'canActivate').mockResolvedValue(true);
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ transform: true, whitelist: true }),
    );
    await app.listen(0, '127.0.0.1');
    adminToken = await tokenOf(admin, 'cms');
    admin2Token = await tokenOf(admin2, 'cms');
  }, 60_000);

  beforeEach(() => sendMail.mockReset().mockResolvedValue());

  afterAll(async () => {
    jest.restoreAllMocks();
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

  describe('US1 knowing why', () => {
    it('tells the reason after the right password and ends old sessions', async () => {
      const user = await seedUser('why');
      const token = await tokenOf(user);
      await setStatus(user.id, BLOCKED, `  ${REASON}  `).expect(200);
      const lock = await lockOf(user);
      expect(lock).toEqual({
        reason: REASON,
        lockedAt: expect.any(String) as string,
        unlockRequest: null,
      });
      expect(
        Math.abs(Date.parse(String(lock?.lockedAt)) - Date.now()),
      ).toBeLessThan(60_000);
      await http('get', '/users/me', token).expect(401);
    });

    it('needs a reason to block, and never blocks oneself', async () => {
      const user = await seedUser('noreason');
      for (const reason of [undefined, '', '   ', 'x'.repeat(501)])
        await setStatus(user.id, BLOCKED, reason).expect(400);
      expect(await userRow(user.id)).toMatchObject({
        status: ACTIVE,
        tokenVersion: 0,
        lockReason: null,
      });
      const self = await setStatus(admin.id, BLOCKED, REASON).expect(400);
      expect((self.body as Failure).code).toBe('USER_CANNOT_CHANGE_SELF');
    });

    it('forgets the reason on unlock', async () => {
      const user = await seedBlocked('forget');
      await setStatus(user.id, ACTIVE).expect(200);
      await signIn(user).expect(200);
      expect(await userRow(user.id)).toMatchObject({
        lockReason: null,
        lockedAt: null,
      });
      await settle();
      expect(mailsTo(user)).toHaveLength(0);
    });

    it('changes nothing when the status stays the same', async () => {
      const user = await seedBlocked('same');
      const before = await userRow(user.id);
      await setStatus(user.id, BLOCKED, 'Lý do khác').expect(200);
      expect(await userRow(user.id)).toMatchObject({
        lockReason: REASON,
        lockedAt: before.lockedAt,
        tokenVersion: before.tokenVersion,
      });
      expect(await statusNotices(user.id)).toHaveLength(1);

      const active = await seedUser('sameactive');
      await setStatus(active.id, ACTIVE).expect(200);
      expect(await statusNotices(active.id)).toHaveLength(0);
    });

    it('keeps the new fields out of profiles and user lists', async () => {
      const user = await seedUser('leak');
      const me = await http('get', '/users/me', await tokenOf(user)).expect(
        200,
      );
      const list = await http(
        'get',
        `/admin/users?search=${encodeURIComponent(user.email)}`,
        adminToken,
      ).expect(200);
      expect(JSON.stringify([me.body, list.body])).not.toMatch(
        /lockReason|lockedAt/,
      );
    });
  });

  describe('US2 asking', () => {
    it('takes one request, tells every admin and gives no session', async () => {
      const user = await seedBlocked('ask', 1);
      const res = await ask(user, '  Xin mở khóa  ').expect(201);
      expect(res.body).toEqual({
        id: expect.any(Number) as number,
        message: 'Xin mở khóa',
        status: 'PENDING',
        rejectReason: null,
        createdAt: expect.any(String) as string,
        decidedAt: null,
      });
      const { id } = res.body as UnlockRequest;
      const notices = await rows(
        "SELECT * FROM tb_notification WHERE type = 'ACCOUNT_UNLOCK_REQUESTED' AND eventKey = ?",
        [`account-unlock-request:${id}:created`],
      );
      expect(notices.map((n) => n.userId).sort()).toEqual(
        [admin.id, admin2.id].sort(),
      );
      expect(new Set(notices.map((n) => n.audience))).toEqual(new Set(['cms']));

      const again = await ask(user).expect(409);
      expect((again.body as Failure).code).toBe('UNLOCK_ALREADY_REQUESTED');
      expect((await lockOf(user))?.unlockRequest).toEqual(res.body);
    });

    it('answers wrong credentials the same for everyone', async () => {
      const blocked = await seedBlocked('wrong');
      const normal = await seedUser('wrongnormal');
      const nobody = { id: 0, email: `e2e-uc23-nobody-${tag}@example.test` };
      const answers: unknown[] = [];
      for (const user of [blocked, normal, nobody]) {
        answers.push((await signIn(user, 'Wrong-1234').expect(401)).body);
        answers.push((await ask(user, 'Xin', 'Wrong-1234').expect(401)).body);
      }
      for (const answer of answers) expect(answer).toEqual(answers[0]);
      expect(answers[0]).toMatchObject({ code: 'AUTH_INVALID_CREDENTIALS' });
      expect(answers[0]).not.toHaveProperty('lock');
    });

    it('refuses accounts that are not blocked and empty messages', async () => {
      const normal = await seedUser('normal');
      const res = await ask(normal).expect(409);
      expect((res.body as Failure).code).toBe('UNLOCK_ACCOUNT_NOT_LOCKED');
      const user = await seedBlocked('empty');
      for (const message of ['', '   ', 'x'.repeat(1001)])
        await ask(user, message).expect(400);
      expect(await requestsOf(user.id)).toHaveLength(0);
    });

    it('takes exactly one of ten at once', async () => {
      const user = await seedBlocked('race');
      const results = await Promise.all(
        Array.from({ length: 10 }, () => ask(user)),
      );
      expect(results.map((r) => r.status).sort()).toEqual([
        201,
        ...Array<number>(9).fill(409),
      ]);
      expect(await requestsOf(user.id)).toHaveLength(1);
    });

    it('still tells admins when a location request has the same number', async () => {
      const user = await seedBlocked('samekey');
      const [{ next }] = await rows(
        'SELECT COALESCE(MAX(id), 0) + 1 AS next FROM tb_account_unlock_request',
      );
      await insert('INSERT INTO tb_notification SET ?', [
        {
          userId: admin.id,
          type: 'LOCATION_UNLOCK_REQUESTED',
          eventKey: `unlock-request:${Number(next)}:created`,
          title: 'x',
          message: 'x',
        },
      ]);
      const { id } = await asked(user);
      expect(id).toBe(Number(next));
      expect(
        await rows(
          "SELECT id FROM tb_notification WHERE userId = ? AND type = 'ACCOUNT_UNLOCK_REQUESTED' AND eventKey LIKE ?",
          [admin.id, `%:${id}:created`],
        ),
      ).toHaveLength(1);
    });

    it('tells an unverified account nothing more than that it is blocked', async () => {
      const user = await seedUser('unverified', 2, { isEmailVerified: 0 });
      await setStatus(user.id, BLOCKED, REASON).expect(200);
      expect(await lockOf(user)).toBeUndefined();
      const res = await ask(user).expect(401);
      expect((res.body as Failure).code).toBe('AUTH_EMAIL_NOT_VERIFIED');
      expect(await requestsOf(user.id)).toHaveLength(0);
    });

    it('works for a blocked admin and with a password reset while blocked', async () => {
      const boss = await seedBlocked('boss', 0);
      await asked(boss);

      const user = await seedBlocked('reset');
      await http('post', '/otp/send', undefined, {
        email: user.email,
        purpose: 'RESET',
      }).expect((res) => expect(res.status).toBeLessThan(300));
      const otp = />\s*(\d{6})\s*</.exec(mailsTo(user)[0][2])?.[1];
      const verified = await http('post', '/otp/verify', undefined, {
        email: user.email,
        otp,
        purpose: 'RESET',
      }).expect((res) => expect(res.status).toBeLessThan(300));
      const { resetToken } = verified.body as { resetToken: string };
      await http('post', '/auth/reset-password', undefined, {
        resetToken,
        password: 'Fresh-Pass1',
      }).expect(200);
      expect(
        ((await signIn(user, 'Fresh-Pass1').expect(401)).body as Failure).code,
      ).toBe('AUTH_ACCOUNT_BLOCKED');
      await ask(user, 'Xin mở', 'Fresh-Pass1').expect(201);
    });
  });

  describe('US3 deciding', () => {
    it('lists the queue in order, searchable and paged', async () => {
      const first = await seedBlocked('QueueA', 1);
      const second = await seedBlocked('QueueB');
      const a = await asked(first, 'A');
      const b = await asked(second, 'B');
      const all = await queue('?status=PENDING&limit=50');
      const ids = all.data.map(({ id }) => id);
      expect(ids).toEqual([...ids].sort((x, y) => x - y));
      expect(all.pendingCount).toBe(all.meta.total);
      expect(all.data.find(({ id }) => id === a.id)).toEqual({
        ...a,
        user: {
          id: first.id,
          fullName: 'E2E QueueA',
          email: first.email,
          phoneNumber: expect.any(String) as string,
          userRole: 1,
          status: BLOCKED,
          lockReason: REASON,
          lockedAt: expect.any(String) as string,
        },
      });
      const byName = await queue('?search=queueb');
      expect(byName.data.map(({ id }) => id)).toEqual([b.id]);
      expect(byName.pendingCount).toBe(all.pendingCount);
      const byEmail = await queue(
        `?search=${encodeURIComponent(first.email)}&status=PENDING`,
      );
      expect(byEmail.data.map(({ id }) => id)).toEqual([a.id]);
      const page = await queue('?status=PENDING&page=2&limit=1');
      expect(page.data.map(({ id }) => id)).toEqual([ids[1]]);
      expect(page.meta).toMatchObject({ page: 2, limit: 1 });
    });

    it('is for admins on the CMS only', async () => {
      const customer = await seedUser('outsider');
      const owner = await seedUser('outowner', 1);
      const path = '/admin/account-unlock-requests';
      for (const token of [
        await tokenOf(customer),
        await tokenOf(owner, 'cms'),
      ]) {
        await http('get', path, token).expect(403);
        await reject(1, 'x', token).expect(403);
      }
      await http('get', path).expect(401);
    });

    it('rejects once, with a reason, and lets the user ask again', async () => {
      const user = await seedBlocked('reject');
      const { id } = await asked(user);
      for (const reason of [undefined, '  ', 'x'.repeat(501)])
        await reject(id, reason).expect(400);
      const res = await reject(id, 'Chưa <b>gỡ</b>').expect(200);
      expect(res.body).toMatchObject({
        id,
        status: 'REJECTED',
        rejectReason: 'Chưa <b>gỡ</b>',
        decidedAt: expect.any(String) as string,
      });
      const late = await reject(id, 'Khác', admin2Token).expect(409);
      expect((late.body as Failure).code).toBe('UNLOCK_ALREADY_DECIDED');
      await reject(999_999, 'x').expect(404);
      const [row] = await requestsOf(user.id);
      expect(row).toMatchObject({
        decidedBy: admin.id,
        rejectReason: 'Chưa <b>gỡ</b>',
      });
      expect((await lockOf(user))?.unlockRequest).toMatchObject({
        status: 'REJECTED',
        rejectReason: 'Chưa <b>gỡ</b>',
      });
      await settle();
      expect(mailsTo(user)).toHaveLength(1);
      expect(mailsTo(user)[0][2]).toContain('Chưa &lt;b&gt;gỡ&lt;/b&gt;');
      const next = await asked(user, 'Lần hai');
      expect((await lockOf(user))?.unlockRequest?.id).toBe(next.id);
    });

    it('accepts the request when the account is unlocked', async () => {
      const user = await seedBlocked('accept');
      const { id } = await asked(user);
      await setStatus(user.id, ACTIVE).expect(200);
      expect((await requestsOf(user.id))[0]).toMatchObject({
        id,
        status: 'APPROVED',
        decidedBy: admin.id,
        decidedAt: expect.any(Date) as Date,
      });
      await signIn(user).expect(200);
      await setStatus(user.id, ACTIVE).expect(200);
      await settle();
      expect(mailsTo(user)).toHaveLength(1);
      expect(await statusNotices(user.id)).toHaveLength(2);

      await setStatus(user.id, BLOCKED, 'Lần hai').expect(200);
      expect(await lockOf(user)).toMatchObject({
        reason: 'Lần hai',
        unlockRequest: null,
      });
    });

    it('never leaves a waiting request on an unlocked account', async () => {
      for (let i = 0; i < 5; i++) {
        const user = await seedBlocked(`cross${i}`);
        const [sent] = await Promise.all([
          ask(user),
          setStatus(user.id, ACTIVE).expect(200),
        ]);
        expect([201, 409]).toContain(sent.status);
        expect(
          (await requestsOf(user.id)).filter((r) => r.status === 'PENDING'),
        ).toHaveLength(0);
      }
    });

    it('writes one result when one admin unlocks and another rejects', async () => {
      for (let i = 0; i < 5; i++) {
        const user = await seedBlocked(`duel${i}`);
        const { id } = await asked(user);
        const [refused] = await Promise.all([
          reject(id, 'Không', admin2Token),
          setStatus(user.id, ACTIVE).expect(200),
        ]);
        const [row] = await requestsOf(user.id);
        expect(row.status).toBe(
          refused.status === 200 ? 'REJECTED' : 'APPROVED',
        );
        await settle();
        expect(mailsTo(user)).toHaveLength(1);
      }
    });

    it('keeps the result when the email fails', async () => {
      sendMail.mockRejectedValue(new Error('smtp down'));
      const user = await seedBlocked('smtp');
      const { id } = await asked(user);
      await reject(id, 'Chưa').expect(200);
      await asked(user, 'Lần hai');
      await setStatus(user.id, ACTIVE).expect(200);
      expect((await requestsOf(user.id)).map((r) => r.status)).toEqual([
        'REJECTED',
        'APPROVED',
      ]);
      await settle();
      expect(mailsTo(user)).toHaveLength(2);
    });

    it('closes the request when the account is deactivated', async () => {
      const user = await seedBlocked('inactive');
      await asked(user);
      await setStatus(user.id, INACTIVE).expect(200);
      expect((await requestsOf(user.id))[0]).toMatchObject({
        status: 'REJECTED',
        rejectReason: 'Tài khoản đã bị ngừng hoạt động',
        decidedBy: admin.id,
      });
      const res = await signIn(user).expect(401);
      expect((res.body as Failure).code).toBe('AUTH_ACCOUNT_INACTIVE');
      await settle();
      expect(mailsTo(user)).toHaveLength(1);
    });

    it('handles accounts blocked before this feature', async () => {
      const user = await seedUser('legacy', 2, { status: BLOCKED });
      expect(await lockOf(user)).toEqual({
        reason: null,
        lockedAt: null,
        unlockRequest: null,
      });
      const { id } = await asked(user);
      await setStatus(user.id, BLOCKED, 'Bổ sung').expect(200);
      expect(await lockOf(user)).toMatchObject({
        reason: 'Bổ sung',
        lockedAt: null,
        unlockRequest: { id, status: 'PENDING' },
      });
      expect(await statusNotices(user.id)).toHaveLength(0);
    });
  });

  // Last: it takes the table away for a moment.
  it('migrates down and up again, also after a half-done run', async () => {
    const user = await seedBlocked('migrate');
    await undoDownTo(ds, 'NotificationAudience');
    expect(
      await rows("SHOW TABLES LIKE 'tb_account_unlock_request'"),
    ).toHaveLength(0);
    expect(await userRow(user.id)).not.toHaveProperty('lockReason');
    expect(await userRow(user.id)).toMatchObject({ status: BLOCKED });
    await conn.query(
      'ALTER TABLE tb_user_default ADD COLUMN lockReason varchar(500) NULL',
    );
    await ds.runMigrations();
    expect(await lockOf(user)).toMatchObject({ reason: null, lockedAt: null });
    await asked(user);
  });
});
