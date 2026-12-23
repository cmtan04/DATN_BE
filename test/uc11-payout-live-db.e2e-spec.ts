jest.mock('nanoid', () => ({
  customAlphabet: () => () => 'UC11LIVE01',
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
import { JwtService } from '@nestjs/jwt';
import { BookingStatus, PaymentStatus } from '@/assets/enum/payment.enum';
import { NotificationWriter } from '@/services/notification-writer.service';
import { MailService } from '@/services/mail.service';
import type { PayoutService } from '@/services/payout.service';

const describeLive = process.env.LIVE_E2E === '1' ? describe : describe.skip;

describeLive('UC-11 live MySQL owner payouts', () => {
  const tag = randomUUID().replaceAll('-', '');
  const schema = `uc11_be_e2e_${tag}`;
  const password = `E2e-${randomUUID()}`;
  let conn: Connection;
  let app: INestApplication;
  let customerId = 0;
  let ownerId = 0;
  const adminIds: number[] = [];
  let locationId = 0;
  let sequence = 0;
  let service: PayoutService;
  const sendMail = jest.fn().mockResolvedValue(undefined);
  const output: string[] = [];
  const tokens = new Map<number, string>();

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
      const email = `e2e-uc11-${label}-${tag}@example.test`;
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
    ownerId = owner.id;
    customerId = (await seedUser('customer', 2)).id;
    for (let i = 0; i < 20; i++)
      adminIds.push((await seedUser(`admin-${i}`, 0)).id);

    const [loc] = (await conn.execute(
      `INSERT INTO tb_location (name, description, price, priceUnit, hourlyPrice, nightlyPrice, minHours, bufferMinutes, area, maxGuestCount, quantity, isActive, isLocked, ownerId, locationTypeId, locationAddressId)
       VALUES ('UC11 Villa', 'Test', 1000000, 'đêm', 200000, 1000000, 2, 30, 60, 4, 9, 1, 0, ?, 1, 1)`,
      [ownerId],
    )) as [{ insertId: number }, unknown];
    locationId = loc.insertId;

    for (const stream of [process.stdout, process.stderr]) {
      const write = stream.write.bind(stream) as (chunk: string) => boolean;
      jest.spyOn(stream, 'write').mockImplementation((chunk) => {
        output.push(String(chunk));
        return write(String(chunk));
      });
    }

    initializeTransactionalContext();
    /* eslint-disable @typescript-eslint/no-require-imports */
    const { AppModule } =
      require('@/app.module') as typeof import('@/app.module');
    const { PayoutService: Payouts } =
      require('@/services/payout.service') as typeof import('@/services/payout.service');
    /* eslint-enable @typescript-eslint/no-require-imports */
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(MailService)
      .useValue({ sendMail })
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ transform: true, whitelist: true }),
    );
    await app.listen(0, '127.0.0.1');
    service = app.get(Payouts, { strict: false });

    const jwt = app.get(JwtService, { strict: false });
    const sign = (id: number, aud: string) =>
      tokens.set(
        id,
        jwt.sign({ sub: id, aud, jti: randomUUID(), tokenType: 'access' }),
      );
    sign(ownerId, 'cms');
    sign(customerId, 'client');
    adminIds.forEach((id) => sign(id, 'cms'));
  }, 60_000);

  afterAll(async () => {
    jest.restoreAllMocks();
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

  const A = {
    bankBin: '970436',
    accountNumber: '1111122222',
    accountHolder: 'NGUYEN VAN A',
  };
  const B = {
    bankBin: '970422',
    accountNumber: '9999988888',
    accountHolder: 'TRAN THI B',
  };

  type Method = 'get' | 'post' | 'put' | 'patch';
  const call = (userId: number, method: Method, url: string, body?: object) =>
    request(app.getHttpServer())
      [method](url)
      .set('Authorization', `Bearer ${tokens.get(userId)}`)
      .send(body);
  const setAccount = (account: typeof A) =>
    service.setBankAccount(ownerId, { ...account, currentPassword: password });
  const rows = async <T>(sql: string, params: number[] = []): Promise<T[]> => {
    const [result] = await conn.execute(sql, params);
    return result as T[];
  };
  const settle = () => new Promise((resolve) => setTimeout(resolve, 150));

  /** Books, pays 150.000 and lets the guest cancel `hours` before arrival. */
  const cancel = async (hours: number) => {
    const code = `BK11${++sequence}${tag.slice(0, 8)}`;
    const utc = (offset: number) =>
      new Date(Date.now() + offset * 3_600_000)
        .toISOString()
        .slice(0, 19)
        .replace('T', ' ');
    const [bk] = (await conn.execute(
      `INSERT INTO tb_booking (userId, locationId, bookingCode, bookingType, startDate, endDate, startTime, endTime, roomNumber, status, totalAmount, quotedDepositAmount, currency)
       VALUES (?, ?, ?, 'HOURLY', ?, ?, ?, ?, 1, ?, 1000000, 150000, 'vnd')`,
      [
        customerId,
        locationId,
        code,
        utc(hours).slice(0, 10),
        utc(hours + 2).slice(0, 10),
        utc(hours),
        utc(hours + 2),
        BookingStatus.CONFIRMED,
      ],
    )) as [{ insertId: number }, unknown];
    await conn.execute(
      'INSERT INTO tb_payment (userId, bookingId, payosOrderCode, amount, status, paidAt) VALUES (?, ?, ?, 150000, ?, UTC_TIMESTAMP())',
      [customerId, bk.insertId, 1000 + sequence, PaymentStatus.PAID],
    );
    const send = () =>
      call(customerId, 'post', '/transactions/cancel-booking', {
        bookingCode: code,
        bankName: 'VCB',
        accountNumber: '5555566666',
        accountHolder: 'KHACH',
      });
    // A double click must not create two payouts.
    const results = await Promise.all([send(), send()]);
    expect(results.filter(({ status }) => status < 300)).toHaveLength(1);
    const payouts = await rows<{ id: number; amount: number }>(
      'SELECT id, amount FROM tb_owner_payout WHERE bookingId = ?',
      [bk.insertId],
    );
    const refunds = await rows<{ refundAmount: number }>(
      'SELECT refundAmount FROM tb_refund_request WHERE bookingId = ?',
      [bk.insertId],
    );
    const [{ cancelledAt }] = await rows<{ cancelledAt: Date | null }>(
      'SELECT cancelledAt FROM tb_booking WHERE id = ?',
      [bk.insertId],
    );
    expect(cancelledAt).not.toBeNull();
    return { payouts, refund: refunds[0]?.refundAmount ?? 0 };
  };
  const pendingPayout = async () => (await cancel(10)).payouts[0].id;

  it('splits the unrefunded deposit 50/50 with the owner', async () => {
    expect(await cancel(80)).toEqual({ payouts: [], refund: 150000 });
    expect(await cancel(30)).toEqual({
      payouts: [{ id: expect.any(Number) as number, amount: 37500 }],
      refund: 75000,
    });
    expect(await cancel(10)).toEqual({
      payouts: [{ id: expect.any(Number) as number, amount: 75000 }],
      refund: 0,
    });
    const notices = await rows<{ message: string; audience: string }>(
      "SELECT message, audience FROM tb_notification WHERE userId = ? AND type = 'OWNER_PAYOUT'",
      [ownerId],
    );
    expect(notices.map(({ audience }) => audience)).toEqual(['cms', 'cms']);
    expect(notices[0].message).toContain('khai báo tài khoản');
  });

  it('refuses to start without an account, then guards every account change', async () => {
    const id = await pendingPayout();
    await call(adminIds[0], 'post', `/admin/payouts/${id}/claim`).expect(409);
    await call(ownerId, 'get', '/owner/bank-account').expect(200);

    const put = (body: object, user = ownerId) =>
      call(user, 'put', '/owner/bank-account', body);
    await put({ ...A, currentPassword: 'wrong-1' }).expect(403);
    await put({ ...A, bankBin: '000000', currentPassword: password }).expect(
      400,
    );
    await put({ ...A, currentPassword: password }, adminIds[0]).expect(403);
    expect(await rows('SELECT id FROM tb_owner_bank_account')).toHaveLength(0);

    sendMail.mockClear();
    const saved = await put({ ...A, currentPassword: password }).expect(200);
    expect(saved.body).toMatchObject({
      bankName: 'Vietcombank',
      accountNumberMasked: '****2222',
      processingPayouts: 0,
    });
    await settle();
    expect(sendMail).toHaveBeenCalledTimes(1);
    // Saving the same details again is not a change.
    await put({ ...A, currentPassword: password }).expect(200);
    await put({ ...B, currentPassword: 'wrong-1' }).expect(403);
    await settle();
    expect(sendMail).toHaveBeenCalledTimes(1);
    const [row] = await rows<object>('SELECT * FROM tb_owner_bank_account');
    expect(row).toMatchObject(A);
  });

  it('lets exactly one of 20 admins start, and repeats are idempotent', async () => {
    const id = await pendingPayout();
    const results = await Promise.all(
      adminIds.map((admin) =>
        call(admin, 'post', `/admin/payouts/${id}/claim`),
      ),
    );
    const winner = results.findIndex(({ status }) => status === 200);
    expect(results.map(({ status }) => status).sort()).toEqual([
      200,
      ...Array<number>(19).fill(409),
    ]);

    const again = await Promise.all(
      Array.from({ length: 20 }, () =>
        call(adminIds[winner], 'post', `/admin/payouts/${id}/claim`),
      ),
    );
    for (const { status, body } of again) {
      expect(status).toBe(200);
      expect(body).toMatchObject({ claimVersion: 1, resumed: true });
    }

    // Only the holder sees the full number and may finish.
    const other = adminIds[(winner + 1) % 20];
    const holderView = await call(
      adminIds[winner],
      'get',
      `/admin/payouts/${id}`,
    );
    expect(holderView.body).toMatchObject({ bank: A });
    const otherView = await call(other, 'get', `/admin/payouts/${id}`);
    expect(otherView.body).toMatchObject({ bank: null });
    expect(JSON.stringify(otherView.body)).not.toContain(A.accountNumber);
    const payload = { claimVersion: 1, transferReference: 'FT-ONE' };
    await call(other, 'post', `/admin/payouts/${id}/confirm`, payload).expect(
      403,
    );
    await call(other, 'post', `/admin/payouts/${id}/release`, {
      claimVersion: 1,
      reason: 'x',
      notTransferred: true,
    }).expect(403);

    const confirm = (reference = 'FT-ONE') =>
      call(adminIds[winner], 'post', `/admin/payouts/${id}/confirm`, {
        ...payload,
        transferReference: reference,
      });
    const stage = jest.spyOn(
      app.get(NotificationWriter, { strict: false }),
      'stage',
    );
    const done = await Promise.all([confirm(), confirm(), confirm()]);
    expect(stage.mock.calls.map(([, recipient]) => recipient)).toEqual([
      ownerId,
    ]);
    stage.mockRestore();
    expect(done.map(({ status }) => status)).toEqual([200, 200, 200]);
    await confirm('FT-OTHER').expect(409);
    await call(adminIds[winner], 'post', `/admin/payouts/${id}/claim`).expect(
      409,
    );
    const paid = await rows<{ message: string }>(
      'SELECT audience FROM tb_notification WHERE eventKey = ' +
        `'payout:${id}:paid'`,
    );
    expect(paid).toEqual([{ audience: 'cms' }]);

    // One bank reference cannot settle two payouts.
    const second = await pendingPayout();
    await call(adminIds[0], 'post', `/admin/payouts/${second}/claim`);
    await call(
      adminIds[0],
      'post',
      `/admin/payouts/${second}/confirm`,
      payload,
    ).expect(409);
    const [kept] = await rows<object>(
      'SELECT status, transferReference FROM tb_owner_payout WHERE id = ?',
      [second],
    );
    expect(kept).toEqual({ status: 'PROCESSING', transferReference: null });
  });

  it('keeps a running transfer on the old account and warns the admin', async () => {
    await setAccount(A);
    const admin = adminIds[3];
    const id = await pendingPayout();
    const url = `/admin/payouts/${id}`;
    await call(admin, 'post', `${url}/claim`).expect(200);

    const before = await rows<{ id: number }>(
      "SELECT id FROM tb_owner_payout WHERE status = 'PROCESSING'",
    );
    const change = await call(ownerId, 'put', '/owner/bank-account', {
      ...B,
      currentPassword: password,
    }).expect(200);
    expect(change.body).toMatchObject({ processingPayouts: before.length });
    const warned = await rows<object>(
      `SELECT userId, audience FROM tb_notification WHERE eventKey LIKE 'payout:${id}:v1:bank-changed:%'`,
    );
    expect(warned).toEqual([{ userId: admin, audience: 'cms' }]);
    const told = await rows<{ audience: string }>(
      "SELECT DISTINCT audience FROM tb_notification WHERE eventKey LIKE 'bank-account:%'",
    );
    expect(told).toEqual([{ audience: 'cms' }]);
    const view = await call(admin, 'get', url).expect(200);
    expect(view.body).toMatchObject({
      bank: A,
      bankAccountChangedSinceClaim: true,
    });

    // Not sent yet: back to the queue needs an explicit statement.
    const release = { claimVersion: 1, reason: 'Chủ cơ sở đổi tài khoản' };
    await call(admin, 'post', `${url}/release`, release).expect(400);
    await call(admin, 'post', `${url}/release`, {
      ...release,
      notTransferred: true,
    }).expect(200);

    // The next admin sees what happened before, then gets the new account.
    const next = adminIds[4];
    const queued = await call(next, 'get', url).expect(200);
    expect(queued.body).toMatchObject({
      status: 'PENDING',
      bank: null,
      history: [
        { action: 'CLAIM', adminId: admin, accountNumberMasked: '****2222' },
        {
          action: 'RELEASE',
          adminId: admin,
          accountNumberMasked: '****2222',
          reason: release.reason,
        },
      ],
    });
    await call(admin, 'post', `${url}/claim`).expect(200);
    // Same admin, stale screen from the first start.
    await call(admin, 'post', `${url}/confirm`, {
      claimVersion: 1,
      transferReference: 'FT-STALE',
    }).expect(409);
    // Already sent: the record keeps the account that received the money.
    await setAccount(A);
    const paid = await call(admin, 'post', `${url}/confirm`, {
      claimVersion: 2,
      transferReference: 'FT-NEW',
    }).expect(200);
    expect(paid.body).toMatchObject({
      status: 'PAID',
      bank: B,
      bankAccountChangedSinceClaim: false,
    });
  });

  it('lets another admin take over only when the holder is blocked', async () => {
    const id = await pendingPayout();
    const holder = adminIds[5];
    const other = adminIds[6];
    await call(holder, 'post', `/admin/payouts/${id}/claim`).expect(200);
    const payload = { claimVersion: 1, transferReference: 'FT-TAKEOVER' };
    await call(other, 'post', `/admin/payouts/${id}/confirm`, payload).expect(
      403,
    );
    await conn.execute('UPDATE tb_user_default SET status = 2 WHERE id = ?', [
      holder,
    ]);
    const view = await call(other, 'get', `/admin/payouts/${id}`);
    expect(view.body).toMatchObject({ bank: A });
    for (let i = 0; i < 2; i++)
      await call(other, 'post', `/admin/payouts/${id}/confirm`, payload).expect(
        200,
      );
  });

  it('never mixes two accounts when a change races a start (50 rounds)', async () => {
    const id = await pendingPayout();
    const admin = adminIds[7];
    let winsByChange = 0;
    for (let round = 1; round <= 50; round++) {
      const next = round % 2 ? B : A;
      const claim = () => service.claim(id, admin);
      const change = () => setAccount(next);
      // bcrypt delays the change, so let the claim start at varying offsets.
      const [claimed] = await Promise.all([
        new Promise((resolve) => setTimeout(resolve, (round * 7) % 90)).then(
          claim,
        ),
        change(),
      ]);
      const matches = [A, B].filter(
        (account) =>
          claimed.bank?.bankBin === account.bankBin &&
          claimed.bank.accountNumber === account.accountNumber &&
          claimed.bank.accountHolder === account.accountHolder,
      );
      expect(matches).toHaveLength(1);
      const warned = await rows(
        `SELECT id FROM tb_notification WHERE eventKey LIKE 'payout:${id}:v${round}:bank-changed:%'`,
      );
      // Going to the old account always comes with a warning.
      expect(warned).toHaveLength(matches[0] === next ? 0 : 1);
      if (matches[0] === next) winsByChange++;
      await service.release(id, admin, {
        claimVersion: round,
        reason: 'race',
        notTransferred: true,
      });
    }
    expect(winsByChange).toBeGreaterThan(0);
    expect(winsByChange).toBeLessThan(50);
    const [{ history }] = await rows<{ history: unknown[] }>(
      'SELECT history FROM tb_owner_payout WHERE id = ?',
      [id],
    );
    expect(history).toHaveLength(100);
  }, 60_000);

  it('lists payouts per role and never leaks a full account number', async () => {
    const mine = await call(ownerId, 'get', '/owner/payouts?limit=100').expect(
      200,
    );
    const body = mine.body as {
      data: { amount: number; status: string }[];
      summary: Record<string, number>;
    };
    expect(
      body.summary.pendingAmount +
        body.summary.processingAmount +
        body.summary.paidAmount,
    ).toBe(body.data.reduce((sum, { amount }) => sum + amount, 0));
    await call(ownerId, 'get', '/admin/payouts').expect(403);
    await call(adminIds[0], 'get', '/owner/payouts').expect(403);
    const all = await call(
      adminIds[0],
      'get',
      '/admin/payouts?status=PAID',
    ).expect(200);
    expect((all.body as { data: unknown[] }).data).toHaveLength(3);

    await settle();
    const notices = await rows('SELECT title, message FROM tb_notification');
    const everything = [
      mine.body,
      all.body,
      notices,
      sendMail.mock.calls,
      output,
    ]
      .map((value) => JSON.stringify(value))
      .join();
    for (const { accountNumber } of [A, B])
      expect(everything).not.toContain(accountNumber);
  });
});
