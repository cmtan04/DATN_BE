let codes = 0;
jest.mock('nanoid', () => ({
  customAlphabet: () => () => `UC16${String(++codes).padStart(6, '0')}`,
}));

import { randomUUID } from 'node:crypto';
import * as dotenv from 'dotenv';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { Message } from 'firebase-admin/messaging';
import { createConnection, type Connection } from 'mysql2/promise';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { initializeTransactionalContext } from 'typeorm-transactional';
import { BookingStatus, PaymentStatus } from '@/assets/enum/payment.enum';
import { PAYMENT_GATEWAY } from '@/common/interfaces/payment-gateway.interface';
import { BankTransferScheduler } from '@/services/bank-transfer.scheduler';
import { BookingExpirationScheduler } from '@/services/booking-expiration.scheduler';
import type { BookingProcessService } from '@/services/bookingProcess.service';
import { MailService } from '@/services/mail.service';
import { FcmNotificationGateway } from '@/services/notification-push.service';
import { undoDownTo } from './undo-down-to';

const describeLive = process.env.LIVE_E2E === '1' ? describe : describe.skip;
const { PENDING_PAYMENT, CONFIRMED } = BookingStatus;
const HOUR = 3_600_000;
const DEPOSIT = 150_000;
const TOTAL = 1_000_000;

interface Notice {
  id: number;
  type: string;
  title: string;
  message: string;
  bookingCode: string | null;
  locationId: number | null;
  audience: 'client' | 'cms' | null;
}

