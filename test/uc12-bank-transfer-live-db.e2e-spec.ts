jest.mock('nanoid', () => ({
  customAlphabet: () => () => 'UC12LIVE01',
}));

import { randomUUID } from 'node:crypto';
import * as dotenv from 'dotenv';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { createConnection, type Connection } from 'mysql2/promise';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { initializeTransactionalContext } from 'typeorm-transactional';
import { BookingStatus, PaymentStatus } from '@/assets/enum/payment.enum';
import {
  PAYOUT_GATEWAY,
  PayoutRejectedError,
  type PayoutRequest,
  type PayoutResult,
  type PayoutState,
  PayoutUnknownError,
} from '@/common/interfaces/payout-gateway.interface';
import { BankTransferScheduler } from '@/services/bank-transfer.scheduler';
import type { BankTransferService } from '@/services/bank-transfer.service';
import { MailService } from '@/services/mail.service';

const describeLive = process.env.LIVE_E2E === '1' ? describe : describe.skip;

/** Behaves like payOS: remembers what it accepted and never pays a key twice. */
class FakePayos {
  public channel: string | null = 'channel-live';
  public balance: number | null = 1_000_000_000;
  public next: PayoutState | 'REFUSE' | 'LOSE_REQUEST' | 'LOSE_ANSWER' =
    'SUCCEEDED';
  public refuseAccount: string | null = null;
  public calls = 0;
  public readonly accepted = new Map<string, PayoutResult>();
  private readonly keys = new Set<string>();

  public async create(body: PayoutRequest): Promise<PayoutResult> {
    this.calls++;
    await new Promise((resolve) => setTimeout(resolve, 5));
    if (this.next === 'LOSE_REQUEST') throw new PayoutUnknownError('timeout');
    if (this.next === 'REFUSE' || body.accountNumber === this.refuseAccount)
      throw new PayoutRejectedError(`Sai tài khoản ${body.accountNumber}`);
    if (this.keys.has(body.idempotencyKey))
      throw new PayoutUnknownError('key already used');
    this.keys.add(body.idempotencyKey);
    const lost = this.next === 'LOSE_ANSWER';
    const result: PayoutResult = {
      id: 'gw-' + randomUUID(),
      referenceId: body.referenceId,
      state: 'PENDING',
      transactions: [
        {
          state: lost ? 'SUCCEEDED' : (this.next as PayoutState),
          amount: body.amount,
          bankBin: body.bankBin,
          accountNumber: body.accountNumber,
          recipientName: null,
          bankReference: 'FT' + this.calls,
          errorMessage: null,
        },
      ],
    };
    this.accepted.set(body.referenceId, result);
    if (lost) throw new PayoutUnknownError('socket hang up');
    return result;
  }
  public findByReference(reference: string) {
    const found = this.accepted.get(reference);
    return Promise.resolve(found ? [found] : []);
  }
  public get(id: string) {
    const found = [...this.accepted.values()].find((row) => row.id === id);
    return found
      ? Promise.resolve(found)
      : Promise.reject(new PayoutUnknownError('404'));
  }
  public getBalance() {
    return this.balance === null
      ? Promise.reject(new PayoutUnknownError('down'))
      : Promise.resolve({ balance: this.balance, accountNumber: '7000011111' });
  }
}

