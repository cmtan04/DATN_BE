jest.mock('nanoid', () => ({
  customAlphabet: () => () => 'UC13LIVE01',
}));

import { randomUUID } from 'node:crypto';
import * as dotenv from 'dotenv';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { createConnection, type Connection } from 'mysql2/promise';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { undoDownTo } from './undo-down-to';
import { initializeTransactionalContext } from 'typeorm-transactional';
import { BookingStatus, PaymentStatus } from '@/assets/enum/payment.enum';
import { PAYMENT_GATEWAY } from '@/common/interfaces/payment-gateway.interface';
import {
  PAYOUT_GATEWAY,
  type PayoutRequest,
} from '@/common/interfaces/payout-gateway.interface';
import { BankTransferScheduler } from '@/services/bank-transfer.scheduler';
import type { BookingClosureService } from '@/services/booking-closure.service';
import { BookingExpirationScheduler } from '@/services/booking-expiration.scheduler';
import { MailService } from '@/services/mail.service';

const describeLive = process.env.LIVE_E2E === '1' ? describe : describe.skip;
const { CREATED, PENDING_PAYMENT, CONFIRMED, CANCELLED, COMPLETED } =
  BookingStatus;
const { CHECKED_IN, NO_SHOW } = BookingStatus;
const HOUR = 3_600_000;
const DEPOSIT = 150_001;
const TOTAL = 1_000_000;