describeLive('016 push content and tap targets (live MySQL)', () => {
  const tag = randomUUID().replaceAll('-', '');
  const schema = `uc16_be_e2e_${tag}`;
  let conn: Connection;
  let ds: DataSource;
  let app: INestApplication;
  let bookings: BookingProcessService;
  let customerId = 0;
  let ownerId = 0;
  let adminId = 0;
  let locationId = 0;
  let sequence = 0;
  const tokens = new Map<number, string>();
  const pushed: Message[] = [];
  const cancelPaymentLink = jest.fn();

  const insert = async (table: string, row: object) => {
    const [result] = await conn.query(`INSERT INTO ${table} SET ?`, [row]);
    return (result as { insertId: number }).insertId;
  };
  const rows = async <T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ): Promise<T[]> => (await conn.query(sql, params))[0] as T[];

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
        email: `e2e-uc16-${label}-${tag}@example.test`,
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
    customerId = await seedUser('customer', 2);
    for (const userId of [customerId, ownerId])
      await insert('tb_user_device_token', {
        userId,
        token: `e2e-uc16-${userId}`,
        platform: 'android',
        provider: 'fcm',
      });
    locationId = await insert('tb_location', {
      name: 'UC16 Villa',
      price: TOTAL,
      priceUnit: 'đêm',
      hourlyPrice: 200000,
      nightlyPrice: TOTAL,
      minHours: 2,
      bufferMinutes: 30,
      area: 60,
      maxGuestCount: 4,
      quantity: 50,
      isActive: 1,
      isLocked: 0,
      ownerId,
      locationTypeId: await insert('tb_location_type', {
        name: 'Villa',
        typeUnit: 'phòng',
        code: 'VILLA',
      }),
      locationAddressId: await insert('tb_location_address', {
        fullAddress: '16 Test',
        normalFullAddress: '16 test',
        province: 'Hà Nội',
        district: 'Tây Hồ',
        country: 'Việt Nam',
        lat: 21.05,
        lng: 105.82,
      }),
    });

    initializeTransactionalContext();
    /* eslint-disable @typescript-eslint/no-require-imports */
    const { AppModule } =
      require('@/app.module') as typeof import('@/app.module');
    const { BookingProcessService: Process } =
      require('@/services/bookingProcess.service') as typeof import('@/services/bookingProcess.service');
    /* eslint-enable @typescript-eslint/no-require-imports */
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailService)
      .useValue({ sendMail: jest.fn().mockResolvedValue(undefined) })
      .overrideProvider(PAYMENT_GATEWAY)
      .useValue({
        cancelPaymentLink,
        retrievePaymentLink: jest.fn().mockRejectedValue(new Error('down')),
        verifyWebhook: (body: { data: object }) => Promise.resolve(body.data),
      })
      .overrideProvider(FcmNotificationGateway)
      .useValue({
        isEnabled: () => true,
        send: (message: Message) => {
          pushed.push(message);
          return Promise.resolve('sent');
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
    bookings = app.get(Process, { strict: false });

    const jwt = app.get(JwtService, { strict: false });
    for (const [id, aud] of [
      [adminId, 'cms'],
      [ownerId, 'cms'],
      [customerId, 'client'],
    ] as const)
      tokens.set(
        id,
        jwt.sign({ sub: id, aud, jti: randomUUID(), tokenType: 'access' }),
      );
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
      'tb_refund_request',
      'tb_owner_payout',
      'tb_payment',
      'tb_notification',
      'tb_booking',
    ])
      await conn.query(`DELETE FROM ${table}`);
    pushed.length = 0;
    cancelPaymentLink.mockReset().mockResolvedValue({ status: 'CANCELLED' });
  });

  const call = (
    userId: number,
    method: 'get' | 'post' | 'patch',
    url: string,
    body?: object,
  ) =>
    request(app.getHttpServer())
      [method](url)
      .set('Authorization', `Bearer ${tokens.get(userId)}`)
      .send(body);
  const listOf = async (userId: number) =>
    (await call(userId, 'get', '/notifications/me').expect(200))
      .body as Notice[];
  const until = async (check: () => boolean) => {
    for (let i = 0; i < 200; i++) {
      if (check()) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error('condition not reached');
  };
  const latestRefund = async () =>
    (await rows<{ id: number }>('SELECT id FROM tb_refund_request'))[0].id;

  /** An hourly stay whose end lies `endsIn` hours from now. */
  const newBooking = async (
    status: BookingStatus,
    endsIn: number,
    changes: object = {},
  ) => {
    const endTime = new Date(Date.now() + endsIn * HOUR);
    const startTime = new Date(endTime.getTime() - 2 * HOUR);
    const number = ++sequence;
    const code = `BK16${number}${tag.slice(0, 8)}`.toUpperCase();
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
    const unpaid = status === PENDING_PAYMENT;
    const orderCode = 16_000 + number;
    await insert('tb_payment', {
      userId: customerId,
      bookingId: id,
      payosOrderCode: orderCode,
      amount: DEPOSIT,
      status: unpaid ? PaymentStatus.UNPAID : PaymentStatus.PAID,
      // Before any cancellation, or the refund could not be refused.
      paidAt: unpaid ? null : new Date(Date.now() - 24 * HOUR),
    });
    return { id, code, orderCode };
  };

  const cancelAsGuest = (code: string) =>
    call(customerId, 'post', '/transactions/cancel-booking', {
      bookingCode: code,
      bankBin: '970436',
      accountNumber: '0123456789',
      accountHolder: 'KHACH',
    }).expect(201);
  const cancelAsAdmin = (id: number) =>
    call(adminId, 'post', `/admin/bookings/${id}/cancel`, {
      reason: 'Phòng hỏng',
    }).expect(200);
  const report = (code: string) =>
    call(ownerId, 'post', `/owner/bookings/${code}/no-show`).expect(200);

  /** Every way to tell a guest about a booking; returns the booking code. */
  const events: Record<string, [string, () => Promise<string>]> = {
    created: [
      'BOOKING_CREATED',
      async () => {
        const startTime = new Date(Date.now() + 100 * HOUR);
        const { body } = await call(customerId, 'post', '/booking', {
          locationId,
          roomNumber: 1,
          bookingType: 'HOURLY',
          startTime,
          endTime: new Date(startTime.getTime() + 2 * HOUR),
        }).expect(201);
        return (body as { bookingCode: string }).bookingCode;
      },
    ],
    paid: [
      'PAYMENT_SUCCEEDED',
      async () => {
        const { code, orderCode } = await newBooking(PENDING_PAYMENT, 60);
        await call(customerId, 'post', '/transactions/webhook', {
          desc: 'fixture',
          data: {
            orderCode,
            transactionDateTime: '2030-01-01T00:00:00+07:00',
            amount: DEPOSIT,
            code: '00',
          },
        }).expect(200);
        return code;
      },
    ],
    expired: [
      'HOLD_EXPIRED',
      async () => {
        const { code } = await newBooking(PENDING_PAYMENT, 60, {
          holdExpiresAt: new Date(Date.now() - HOUR),
        });
        await bookings.handleExpiredBookings();
        return code;
      },
    ],
    'cancelled by the guest': [
      'BOOKING_CANCELLED',
      async () => {
        const { code } = await newBooking(CONFIRMED, 200);
        await cancelAsGuest(code);
        return code;
      },
    ],
    'cancelled by an admin': [
      'REFUND_BANK_INFO_REQUIRED',
      async () => {
        const { id, code } = await newBooking(CONFIRMED, 60);
        await cancelAsAdmin(id);
        return code;
      },
    ],
    'paid too late': [
      'REFUND_BANK_INFO_REQUIRED',
      async () => {
        const { code } = await newBooking(PENDING_PAYMENT, 60);
        cancelPaymentLink.mockResolvedValue({
          status: 'CANCELLED',
          transactions: [
            { amount: DEPOSIT, transactionDateTime: '2030-01-01 00:00:00' },
          ],
        });
        await call(customerId, 'post', '/transactions/cancel-booking', {
          bookingCode: code,
        }).expect(201);
        return code;
      },
    ],
    'asked for another account': [
      'REFUND_BANK_INFO_REQUIRED',
      async () => {
        const { code } = await newBooking(CONFIRMED, 200);
        await cancelAsGuest(code);
        const url = `/admin/refunds/${await latestRefund()}`;
        await call(adminId, 'post', `${url}/request-bank-update`, {
          reason: 'Sai số tài khoản',
        }).expect((res) => expect(res.status).toBeLessThan(300));
        return code;
      },
    ],
    'refund decided': [
      'REFUND_DECIDED',
      async () => {
        const { code } = await newBooking(CONFIRMED, 200);
        await cancelAsGuest(code);
        await call(adminId, 'patch', `/admin/refunds/${await latestRefund()}`, {
          status: 'REJECTED',
          adminNote: 'Sai thông tin',
        }).expect(200);
        return code;
      },
    ],
    'checked in': [
      'BOOKING_CHECKED_IN',
      async () => {
        const { code } = await newBooking(CONFIRMED, 1);
        await call(ownerId, 'post', '/booking/check-in', {
          bookingCode: code,
        }).expect(200);
        return code;
      },
    ],
    completed: [
      'BOOKING_COMPLETED',
      async () => {
        const { code } = await newBooking(CONFIRMED, 1);
        for (const step of ['check-in', 'complete'])
          await call(ownerId, 'post', `/booking/${step}`, {
            bookingCode: code,
          }).expect(200);
        return code;
      },
    ],
    'reported absent': [
      'BOOKING_NO_SHOW',
      async () => {
        const { code } = await newBooking(CONFIRMED, -1);
        await report(code);
        return code;
      },
    ],
    'absence decided': [
      'NO_SHOW_DECIDED',
      async () => {
        const { id, code } = await newBooking(CONFIRMED, -1);
        await report(code);
        await call(customerId, 'post', `/booking/${code}/arrival-claim`, {
          note: 'Tôi có ảnh',
        }).expect(200);
        await call(adminId, 'post', `/admin/bookings/${id}/no-show-decision`, {
          guestStayed: true,
          note: 'Đã xem ảnh',
        }).expect(200);
        return code;
      },
    ],
  };

  /** What the owner hears about the same event. */
  const ownerHears: Record<string, string> = {
    created: 'BOOKING_CREATED',
    paid: 'PAYMENT_SUCCEEDED',
    expired: 'HOLD_EXPIRED',
    'cancelled by the guest': 'BOOKING_CANCELLED',
    'cancelled by an admin': 'BOOKING_CANCELLED',
    'absence decided': 'NO_SHOW_DECIDED',
  };

  it.each(Object.keys(events))(
    'leads the guest to the booking when it is %s, and nobody else',
    async (name) => {
      const [type, run] = events[name];
      const code = await run();

      const mine = await listOf(customerId);
      expect(mine.map((notice) => notice.type)).toContain(type);
      for (const notice of mine)
        expect(notice).toMatchObject({
          bookingCode: code,
          locationId: null,
          audience: 'client',
        });

      const owners = await listOf(ownerId);
      if (ownerHears[name])
        expect(owners.map((notice) => notice.type)).toContain(ownerHears[name]);
      const admins = await listOf(adminId);
      if (name === 'cancelled by the guest')
        expect(admins.map((notice) => notice.type)).toContain(
          'REFUND_REQUESTED',
        );
      const others = [...owners, ...admins];
      for (const notice of others)
        expect(notice).toMatchObject({
          bookingCode: null,
          locationId: null,
          audience: 'cms',
        });

      if (type === 'BOOKING_CREATED') return; // Never pushed.
      const notice = mine.find((row) => row.type === type)!;
      const push = () =>
        pushed.find(({ data }) => data?.notificationId === String(notice.id));
      await until(() => Boolean(push()));
      expect(push()).toEqual({
        token: `e2e-uc16-${customerId}`,
        notification: { title: notice.title, body: notice.message },
        android: { priority: 'high', notification: { channelId: 'default' } },
        data: { notificationId: String(notice.id), type, bookingCode: code },
      });
    },
  );

  it('tells the owner about the same payment without a push', async () => {
    await events.paid[1]();
    const [notice] = await listOf(ownerId);
    expect(notice.type).toBe('PAYMENT_SUCCEEDED');
    // The guest is told first and the owner right after.
    await until(() => pushed.length > 0);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(pushed).toEqual([
      expect.objectContaining({ token: `e2e-uc16-${customerId}` }),
    ]);
  });

  it('leads to the place when a question is answered', async () => {
    const { body } = await call(customerId, 'post', '/location-questions', {
      locationId,
      content: 'Có bếp không ạ?',
    }).expect(201);
    await call(
      ownerId,
      'patch',
      `/owner/questions/${(body as { id: number }).id}/answer`,
      { answer: 'Có ạ.' },
    ).expect(200);
    const [notice] = await listOf(customerId);
    expect(notice).toMatchObject({
      type: 'QUESTION_ANSWERED',
      bookingCode: null,
      locationId,
    });
    await until(() => pushed.length > 0);
    expect(pushed.at(-1)?.data?.locationId).toBe(String(locationId));
  });

  it('gives the target on the live stream and after marking as read', async () => {
    const streamed: Notice[] = [];
    // The stream sends this event as it is.
    app
      .get(EventEmitter2)
      .on(`notification.${customerId}`, (row: Notice) => streamed.push(row));
    const code = await events['checked in'][1]();
    await until(() => streamed.length > 0);
    expect(streamed[0]).toMatchObject({ bookingCode: code, locationId: null });
    const { body } = await call(
      customerId,
      'patch',
      `/notifications/${streamed[0].id}/read`,
    ).expect(200);
    expect(body).toMatchObject({
      isRead: true,
      bookingCode: code,
      locationId: null,
    });
  });

  // Last: it takes the columns away for a moment.
  it('keeps old notifications when the migration goes back and forth', async () => {
    await insert('tb_notification', {
      userId: customerId,
      title: 'Cũ',
      message: 'Cũ',
      eventKey: 'old',
      bookingCode: 'GONE',
    });
    const hasTarget = async () =>
      (await rows("SHOW COLUMNS FROM tb_notification LIKE 'bookingCode'"))
        .length === 1;
    await undoDownTo(ds, 'LocationQuestion1798588800000');
    expect(await hasTarget()).toBe(false);
    // As after a run that stopped halfway.
    await conn.query(
      'ALTER TABLE tb_notification ADD COLUMN bookingCode varchar(32) NULL',
    );
    await ds.runMigrations();
    expect(await hasTarget()).toBe(true);
    expect(await listOf(customerId)).toEqual([
      expect.objectContaining({
        title: 'Cũ',
        type: 'GENERAL',
        bookingCode: null,
        locationId: null,
      }),
    ]);
  });
});