describeLive('UC-12 live MySQL automatic transfers', () => {
  const tag = randomUUID().replaceAll('-', '');
  const schema = `uc12_be_e2e_${tag}`;
  const payos = new FakePayos();
  let conn: Connection;
  let ds: DataSource;
  let app: INestApplication;
  let service: BankTransferService;
  let customerId = 0;
  let strangerId = 0;
  let ownerId = 0;
  let otherOwnerId = 0;
  const adminIds: number[] = [];
  const locations = new Map<number, number>();
  let sequence = 0;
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

    const insert = async (sql: string, params: unknown[]) => {
      const [result] = await conn.query(sql, params);
      return (result as { insertId: number }).insertId;
    };
    const seedUser = async (label: string, role: number) => {
      const profile = await insert(
        'INSERT INTO tb_user_profile (fullName, phoneNumber) VALUES (?, ?)',
        [`E2E ${label}`, '0912345678'],
      );
      return insert(
        'INSERT INTO tb_user_default (email, password, userRole, status, isEmailVerified, userProfileId) VALUES (?, ?, ?, 0, 1, ?)',
        [`e2e-uc12-${label}-${tag}@example.test`, 'x', role, profile],
      );
    };
    ownerId = await seedUser('owner', 1);
    otherOwnerId = await seedUser('owner-2', 1);
    customerId = await seedUser('customer', 2);
    strangerId = await seedUser('stranger', 2);
    for (let i = 0; i < 20; i++) adminIds.push(await seedUser(`admin-${i}`, 0));
    for (const owner of [ownerId, otherOwnerId])
      locations.set(
        owner,
        await insert(
          `INSERT INTO tb_location (name, description, price, priceUnit, hourlyPrice, nightlyPrice, minHours, bufferMinutes, area, maxGuestCount, quantity, isActive, isLocked, ownerId, locationTypeId, locationAddressId)
           VALUES ('UC12 Villa', 'Test', 1000000, 'đêm', 200000, 1000000, 2, 30, 60, 4, 9, 1, 0, ?, 1, 1)`,
          [owner],
        ),
      );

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
    const { BankTransferService: Transfers } =
      require('@/services/bank-transfer.service') as typeof import('@/services/bank-transfer.service');
    /* eslint-enable @typescript-eslint/no-require-imports */
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailService)
      .useValue({ sendMail })
      .overrideProvider(PAYOUT_GATEWAY)
      .useValue(payos)
      .overrideProvider(BankTransferScheduler) // the tests call tick()
      .useValue({})
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ transform: true, whitelist: true }),
    );
    await app.listen(0, '127.0.0.1');
    service = app.get(Transfers, { strict: false });

    const jwt = app.get(JwtService, { strict: false });
    const sign = (id: number, aud: string) =>
      tokens.set(
        id,
        jwt.sign({ sub: id, aud, jti: randomUUID(), tokenType: 'access' }),
      );
    [ownerId, otherOwnerId, ...adminIds].forEach((id) => sign(id, 'cms'));
    [customerId, strangerId].forEach((id) => sign(id, 'client'));
  }, 60_000);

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

  beforeEach(async () => {
    payos.channel = 'channel-live';
    payos.balance = 1_000_000_000;
    payos.next = 'SUCCEEDED';
    payos.refuseAccount = null;
    // Each case starts with empty queues.
    for (const table of [
      'tb_bank_transfer',
      'tb_refund_request',
      'tb_owner_payout',
      'tb_owner_bank_account',
    ])
      await conn.query(`DELETE FROM ${table}`);
  });

  type Method = 'get' | 'post' | 'put' | 'patch';
  const call = (userId: number, method: Method, url: string, body?: object) =>
    request(app.getHttpServer())
      [method](url)
      .set('Authorization', `Bearer ${tokens.get(userId)}`)
      .send(body);
  const admin = (method: Method, url: string, body?: object) =>
    call(adminIds[0], method, '/admin/' + url, body);
  const rows = async <T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> => (await conn.query(sql, params))[0] as T[];
  const one = async <T = Record<string, unknown>>(
    table: string,
    id: number,
  ): Promise<T> =>
    (await rows<T>(`SELECT * FROM ${table} WHERE id = ?`, [id]))[0];
  const refundRow = (id: number) => one('tb_refund_request', id);
  const payoutRow = (id: number) => one('tb_owner_payout', id);
  const transfersOf = (sourceId: number, kind = 'REFUND') =>
    rows<{
      id: number;
      status: string;
      sendCount: number;
      lockKey: string | null;
      referenceId: string;
      amount: number;
    }>(
      'SELECT * FROM tb_bank_transfer WHERE sourceId = ? AND kind = ? ORDER BY attempt',
      [sourceId, kind],
    );
  const until = async (check: () => Promise<boolean>) => {
    for (let i = 0; i < 200; i++) {
      if (await check()) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error('condition not reached');
  };
  const refundIs = (id: number, status: string) =>
    until(async () => (await refundRow(id)).status === status);
  const payoutIs = (id: number, status: string) =>
    until(async () => (await payoutRow(id)).status === status);
  const noticeCount = async (like: string) =>
    (await rows('SELECT id FROM tb_notification WHERE eventKey LIKE ?', [like]))
      .length;

  const booking = async (owner = ownerId) => {
    const code = `BK12${++sequence}${tag.slice(0, 8)}`;
    const [bk] = await conn.query(
      `INSERT INTO tb_booking (userId, locationId, bookingCode, bookingType, startDate, endDate, roomNumber, status, totalAmount, quotedDepositAmount, currency)
       VALUES (?, ?, ?, 'NIGHTLY', '2030-01-01', '2030-01-02', 1, ?, 1000000, 150000, 'vnd')`,
      [customerId, locations.get(owner), code, BookingStatus.CANCELLED],
    );
    return { id: (bk as { insertId: number }).insertId, code };
  };
  const newRefund = async (changes: object = {}) => {
    const { id: bookingId, code } = await booking();
    const [pay] = await conn.query(
      'INSERT INTO tb_payment (userId, bookingId, payosOrderCode, amount, status, paidAt) VALUES (?, ?, ?, 150000, ?, UTC_TIMESTAMP())',
      [customerId, bookingId, 5000 + sequence, PaymentStatus.REFUND_PENDING],
    );
    const [refund] = await conn.query('INSERT INTO tb_refund_request SET ?', {
      userId: customerId,
      bookingId,
      paymentId: (pay as { insertId: number }).insertId,
      totalAmount: 150000,
      refundAmount: 100000 + sequence,
      cancellationFee: 50000 - sequence,
      refundPercentage: 66,
      bankName: 'Vietcombank',
      accountNumber: `55555${10000 + sequence}`,
      accountHolder: 'KHACH',
      status: 'PENDING',
      ...changes,
    });
    return { id: (refund as { insertId: number }).insertId, code };
  };
  const newPayout = async (owner = ownerId) => {
    const { id: bookingId } = await booking(owner);
    const [payout] = await conn.query('INSERT INTO tb_owner_payout SET ?', {
      bookingId,
      ownerId: owner,
      amount: 30000 + sequence,
      history: '[]',
    });
    return (payout as { insertId: number }).insertId;
  };
  const setAccount = async (owner = ownerId, accountNumber = '1111122222') => {
    await conn.query('DELETE FROM tb_owner_bank_account WHERE ownerId = ?', [
      owner,
    ]);
    await conn.query('INSERT INTO tb_owner_bank_account SET ?', {
      ownerId: owner,
      bankBin: '970436',
      accountNumber,
      accountHolder: 'CHU NHA',
      changedAt: new Date(),
    });
  };

  type ListRow = {
    id: number;
    fingerprint: string;
    bankBin: string | null;
    transferError: string | null;
  };
  const listed = async (kind: 'refunds' | 'payouts', id: number) => {
    const { body } = await admin('get', `${kind}?limit=100`).expect(200);
    return (body as { data: ListRow[] }).data.find((row) => row.id === id)!;
  };
  const approve = async (
    id: number,
    kind: 'refunds' | 'payouts' = 'refunds',
    extra: object = {},
  ) => {
    const { fingerprint } = await listed(kind, id);
    return admin('post', `${kind}/${id}/approve`, { fingerprint, ...extra });
  };
  type Preview = {
    ids: number[];
    fingerprint: string;
    totalAmount: number;
    skipped: { id: number; reason: string }[];
  };
  const preview = async (kind: 'refunds' | 'payouts' = 'refunds') =>
    (await admin('get', `${kind}/approval-preview`).expect(200))
      .body as Preview;
  const approveAll = (
    { ids, fingerprint }: Preview,
    kind: 'refunds' | 'payouts' = 'refunds',
    adminId = adminIds[0],
  ) =>
    call(adminId, 'post', `/admin/${kind}/approve-all`, { ids, fingerprint });
  const makeOld = (table: string, column: string, id: number, hours: number) =>
    conn.query(
      `UPDATE ${table} SET ${column} = UTC_TIMESTAMP() - INTERVAL ? HOUR WHERE id = ?`,
      [hours, id],
    );

  it('approves one refund, sends it once and tells the guest', async () => {
    const { id } = await newRefund();
    sendMail.mockClear();
    const response = await approve(id);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ id, status: 'PROCESSING' });
    await refundIs(id, 'COMPLETED');
    const [transfer] = await transfersOf(id);
    expect(transfer).toMatchObject({
      status: 'SUCCEEDED',
      sendCount: 1,
      lockKey: `REFUND:${id}`,
    });
    const refund = await refundRow(id);
    expect(refund).toMatchObject({
      processedBy: adminIds[0],
      bankBin: '970436',
      transferReference: payos.accepted.get(transfer.referenceId)?.id,
    });
    expect((await one('tb_payment', refund.paymentId as number)).status).toBe(
      PaymentStatus.REFUNDED,
    );
    expect(await noticeCount(`refund:${id}:COMPLETED`)).toBe(1);
    await until(() => Promise.resolve(sendMail.mock.calls.length === 1));
    const history = await admin('get', `refunds/${id}/transfers`).expect(200);
    expect(history.body).toMatchObject([
      { attempt: 1, status: 'SUCCEEDED', needsResolution: false },
    ]);
  });

  it('creates one transfer when 20 admins click together', async () => {
    const { id } = await newRefund();
    const { fingerprint } = await listed('refunds', id);
    const before = payos.calls;
    const results = await Promise.all(
      adminIds.map((adminId) =>
        call(adminId, 'post', `/admin/refunds/${id}/approve`, { fingerprint }),
      ),
    );
    expect(results.map(({ status }) => status).sort()).toEqual([
      200,
      ...Array<number>(19).fill(409),
    ]);
    await refundIs(id, 'COMPLETED');
    expect(await transfersOf(id)).toHaveLength(1);
    expect(payos.calls - before).toBe(1);
  });

  it('protects every endpoint and validates its input', async () => {
    const { id } = await newRefund();
    for (const user of [ownerId, customerId]) {
      for (const url of [
        'transfers/1/resolve',
        'transfers/1/cancel',
        'refunds/approve-all',
        `refunds/${id}/approve`,
        'payouts/approve-all',
        'payouts/1/approve',
        `refunds/${id}/manual-claim`,
      ])
        await call(user, 'post', '/admin/' + url, {}).expect(403);
      await call(user, 'get', '/admin/transfers/balance').expect(403);
    }
    await admin('post', `refunds/${id}/approve`, {}).expect(400);
    await admin('post', `refunds/${id}/approve`, { fingerprint: 'x' }).expect(
      409,
    );
    await admin('post', 'refunds/999999/approve', { fingerprint: 'x' }).expect(
      404,
    );
    for (const ids of [[], [id, id], ['a'], Array(201).fill(id)])
      await admin('post', 'refunds/approve-all', {
        ids,
        fingerprint: 'x',
      }).expect(400);
    payos.channel = null;
    await admin('post', `refunds/${id}/approve`, { fingerprint: 'x' }).expect(
      503,
    );
    const off = await admin('get', 'transfers/balance').expect(200);
    expect(off.body).toEqual({
      configured: false,
      balance: null,
      accountNumberMasked: null,
    });
    expect((await refundRow(id)).status).toBe('PENDING');
  });

  it('needs a chosen bank only when the typed name is unknown', async () => {
    const unknown = await newRefund({ bankName: 'Ngân hàng lạ' });
    expect((await approve(unknown.id)).status).toBe(400);
    expect(
      (await approve(unknown.id, 'refunds', { bankBin: '000000' })).status,
    ).toBe(400);
    expect(
      (await approve(unknown.id, 'refunds', { bankBin: '970422' })).status,
    ).toBe(200);
    await refundIs(unknown.id, 'COMPLETED');
    expect((await refundRow(unknown.id)).bankBin).toBe('970422');

    const known = await newRefund();
    expect(
      (await approve(known.id, 'refunds', { bankBin: '970422' })).status,
    ).toBe(400);
    const badAccount = await newRefund({ accountNumber: '12' });
    expect((await approve(badAccount.id)).status).toBe(400);
    const closedBank = await newRefund({ bankName: 'VRB' });
    expect(
      (await approve(closedBank.id, 'refunds', { bankBin: '970422' })).status,
    ).toBe(400);
  });

  it('recovers a lost answer without a second transfer', async () => {
    const { id } = await newRefund();
    const before = payos.calls;
    payos.next = 'LOSE_ANSWER';
    await approve(id);
    await refundIs(id, 'COMPLETED');
    expect(payos.calls - before).toBe(1);
  });

  it('survives a crash after SENDING, with two workers resending', async () => {
    const { id } = await newRefund();
    payos.next = 'LOSE_REQUEST';
    await approve(id);
    await until(async () => (await transfersOf(id))[0]?.status === 'SENDING');
    const [transfer] = await transfersOf(id);
    await new Promise((resolve) => setTimeout(resolve, 100));

    // Everything else is refused while the result is unknown.
    const { fingerprint } = await listed('refunds', id);
    for (const [url, body] of [
      [`refunds/${id}/approve`, { fingerprint }],
      [`refunds/${id}/manual-claim`, {}],
      [`refunds/${id}/request-bank-update`, { reason: 'x' }],
      [`transfers/${transfer.id}/cancel`, {}],
      [`transfers/${transfer.id}/resolve`, { outcome: 'NOT_SENT', note: 'x' }],
    ] as const)
      await admin('post', url, body).expect(409);
    await admin('patch', `refunds/${id}`, {
      status: 'REJECTED',
      adminNote: 'x',
    }).expect(409);

    payos.next = 'SUCCEEDED';
    const before = payos.calls;
    await makeOld('tb_bank_transfer', 'sentAt', transfer.id, 1);
    await Promise.all(
      Array.from({ length: 5 }, () =>
        service.advance(transfer.id).catch(() => undefined),
      ),
    );
    expect(payos.calls - before).toBe(1);
    await refundIs(id, 'COMPLETED');
    expect(await transfersOf(id)).toHaveLength(1);
    expect((await transfersOf(id))[0].sendCount).toBe(2);
  });

  it('lets the database itself refuse a second transfer', async () => {
    const { id } = await newRefund();
    await approve(id);
    await refundIs(id, 'COMPLETED');
    // Even if a bug reset the refund, the paid source stays locked.
    await conn.query(
      "UPDATE tb_refund_request SET status = 'PENDING' WHERE id = ?",
      [id],
    );
    expect((await approve(id)).status).toBe(409);
    expect((await approveAll(await preview())).status).toBe(409);
    expect(await transfersOf(id)).toHaveLength(1);
  });

  it('lets an admin settle an unclear transfer, checked against payOS', async () => {
    const { id } = await newRefund();
    payos.next = 'LOSE_REQUEST';
    await approve(id);
    await until(async () => (await transfersOf(id))[0]?.status === 'SENDING');
    const [transfer] = await transfersOf(id);
    await new Promise((resolve) => setTimeout(resolve, 100));
    await makeOld('tb_bank_transfer', 'createdAt', transfer.id, 25);
    await makeOld('tb_bank_transfer', 'sentAt', transfer.id, 1);
    const before = payos.calls;
    await service.tick();
    await service.tick();
    expect(payos.calls).toBe(before);
    expect(await noticeCount(`transfer:${transfer.id}:stuck`)).toBe(
      adminIds.length,
    );
    const resolve = (body: object) =>
      admin('post', `transfers/${transfer.id}/resolve`, body);
    await resolve({ outcome: 'NOT_SENT' }).expect(400);
    await resolve({ outcome: 'SENT', note: 'x' }).expect(400);
    await resolve({ outcome: 'NOT_SENT', note: 'Đã xem' }).expect(409);
    await makeOld('tb_bank_transfer', 'sentAt', transfer.id, 25);
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        resolve({ outcome: 'NOT_SENT', note: 'Đã xem' }),
      ),
    );
    expect(results.filter(({ status }) => status === 200)).toHaveLength(1);
    expect((await refundRow(id)).status).toBe('FAILED');

    // It turns up after all: approving again is refused.
    payos.accepted.set(transfer.referenceId, {
      id: 'gw-late',
      referenceId: transfer.referenceId,
      state: 'PENDING',
      transactions: [],
    });
    expect((await approve(id)).status).toBe(409);
    await admin('post', `refunds/${id}/manual-claim`).expect(409);
    expect(await transfersOf(id)).toHaveLength(1);
  });

  it('cancels a transfer that was never sent', async () => {
    const { id } = await newRefund();
    payos.next = 'LOSE_REQUEST';
    // Keys vanish between approval and sending.
    const { fingerprint } = await listed('refunds', id);
    const send = jest
      .spyOn(service as unknown as { sendSoon: () => void }, 'sendSoon')
      .mockImplementation(() => undefined);
    await admin('post', `refunds/${id}/approve`, { fingerprint }).expect(200);
    send.mockRestore();
    const [transfer] = await transfersOf(id);
    expect(transfer.status).toBe('QUEUED');
    await admin('post', `transfers/${transfer.id}/cancel`).expect(200);
    expect((await refundRow(id)).status).toBe('FAILED');
    expect((await transfersOf(id))[0].lockKey).toBeNull();
  });

  it('approves everything shown, and nothing else', async () => {
    const good = [await newRefund(), await newRefund(), await newRefund()];
    const unknown = await newRefund({ bankName: '???' });
    const closed = await newRefund({ bankName: 'VRB' });
    const invalid = await newRefund({ accountNumber: '1' });
    const failed = await newRefund({ status: 'FAILED', needsReview: 1 });
    const held = await newRefund();
    await admin('post', `refunds/${held.id}/manual-claim`).expect(200);
    const shown = await preview();
    expect(shown.ids).toEqual(good.map(({ id }) => id));
    expect(shown.skipped).toEqual([
      { id: unknown.id, reason: 'BANK_UNKNOWN' },
      { id: closed.id, reason: 'BANK_UNSUPPORTED' },
      { id: invalid.id, reason: 'ACCOUNT_INVALID' },
    ]);

    const nothing = async () => {
      expect(await rows('SELECT id FROM tb_bank_transfer')).toHaveLength(0);
    };
    // The destination changed after the admin looked.
    await conn.query(
      "UPDATE tb_refund_request SET accountNumber = '7777788888' WHERE id = ?",
      [good[0].id],
    );
    await approveAll(shown).expect(409);
    await nothing();
    const again = await preview();
    await approveAll({ ...again, ids: [...again.ids, failed.id] }).expect(409);
    await approveAll({ ...again, ids: again.ids.slice(1) }).expect(409);
    payos.balance = again.totalAmount - 1;
    const poor = await approveAll(again).expect(409);
    expect((poor.body as { message: string }).message).toContain(
      'còn thiếu 1 VND',
    );
    payos.balance = null;
    await approveAll(again).expect(503);
    await nothing();

    // A newcomer is not part of what was shown; one refusal stops no other.
    const late = await newRefund();
    payos.balance = again.totalAmount;
    payos.refuseAccount = '7777788888';
    const done = await Promise.all(
      adminIds.slice(0, 5).map((id) => approveAll(again, 'refunds', id)),
    );
    expect(done.map(({ status }) => status).sort()).toEqual([
      200, 409, 409, 409, 409,
    ]);
    await refundIs(good[0].id, 'FAILED');
    await refundIs(good[1].id, 'COMPLETED');
    await refundIs(good[2].id, 'COMPLETED');
    expect((await refundRow(late.id)).status).toBe('PENDING');
    expect((await refundRow(held.id)).status).toBe('MANUAL');
    const [money] = await rows<{ sent: string; refunded: string }>(
      `SELECT (SELECT SUM(amount) FROM tb_bank_transfer WHERE status = 'SUCCEEDED') AS sent,
              (SELECT SUM(refundAmount) FROM tb_refund_request WHERE status = 'COMPLETED') AS refunded`,
    );
    expect(money.sent).toBe(money.refunded);
  });

  it('counts queued money when it checks the balance', async () => {
    const first = await newRefund();
    payos.next = 'LOSE_REQUEST';
    await approve(first.id);
    await until(
      async () => (await transfersOf(first.id))[0]?.status === 'SENDING',
    );
    await newRefund();
    const shown = await preview();
    payos.balance = shown.totalAmount;
    await approveAll(shown).expect(409);
  });

  it('pays owners the same way and hides failures from them', async () => {
    const id = await newPayout();
    const noAccount = await newPayout(otherOwnerId);
    await admin('post', `payouts/${id}/approve`, { fingerprint: 'x' }).expect(
      409,
    );
    await setAccount();
    const shown = await preview('payouts');
    expect(shown).toMatchObject({
      ids: [id],
      skipped: [{ id: noAccount, reason: 'NO_BANK_ACCOUNT' }],
    });
    await setAccount(ownerId, '3333344444');
    await approveAll(shown, 'payouts').expect(409);

    payos.next = 'REFUSE';
    await approveAll(await preview('payouts'), 'payouts').expect(200);
    await payoutIs(id, 'FAILED');
    expect((await listed('payouts', id)).transferError).toBe(
      'Sai tài khoản ****',
    );
    expect((await preview('payouts')).ids).toEqual([]);
    const mine = await call(ownerId, 'get', '/owner/payouts?status=PENDING');
    expect(mine.body).toMatchObject({
      data: [{ id, status: 'PENDING' }],
      summary: { pendingAmount: (await payoutRow(id)).amount },
    });
    await call(ownerId, 'get', '/owner/payouts?status=FAILED').expect(400);

    // Taken by hand and given back: still not for approve-all.
    const claimed = await admin('post', `payouts/${id}/claim`).expect(200);
    expect((await approve(id, 'payouts')).status).toBe(409);
    await admin('post', `payouts/${id}/release`, {
      claimVersion: (claimed.body as { claimVersion: number }).claimVersion,
      reason: 'x',
      notTransferred: true,
    }).expect(200);
    expect((await payoutRow(id)).status).toBe('FAILED');

    payos.next = 'PENDING';
    expect((await approve(id, 'payouts')).status).toBe(200);
    await until(
      async () => (await transfersOf(id, 'OWNER_PAYOUT'))[1]?.status === 'SENT',
    );
    // By hand is refused while it runs, even for the admin who approved it.
    const { claimVersion } = await payoutRow(id);
    await admin('post', `payouts/${id}/claim`).expect(409);
    await admin('post', `payouts/${id}/confirm`, {
      claimVersion,
      transferReference: 'FT-HAND',
    }).expect(409);
    await admin('post', `payouts/${id}/release`, {
      claimVersion,
      reason: 'x',
      notTransferred: true,
    }).expect(409);

    // The owner moves on; this transfer keeps the approved account.
    await setAccount(ownerId, '9999900000');
    const running = [...payos.accepted.values()].at(-1)!;
    running.transactions[0].state = 'SUCCEEDED';
    await service.tick();
    expect(await payoutRow(id)).toMatchObject({
      status: 'PAID',
      accountNumber: '3333344444',
      transferReference: running.id,
    });
    expect(await noticeCount(`payout:${id}:paid`)).toBe(1);
  });

  it('lets an admin finish a payout whose reference was typed elsewhere', async () => {
    await setAccount();
    const id = await newPayout();
    payos.next = 'PENDING';
    expect((await approve(id, 'payouts')).status).toBe(200);
    await until(
      async () => (await transfersOf(id, 'OWNER_PAYOUT'))[0]?.status === 'SENT',
    );
    const [transfer] = await transfersOf(id, 'OWNER_PAYOUT');
    const sent = payos.accepted.get(transfer.referenceId)!;
    const other = await newPayout();
    const claimed = await admin('post', `payouts/${other}/claim`).expect(200);
    await admin('post', `payouts/${other}/confirm`, {
      claimVersion: (claimed.body as { claimVersion: number }).claimVersion,
      transferReference: sent.id,
    }).expect(200);

    sent.transactions[0].state = 'SUCCEEDED';
    await makeOld('tb_bank_transfer', 'createdAt', transfer.id, 25);
    await service.tick();
    expect((await payoutRow(id)).status).toBe('PROCESSING');
    await admin('post', `transfers/${transfer.id}/resolve`, {
      outcome: 'SENT',
      transferReference: 'FT-REAL',
      note: 'Đã đối chiếu',
    }).expect(200);
    expect(await payoutRow(id)).toMatchObject({
      status: 'PAID',
      transferReference: 'FT-REAL',
    });
  });

  it('never pays a refund held by hand, whatever happened before', async () => {
    const { id } = await newRefund();
    payos.next = 'REFUSE';
    await approve(id);
    await refundIs(id, 'FAILED');
    payos.next = 'SUCCEEDED';
    expect((await listed('refunds', id)).transferError).toBe(
      'Sai tài khoản ****',
    );
    const claim = () => admin('post', `refunds/${id}/manual-claim`);
    await claim().expect(200);
    await claim().expect(200);
    await call(adminIds[1], 'post', `/admin/refunds/${id}/manual-claim`).expect(
      409,
    );
    await call(adminIds[1], 'post', `/admin/refunds/${id}/manual-release`, {
      notTransferred: true,
    }).expect(403);
    expect((await approve(id)).status).toBe(409);
    await admin('post', `refunds/${id}/manual-release`, {
      notTransferred: true,
    }).expect(200);
    expect((await refundRow(id)).status).toBe('FAILED');
    expect((await preview()).ids).toEqual([]);
    expect((await approve(id)).status).toBe(200);
    await refundIs(id, 'COMPLETED');
    expect((await transfersOf(id)).map(({ status }) => status)).toEqual([
      'FAILED',
      'SUCCEEDED',
    ]);
  });

  it('lets only the guest correct the account, only when asked', async () => {
    const { id, code } = await newRefund();
    const correct = (user = customerId, changes: object = {}) =>
      call(user, 'put', '/transactions/refund-account', {
        bookingCode: code,
        bankBin: '970422',
        accountNumber: '8888 899999',
        accountHolder: 'KHACH MOI',
        ...changes,
      });
    await correct().expect(409);
    const ask = (reason: string) =>
      admin('post', `refunds/${id}/request-bank-update`, { reason });
    await admin('post', `refunds/${id}/request-bank-update`, {}).expect(400);
    await ask('Sai số tài khoản').expect(200);
    expect((await approve(id)).status).toBe(409);
    expect((await preview()).ids).toEqual([]);
    const mine = await call(customerId, 'get', '/booking/me?limit=50');
    expect(
      (mine.body as { data: { bookingCode: string }[] }).data.find(
        ({ bookingCode }) => bookingCode === code,
      ),
    ).toMatchObject({
      refundStatus: 'NEEDS_BANK_INFO',
      refundBankUpdateReason: 'Sai số tài khoản',
    });
    await correct(strangerId).expect(404);
    await correct(customerId, { bankBin: '970421' }).expect(400);
    await correct(customerId, { accountNumber: '1' }).expect(400);
    sendMail.mockClear();
    await correct().expect(200);
    await until(() => Promise.resolve(sendMail.mock.calls.length === 1));
    expect(await refundRow(id)).toMatchObject({
      status: 'PENDING',
      bankBin: '970422',
      bankName: 'MBBank',
      accountNumber: '8888899999',
      adminNote: null,
    });
    // A second round must reach everybody again.
    await ask('Vẫn sai').expect(200);
    await correct().expect(200);
    expect(await noticeCount(`refund:${id}:bank-info:%`)).toBe(2);
    expect(await noticeCount(`refund-request:${id}:updated:%`)).toBe(
      2 * adminIds.length,
    );
    await ask('Lần ba').expect(200);
    await admin('post', `refunds/${id}/cancel-bank-update`).expect(200);
    expect((await refundRow(id)).status).toBe('FAILED');
    await correct().expect(409);
  });

  it('lists banks publicly', async () => {
    const { body } = await request(app.getHttpServer())
      .get('/banks')
      .expect(200);
    expect(body).toContainEqual({ bin: '970427', name: 'VietABank' });
    expect(body).not.toContainEqual(expect.objectContaining({ name: 'VRB' }));
  });

  it('never writes a full account number to logs, notices or emails', async () => {
    const texts = [
      output,
      await rows('SELECT title, message FROM tb_notification'),
      sendMail.mock.calls,
      await rows('SELECT errorMessage FROM tb_bank_transfer'),
    ];
    expect(JSON.stringify(texts)).not.toMatch(
      /55555\d{5}|8888899999|7777788888|3333344444|9999900000|7000011111/,
    );
  });

  it('migrates down and up, but not while money is moving', async () => {
    const { id } = await newRefund({ status: 'FAILED', needsReview: 1 });
    const running = await newRefund();
    payos.next = 'LOSE_REQUEST';
    await approve(running.id);
    await until(
      async () => (await transfersOf(running.id))[0]?.status === 'SENDING',
    );
    await ds.undoLastMigration(); // store-times-in-utc
    await ds.undoLastMigration(); // booking-closure
    await ds.undoLastMigration(); // lowercase-user-email
    await expect(ds.undoLastMigration()).rejects.toThrow('still running');
    await conn.query("UPDATE tb_bank_transfer SET status = 'FAILED'");
    await conn.query(
      "UPDATE tb_refund_request SET status = 'COMPLETED' WHERE id = ?",
      [running.id],
    );
    await ds.undoLastMigration();
    expect((await refundRow(id)).status).toBe('PENDING');
    expect(await rows("SHOW TABLES LIKE 'tb_bank_transfer'")).toHaveLength(0);
    await ds.runMigrations();
    expect(await refundRow(id)).toMatchObject({
      needsReview: 0,
      bankBin: null,
    });
  });
});