describeLive('UC-13 live MySQL closing bookings', () => {
  const tag = randomUUID().replaceAll('-', '');
  const schema = `uc13_be_e2e_${tag}`;
  let conn: Connection;
  let ds: DataSource;
  let app: INestApplication;
  let closure: BookingClosureService;
  let customerId = 0;
  let strangerId = 0;
  let ownerId = 0;
  let otherOwnerId = 0;
  let adminId = 0;
  let locationId = 0;
  let sequence = 0;
  const tokens = new Map<number, string>();
  const sendMail = jest.fn().mockResolvedValue(undefined);
  const cancelPaymentLink = jest.fn();
  const sent: PayoutRequest[] = [];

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
        email: `e2e-uc13-${label}-${tag}@example.test`,
        password: 'x',
        userRole,
        status: 0,
        isEmailVerified: 1,
        userProfileId: await insert('tb_user_profile', {
          fullName: `E2E ${label}`,
          phoneNumber: '0912345678',
        }),
      });
    adminId = await seedUser('admin', 0);
    ownerId = await seedUser('owner', 1);
    otherOwnerId = await seedUser('owner-2', 1);
    customerId = await seedUser('customer', 2);
    strangerId = await seedUser('stranger', 2);

    initializeTransactionalContext();
    /* eslint-disable @typescript-eslint/no-require-imports */
    const { AppModule } =
      require('@/app.module') as typeof import('@/app.module');
    const { BookingClosureService: Closure } =
      require('@/services/booking-closure.service') as typeof import('@/services/booking-closure.service');
    /* eslint-enable @typescript-eslint/no-require-imports */
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailService)
      .useValue({ sendMail })
      .overrideProvider(PAYMENT_GATEWAY)
      .useValue({
        cancelPaymentLink,
        retrievePaymentLink: jest.fn().mockRejectedValue(new Error('down')),
      })
      .overrideProvider(PAYOUT_GATEWAY)
      .useValue({
        channel: 'channel-live',
        getBalance: () =>
          Promise.resolve({ balance: 1e9, accountNumber: '7000011111' }),
        findByReference: () => Promise.resolve([]),
        create: (body: PayoutRequest) => {
          sent.push(body);
          return Promise.resolve({
            id: 'gw-' + body.referenceId,
            referenceId: body.referenceId,
            state: 'SUCCEEDED',
            transactions: [
              {
                state: 'SUCCEEDED',
                amount: body.amount,
                bankBin: body.bankBin,
                accountNumber: body.accountNumber,
                recipientName: null,
                bankReference: 'FT-' + body.referenceId,
                errorMessage: null,
              },
            ],
          });
        },
      })
      // The tests start both jobs themselves.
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
    closure = app.get(Closure, { strict: false });

    const jwt = app.get(JwtService, { strict: false });
    const sign = (id: number, aud: string) =>
      tokens.set(
        id,
        jwt.sign({ sub: id, aud, jti: randomUUID(), tokenType: 'access' }),
      );
    [adminId, ownerId, otherOwnerId].forEach((id) => sign(id, 'cms'));
    [customerId, strangerId].forEach((id) => sign(id, 'client'));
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
    for (const table of [
      'tb_bank_transfer',
      'tb_refund_request',
      'tb_owner_payout',
      'tb_payment',
      'tb_location_review',
      'tb_notification',
      'tb_booking',
    ])
      await conn.query(`DELETE FROM ${table}`);
    locationId = await insert('tb_location', {
      name: 'UC13 Villa',
      description: 'Test',
      price: TOTAL,
      priceUnit: 'đêm',
      hourlyPrice: 200000,
      nightlyPrice: TOTAL,
      minHours: 2,
      bufferMinutes: 30,
      area: 60,
      maxGuestCount: 4,
      quantity: 9,
      isActive: 1,
      isLocked: 0,
      ownerId,
      locationTypeId: 1,
      locationAddressId: 1,
    });
    sent.length = 0;
    sendMail.mockClear();
    cancelPaymentLink.mockReset().mockResolvedValue({ status: 'CANCELLED' });
  });

  type Method = 'get' | 'post' | 'put' | 'patch';
  const call = (userId: number, method: Method, url: string, body?: object) =>
    request(app.getHttpServer())
      [method](url)
      .set('Authorization', `Bearer ${tokens.get(userId)}`)
      .send(body);
  const admin = (method: Method, url: string, body?: object) =>
    call(adminId, method, '/admin/' + url, body);
  const rows = async <T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> => (await conn.query(sql, params))[0] as T[];
  const bookingRow = async (id: number) =>
    (await rows('SELECT * FROM tb_booking WHERE id = ?', [id]))[0];
  const refundsOf = (id: number) =>
    rows('SELECT * FROM tb_refund_request WHERE bookingId = ?', [id]);
  const payoutsOf = (id: number) =>
    rows<{ id: number; amount: number }>(
      'SELECT * FROM tb_owner_payout WHERE bookingId = ?',
      [id],
    );
  const noticesOf = (userId: number, bookingId: number) =>
    rows<{ type: string; message: string }>(
      'SELECT type, message FROM tb_notification WHERE userId = ? AND eventKey LIKE ?',
      [userId, `booking:${bookingId}:%`],
    );
  const until = async (check: () => Promise<boolean> | boolean) => {
    for (let i = 0; i < 200; i++) {
      if (await check()) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error('condition not reached');
  };

  /** An hourly stay whose end lies `endsIn` hours from now. */
  const newBooking = async (
    status: BookingStatus,
    endsIn: number,
    changes: object = {},
  ) => {
    const endTime = new Date(Date.now() + endsIn * HOUR);
    const startTime = new Date(endTime.getTime() - 2 * HOUR);
    const number = ++sequence;
    const code = `BK13${number}${tag.slice(0, 8)}`.toUpperCase();
    const day = (date: Date) =>
      new Date(date.getTime() + 7 * HOUR).toISOString().slice(0, 10);
    const id = await insert('tb_booking', {
      userId: customerId,
      locationId,
      bookingCode: code,
      bookingType: 'HOURLY',
      startDate: day(startTime),
      endDate: day(endTime),
      startTime,
      endTime,
      roomNumber: 1,
      status,
      totalAmount: TOTAL,
      quotedDepositAmount: DEPOSIT,
      currency: 'vnd',
      holdExpiresAt: new Date(Date.now() + HOUR),
      createdAt: new Date(),
      ...changes,
    });
    const unpaid = [CREATED, PENDING_PAYMENT].includes(status);
    await insert('tb_payment', {
      userId: customerId,
      bookingId: id,
      payosOrderCode: 13_000 + number,
      amount: DEPOSIT,
      status: unpaid ? PaymentStatus.UNPAID : PaymentStatus.PAID,
      paidAt: unpaid ? null : new Date(),
    });
    return { id, code };
  };
  const shift = (id: number, column: string, hours: number) =>
    conn.query(
      `UPDATE tb_booking SET ${column} = DATE_SUB(${column}, INTERVAL ? HOUR) WHERE id = ?`,
      [hours, id],
    );
  const cancel = (id: number, reason = 'Phòng hỏng') =>
    admin('post', `bookings/${id}/cancel`, { reason });
  const report = (code: string, owner = ownerId) =>
    call(owner, 'post', `/owner/bookings/${code}/no-show`);
  const claim = (code: string, user = customerId, note = 'Tôi có ảnh') =>
    call(user, 'post', `/booking/${code}/arrival-claim`, { note });
  const decide = (id: number, guestStayed: boolean) =>
    admin('post', `bookings/${id}/no-show-decision`, {
      guestStayed,
      note: 'Đã xem ảnh',
    });
  const myBooking = async (id: number) => {
    const { body } = await call(
      customerId,
      'get',
      '/booking/me?limit=100',
    ).expect(200);
    return (body as { data: { id: number }[] }).data.find(
      (row) => row.id === id,
    );
  };

  describe('admin cancellation', () => {
    it('refunds the whole deposit, waits for the account, then pays as usual', async () => {
      const { id, code } = await newBooking(CONFIRMED, 12);
      const { body } = await cancel(id).expect(200);
      expect(body).toMatchObject({
        bookingCode: code,
        bookingStatus: CANCELLED,
        refundAmount: DEPOSIT,
      });
      expect(await bookingRow(id)).toMatchObject({
        status: CANCELLED,
        cancelledBy: adminId,
        cancelReason: 'Phòng hỏng',
        note: null,
      });
      const [refund] = await refundsOf(id);
      expect(refund).toMatchObject({
        status: 'NEEDS_BANK_INFO',
        refundAmount: DEPOSIT,
        cancellationFee: 0,
        accountNumber: '',
      });
      expect(await payoutsOf(id)).toHaveLength(0);
      expect(await myBooking(id)).toMatchObject({
        cancelledByAdmin: true,
        cancelReason: 'Phòng hỏng',
        refundStatus: 'NEEDS_BANK_INFO',
        refundBankUpdateReason: 'Phòng hỏng',
      });
      for (const [user, type] of [
        [customerId, 'REFUND_BANK_INFO_REQUIRED'],
        [ownerId, 'BOOKING_CANCELLED'],
      ] as const) {
        const [notice] = await noticesOf(user, id);
        expect(notice.type).toBe(type);
        expect(notice.message).toContain('Phòng hỏng');
      }
      await until(() => sendMail.mock.calls.length === 1);

      // No way around the missing account, and none to refuse the refund.
      const refundUrl = `refunds/${Number(refund.id)}`;
      await admin('post', `${refundUrl}/approve`, {
        fingerprint: 'a'.repeat(64),
      }).expect((res) => {
        if (res.status < 400) throw new Error('empty account was accepted');
      });
      await admin('post', `${refundUrl}/cancel-bank-update`).expect(409);
      expect(sent).toHaveLength(0);

      await call(customerId, 'put', '/transactions/refund-account', {
        bookingCode: code,
        bankBin: '970436',
        accountNumber: '0123456789',
        accountHolder: 'KHACH',
      }).expect(200);
      expect((await refundsOf(id))[0]).toMatchObject({
        status: 'PENDING',
        bankBin: '970436',
      });
      await admin('patch', refundUrl, {
        status: 'REJECTED',
        adminNote: 'x',
      }).expect(409);
    });

    it('never lets an admin refuse money that came after the booking closed', async () => {
      const { id, code } = await newBooking(PENDING_PAYMENT, 60);
      cancelPaymentLink.mockResolvedValue({
        status: 'CANCELLED',
        transactions: [
          { amount: DEPOSIT, transactionDateTime: '2030-01-01 00:00:00' },
        ],
      });
      await call(customerId, 'post', '/transactions/cancel-booking', {
        bookingCode: code,
      }).expect(201);
      const [refund] = await refundsOf(id);
      expect(refund).toMatchObject({
        status: 'NEEDS_BANK_INFO',
        refundAmount: DEPOSIT,
      });
      await admin('patch', `refunds/${Number(refund.id)}`, {
        status: 'REJECTED',
        adminNote: 'x',
      }).expect(409);
      expect(await payoutsOf(id)).toHaveLength(0);
    });

    it('gives the nights back and closes the payment link of an unpaid booking', async () => {
      const { id } = await newBooking(PENDING_PAYMENT, 60, {
        bookingType: 'NIGHTLY',
        startDate: '2099-01-01',
        endDate: '2099-01-03',
        startTime: null,
        endTime: null,
        roomNumber: 2,
      });
      await conn.query('INSERT INTO tb_location_availability VALUES ?', [
        [
          [locationId, '2099-01-01', 3],
          [locationId, '2099-01-02', 2],
          [locationId, '2099-01-03', 1],
        ],
      ]);
      cancelPaymentLink.mockRejectedValue(new Error('payOS is down'));
      const { body } = await cancel(id).expect(200);
      expect(body).toMatchObject({ refundAmount: 0, refundRequestId: null });
      expect(cancelPaymentLink).toHaveBeenCalledTimes(1);
      const left = await rows<{ bookedCount: number }>(
        'SELECT bookedCount FROM tb_location_availability WHERE locationId = ? ORDER BY date',
        [locationId],
      );
      expect(left.map(({ bookedCount }) => bookedCount)).toEqual([1, 0, 1]);
      expect(await refundsOf(id)).toHaveLength(0);
      expect(await noticesOf(customerId, id)).toMatchObject([
        { type: 'BOOKING_CANCELLED' },
      ]);
    });

    it('checks the role, the reason and the status', async () => {
      const { id } = await newBooking(CONFIRMED, 12);
      const url = `/admin/bookings/${id}/cancel`;
      for (const user of [ownerId, customerId])
        await call(user, 'post', url, { reason: 'x' }).expect(403);
      for (const reason of [undefined, '   ', 'a'.repeat(501)])
        await admin('post', `bookings/${id}/cancel`, { reason }).expect(400);
      expect(await bookingRow(id)).toMatchObject({ status: CONFIRMED });
      await admin('post', 'bookings/999999/cancel', { reason: 'x' }).expect(
        404,
      );

      const staying = await newBooking(CHECKED_IN, 1);
      await cancel(staying.id).expect(200);
      expect(await refundsOf(staying.id)).toHaveLength(1);
      await cancel(staying.id).expect(409);
      const done = await newBooking(COMPLETED, -30);
      await cancel(done.id).expect(409);
      const closed = await newBooking(NO_SHOW, -60, { noShowState: 'CLOSED' });
      await cancel(closed.id).expect(409);
    });

    it('lets exactly one of many simultaneous actions win', async () => {
      const { id, code } = await newBooking(CONFIRMED, 1);
      const bank = {
        bankBin: '970436',
        accountNumber: '0123456789',
        accountHolder: 'KHACH',
      };
      const results = await Promise.all(
        Array.from({ length: 20 }, (_, i) =>
          i % 3 === 0
            ? cancel(id)
            : i % 3 === 1
              ? call(customerId, 'post', '/transactions/cancel-booking', {
                  bookingCode: code,
                  ...bank,
                })
              : call(ownerId, 'post', '/booking/check-in', {
                  bookingCode: code,
                }),
        ),
      );
      const { status } = await bookingRow(id);
      const cancelled = results.filter(
        ({ body }) =>
          (body as { bookingStatus?: number }).bookingStatus === CANCELLED,
      );
      // A check-in may come first; an admin can still cancel after it.
      expect(status).toBe(CANCELLED);
      expect(cancelled).toHaveLength(1);
      const refunds = await refundsOf(id);
      expect(refunds.length + (await payoutsOf(id)).length).toBe(1);
    });

    it('finds bookings and counts disputes and reports', async () => {
      await newBooking(CONFIRMED, 12);
      const disputed = await newBooking(NO_SHOW, -30, {
        noShowState: 'DISPUTED',
        noShowBy: ownerId,
        arrivalNote: 'Tôi ở đây',
      });
      await newBooking(COMPLETED, -30, { noShowBy: ownerId });
      await newBooking(COMPLETED, -30);
      type Page = {
        data: Record<string, unknown>[];
        meta: { total: number; disputedCount: number };
      };
      const find = async (query: string) =>
        (await admin('get', 'bookings?' + query).expect(200)).body as Page;
      for (const query of [
        'noShowState=DISPUTED',
        'status=6',
        'search=' + disputed.code.toLowerCase(),
      ]) {
        const { data, meta } = await find(query);
        expect(meta.total).toBe(1);
        expect(data[0]).toMatchObject({
          id: disputed.id,
          noShowReportedByOwner: true,
          arrivalNote: 'Tôi ở đây',
          depositAmount: DEPOSIT,
          cancelledByAdmin: false,
          guest: { id: customerId },
          owner: { id: ownerId, reportedNoShowCount: 2, finishedCount: 3 },
        });
      }
      const all = await find(`locationId=${locationId}&status=2`);
      expect(all.meta).toMatchObject({ total: 1, disputedCount: 1 });
      expect((await find('search=e2e-uc13-customer')).meta.total).toBe(4);
      await admin('get', 'bookings?status=7').expect(400);
      await call(ownerId, 'get', '/admin/bookings').expect(403);
    });
  });

  describe('locking a place', () => {
    const lock = (body: object = {}) =>
      admin('patch', `locations/${locationId}/status`, {
        isLocked: true,
        lockReason: 'Vi phạm',
        ...body,
      });

    it('previews, keeps by default, then cancels exactly what was previewed', async () => {
      const future = await newBooking(CONFIRMED, 48);
      const started = await newBooking(CONFIRMED, 1);
      const unpaid = await newBooking(PENDING_PAYMENT, 48);
      const staying = await newBooking(CHECKED_IN, 1);
      const past = await newBooking(CONFIRMED, -1);
      const { body } = await admin(
        'get',
        `locations/${locationId}/upcoming-bookings`,
      ).expect(200);
      expect(body).toEqual({
        count: 3,
        paidCount: 2,
        depositTotal: 2 * DEPOSIT,
      });

      await lock().expect(200);
      expect(await bookingRow(future.id)).toMatchObject({ status: CONFIRMED });

      const locked = await lock({ cancelBookings: true }).expect(200);
      expect(locked.body).toMatchObject({
        isLocked: true,
        bookings: { cancelled: 3, failed: [], remaining: 0 },
      });
      for (const { id } of [future, started, unpaid])
        expect(await bookingRow(id)).toMatchObject({
          status: CANCELLED,
          cancelReason: 'Vi phạm',
        });
      expect(await bookingRow(staying.id)).toMatchObject({
        status: CHECKED_IN,
      });
      expect(await bookingRow(past.id)).toMatchObject({ status: CONFIRMED });
      // Left to the scheduler, and the owner heard about the lock only once.
      expect(cancelPaymentLink).not.toHaveBeenCalled();
      expect(
        await rows(
          "SELECT id FROM tb_notification WHERE eventKey LIKE 'location-lock:%'",
        ),
      ).toHaveLength(1);
    });

    it('leaves a guest alone who checks in while others are cancelled', async () => {
      const first = await newBooking(CONFIRMED, 48);
      const arriving = await newBooking(CONFIRMED, 1);
      const late = await newBooking(CONFIRMED, 48);
      // Checks the second guest in the moment the first refund is created.
      await conn.query(
        `CREATE TRIGGER uc13_arrive AFTER INSERT ON tb_refund_request FOR EACH ROW
         UPDATE tb_booking SET status = ${CHECKED_IN} WHERE id = ${arriving.id}`,
      );
      try {
        const { body } = await lock({ cancelBookings: true }).expect(200);
        expect(body).toMatchObject({
          bookings: { cancelled: 2, failed: [], remaining: 0 },
        });
      } finally {
        await conn.query('DROP TRIGGER uc13_arrive');
      }
      expect(await bookingRow(arriving.id)).toMatchObject({
        status: CHECKED_IN,
      });
      expect(await refundsOf(arriving.id)).toHaveLength(0);
      for (const { id } of [first, late])
        expect(await bookingRow(id)).toMatchObject({ status: CANCELLED });
    });

    it('goes on when one booking cannot be cancelled', async () => {
      const broken = await newBooking(CONFIRMED, 48);
      await conn.query('DELETE FROM tb_payment WHERE bookingId = ?', [
        broken.id,
      ]);
      const good = await newBooking(CONFIRMED, 48);
      const { body } = await lock({ cancelBookings: true }).expect(200);
      expect(body).toMatchObject({
        bookings: { cancelled: 1, failed: [broken.id], remaining: 1 },
      });
      expect(await bookingRow(good.id)).toMatchObject({ status: CANCELLED });
    });
  });

  describe('no-show', () => {
    it('shares half of the deposit only after 24 silent hours', async () => {
      const { id, code } = await newBooking(CONFIRMED, -1);
      const list = async () =>
        (await call(ownerId, 'get', '/owner/bookings').expect(200)).body as {
          data: Record<string, unknown>[];
          statusCounts: Record<string, number>;
        };
      expect((await list()).data[0]).toMatchObject({ canReportNoShow: true });
      await report(code, otherOwnerId).expect(404);
      await call(customerId, 'post', `/owner/bookings/${code}/no-show`).expect(
        403,
      );
      const { body } = await report(code).expect(200);
      expect(body).toMatchObject({
        status: NO_SHOW,
        noShowState: 'WAITING_GUEST',
      });
      await report(code).expect(409);
      expect(await myBooking(id)).toMatchObject({
        canClaimArrival: true,
        guestDeadline: expect.any(String) as string,
      });
      const [notice] = await noticesOf(customerId, id);
      expect(notice.message).toContain('Tôi đã đến');
      await until(() => sendMail.mock.calls.length === 1);

      await closure.closeDueBookings();
      expect(await payoutsOf(id)).toHaveLength(0);
      await shift(id, 'noShowAt', 25);
      // Two servers at once.
      await Promise.all([
        closure.closeDueBookings(),
        closure.closeDueBookings(),
        closure.closeDueBookings(),
      ]);
      expect(await bookingRow(id)).toMatchObject({
        status: NO_SHOW,
        noShowState: 'CLOSED',
        noShowBy: ownerId,
      });
      const payouts = await payoutsOf(id);
      expect(payouts).toMatchObject([{ amount: 75_000 }]);
      expect(await refundsOf(id)).toHaveLength(0);
      await claim(code).expect(409);
      await cancel(id).expect(409);

      const { data, statusCounts } = await list();
      expect(data[0]).toMatchObject({
        status: NO_SHOW,
        noShowState: 'CLOSED',
        canReportNoShow: false,
      });
      expect(statusCounts.no_show).toBe(1);

      // Never part of approve-all, but payable on its own.
      await insertAccount();
      const preview = (
        await admin('get', 'payouts/approval-preview').expect(200)
      ).body as { ids: number[]; skipped: object[] };
      expect(preview).toMatchObject({
        ids: [],
        skipped: [{ id: payouts[0].id, reason: 'NO_SHOW_REVIEW' }],
      });
      const row = (
        (await admin('get', 'payouts').expect(200)).body as {
          data: Record<string, unknown>[];
        }
      ).data[0];
      expect(row).toMatchObject({
        source: 'NO_SHOW',
        guestReplied: false,
        ownerReportedNoShowCount: 1,
        ownerFinishedCount: 1,
      });
      await admin('post', 'payouts/approve-all', {
        ids: [payouts[0].id],
        fingerprint: row.fingerprint,
      }).expect(409);
      await admin('post', `payouts/${payouts[0].id}/approve`, {
        fingerprint: row.fingerprint,
      }).expect(200);
      await until(async () => {
        const [paid] = await rows<{ status: string }>(
          'SELECT status FROM tb_owner_payout',
        );
        return paid.status === 'PAID';
      });
      expect(sent[0].description).toBe(
        `STAYHUB KHONG DEN ${payouts[0].id}`.slice(0, 25),
      );
      const [paidNotice] = await rows<{ title: string }>(
        "SELECT title FROM tb_notification WHERE eventKey LIKE 'payout:%:paid'",
      );
      expect(paidNotice.title).toContain('không đến');
    });
    const insertAccount = async () => {
      await conn.query('DELETE FROM tb_owner_bank_account');
      await insert('tb_owner_bank_account', {
        ownerId,
        bankBin: '970436',
        accountNumber: '1111122222',
        accountHolder: 'CHU NHA',
        changedAt: new Date(),
      });
    };

    it('lets the admin settle a dispute in all three ways', async () => {
      const dispute = async () => {
        const booking = await newBooking(CONFIRMED, -1);
        await report(booking.code).expect(200);
        await decide(booking.id, true).expect(409);
        await claim(booking.code, strangerId).expect(404);
        await claim(booking.code, customerId, ' ').expect(400);
        await claim(booking.code).expect(200);
        await claim(booking.code).expect(409);
        await shift(booking.id, 'noShowAt', 100);
        await closure.closeDueBookings();
        expect(await bookingRow(booking.id)).toMatchObject({
          noShowState: 'DISPUTED',
        });
        expect(await noticesOf(adminId, booking.id)).toHaveLength(1);
        return booking;
      };
      const stayed = await dispute();
      const { body: detail } = await call(
        ownerId,
        'get',
        `/owner/bookings/${stayed.code}`,
      ).expect(200);
      expect(JSON.stringify(detail)).not.toContain('Tôi có ảnh');
      await call(ownerId, 'post', `/admin/bookings/${stayed.id}/cancel`, {
        reason: 'x',
      }).expect(403);
      await decide(stayed.id, true).expect(200);
      const row = await bookingRow(stayed.id);
      expect(row).toMatchObject({
        status: COMPLETED,
        noShowState: null,
        noShowBy: ownerId,
        noShowDecidedBy: adminId,
      });
      expect(row.checkedOutAt).toEqual(row.endTime);
      expect(await payoutsOf(stayed.id)).toHaveLength(0);
      const review = { bookingId: stayed.id, rating: 1, content: 'Tệ' };
      await call(customerId, 'post', '/location-reviews', review).expect(201);

      const absent = await dispute();
      await decide(absent.id, false).expect(200);
      expect(await payoutsOf(absent.id)).toHaveLength(1);
      await call(customerId, 'post', '/location-reviews', {
        ...review,
        bookingId: absent.id,
      }).expect(400);

      const refused = await dispute();
      await cancel(refused.id).expect(200);
      expect(await bookingRow(refused.id)).toMatchObject({
        status: CANCELLED,
        noShowState: null,
      });
      expect(await refundsOf(refused.id)).toMatchObject([
        { refundAmount: DEPOSIT },
      ]);
      expect(await payoutsOf(refused.id)).toHaveLength(0);
      await decide(refused.id, false).expect(409);

      // Overturned reports still count against the owner.
      const { body } = await admin('get', 'payouts').expect(200);
      expect((body as { data: object[] }).data[0]).toMatchObject({
        guestReplied: true,
        ownerReportedNoShowCount: 3,
        ownerFinishedCount: 3,
      });
    });

    it('closes unreported bookings without a share, older ones included', async () => {
      const old = await newBooking(CONFIRMED, -2000);
      const nightly = await newBooking(CONFIRMED, -100, {
        bookingType: 'NIGHTLY',
        startTime: null,
        endTime: null,
        startDate: '2026-01-01',
        endDate: '2026-01-02',
      });
      const recent = await newBooking(CONFIRMED, -23);
      await report(old.code).expect(409);
      await closure.closeDueBookings();
      for (const { id } of [old, nightly])
        expect(await bookingRow(id)).toMatchObject({
          status: NO_SHOW,
          noShowState: 'WAITING_GUEST',
          noShowBy: null,
        });
      expect(await bookingRow(recent.id)).toMatchObject({ status: CONFIRMED });
      await claim(old.code).expect(200);
      await decide(old.id, false).expect(200);
      await shift(nightly.id, 'noShowAt', 25);
      await closure.closeDueBookings();
      expect(await bookingRow(nightly.id)).toMatchObject({
        noShowState: 'CLOSED',
      });
      expect(await rows('SELECT id FROM tb_owner_payout')).toHaveLength(0);
      expect(sendMail).not.toHaveBeenCalled();
    });

    it('settles at most once when the guest answers at the last second', async () => {
      const made = await Promise.all(
        Array.from({ length: 10 }, () => newBooking(CONFIRMED, -1)),
      );
      for (const { id, code } of made) {
        await report(code).expect(200);
        await shift(id, 'noShowAt', 25);
      }
      await Promise.all([
        closure.closeDueBookings(),
        ...made.map(({ code }) => claim(code)),
        closure.closeDueBookings(),
      ]);
      for (const { id } of made) {
        const { noShowState } = await bookingRow(id);
        expect(await payoutsOf(id)).toHaveLength(
          noShowState === 'CLOSED' ? 1 : 0,
        );
        expect(['CLOSED', 'DISPUTED']).toContain(noShowState);
      }
    });

    it('works through more than one page and skips a broken booking', async () => {
      const first = await newBooking(CONFIRMED, -30);
      const bulk = Array.from({ length: 205 }, (_, i) => [
        customerId,
        locationId,
        `BULK${i}${tag.slice(0, 8)}`,
        'NIGHTLY',
        '2026-01-01',
        '2026-01-02',
        1,
        CONFIRMED,
        TOTAL,
        'vnd',
      ]);
      await conn.query(
        `INSERT INTO tb_booking (userId, locationId, bookingCode, bookingType, startDate, endDate, roomNumber, status, totalAmount, currency) VALUES ?`,
        [bulk],
      );
      await conn.query(
        `CREATE TRIGGER uc13_broken BEFORE UPDATE ON tb_booking FOR EACH ROW
         IF NEW.id = ${first.id} THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'broken'; END IF`,
      );
      try {
        await closure.closeDueBookings();
      } finally {
        await conn.query('DROP TRIGGER uc13_broken');
      }
      const open = () =>
        rows<{ id: number }>('SELECT id FROM tb_booking WHERE status = ?', [
          CONFIRMED,
        ]);
      expect(await open()).toEqual([{ id: first.id }]);
      await closure.closeDueBookings();
      expect(await open()).toEqual([]);
    }, 60_000);

    it('refuses a guest who cancels after the stay or answers with a cancellation', async () => {
      const over = await newBooking(CONFIRMED, -1);
      const guestCancel = (bookingCode: string) =>
        call(customerId, 'post', '/transactions/cancel-booking', {
          bookingCode,
          reason: 'a'.repeat(501),
        });
      await guestCancel(over.code).expect(409);
      for (const noShowState of ['WAITING_GUEST', 'DISPUTED', 'CLOSED']) {
        const { code } = await newBooking(NO_SHOW, -2, {
          noShowState,
          noShowAt: new Date(),
        });
        await guestCancel(code).expect(400);
      }
      await call(ownerId, 'post', '/booking/check-in', {
        bookingCode: (await newBooking(NO_SHOW, 1, { noShowAt: new Date() }))
          .code,
      }).expect(409);
      expect(await rows('SELECT id FROM tb_owner_payout')).toHaveLength(0);
      const long = await newBooking(CONFIRMED, 3);
      await guestCancel(long.code).expect(201);
      const seen = await call(
        ownerId,
        'get',
        `/owner/bookings/${long.code}`,
      ).expect(200);
      expect(seen.body).toMatchObject({ cancelReason: null });
      expect(await myBooking(long.id)).toMatchObject({
        cancelledByAdmin: false,
        cancelReason: 'a'.repeat(500),
      });
    });
  });

  it('completes a forgotten check-out on the booked day, once', async () => {
    const forgotten = await newBooking(CHECKED_IN, -49);
    const recent = await newBooking(CHECKED_IN, -23);
    await Promise.all([
      closure.closeDueBookings(),
      call(ownerId, 'post', '/booking/complete', {
        bookingCode: recent.code,
      }).expect(200),
      closure.closeDueBookings(),
    ]);
    const row = await bookingRow(forgotten.id);
    expect(row.status).toBe(COMPLETED);
    expect(row.checkedOutAt).toEqual(row.endTime);
    expect(await noticesOf(customerId, forgotten.id)).toHaveLength(1);
    expect(await bookingRow(recent.id)).toMatchObject({ status: COMPLETED });
    await call(customerId, 'post', '/location-reviews', {
      bookingId: forgotten.id,
      rating: 5,
      content: 'Tốt',
    }).expect(201);

    const day = new Date((row.endTime as Date).getTime() + 7 * HOUR)
      .toISOString()
      .slice(0, 10);
    const { body } = await call(
      ownerId,
      'get',
      `/owner/reports/revenue?fromDate=${day}&toDate=${day}`,
    ).expect(200);
    expect(body).toMatchObject({ completedRevenue: TOTAL - DEPOSIT });
  });

  it('accounts for every dong of every closed deposit', async () => {
    const cancelled = await newBooking(CONFIRMED, 12);
    await cancel(cancelled.id).expect(200);
    const absent = await newBooking(CONFIRMED, -1);
    await report(absent.code).expect(200);
    const unreported = await newBooking(CONFIRMED, -30);
    await closure.closeDueBookings();
    for (const { id } of [absent, unreported]) await shift(id, 'noShowAt', 25);
    await closure.closeDueBookings();
    // Only a finished transfer lowers the revenue of the platform.
    await conn.query(
      "UPDATE tb_refund_request SET status = 'COMPLETED', processedAt = UTC_TIMESTAMP()",
    );

    const day = (offset: number) =>
      new Date(Date.now() + 7 * HOUR + offset * 24 * HOUR)
        .toISOString()
        .slice(0, 10);
    const { body: dashboard } = await call(
      ownerId,
      'get',
      `/owner/dashboard?fromDate=${day(-3)}&toDate=${day(0)}&locationId=${locationId}`,
    ).expect(200);
    // Two rooms kept for guests who never came, out of 9 rooms over 4 days.
    expect(
      (dashboard as { occupancyRate: number }).occupancyRate,
    ).toBeGreaterThan(0);
    const share = Math.floor(DEPOSIT / 2);
    expect(dashboard).toMatchObject({
      cancellationRevenue: share,
      statusCounts: { no_show: 2, cancelled: 1 },
    });
    const { body: overview } = await admin('get', 'reports/overview').expect(
      200,
    );
    expect((overview as { totalRevenue: number }).totalRevenue).toBe(
      3 * DEPOSIT - DEPOSIT - share,
    );
  });

  it('reverts the migration only when no booking is a no-show', async () => {
    const { id } = await newBooking(NO_SHOW, -1);
    await undoDownTo(ds, 'BookingClosure');
    await expect(ds.undoLastMigration()).rejects.toThrow('NO_SHOW');
    await conn.query('UPDATE tb_booking SET status = 4 WHERE id = ?', [id]);
    await ds.undoLastMigration();
    expect(await bookingRow(id)).not.toHaveProperty('noShowState');
    await ds.runMigrations();
    expect(await bookingRow(id)).toMatchObject({ noShowState: null });
  });
});
