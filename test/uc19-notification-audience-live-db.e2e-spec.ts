let codes = 0;
jest.mock('nanoid', () => ({
  customAlphabet: () => () => `UC19${String(++codes).padStart(6, '0')}`,
}));

import { randomUUID } from 'node:crypto';
import * as dotenv from 'dotenv';
import { INestApplication, ValidationPipe } from '@nestjs/common';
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
import { MailService } from '@/services/mail.service';
import { FcmNotificationGateway } from '@/services/notification-push.service';
import { undoDownTo } from './undo-down-to';

const describeLive = process.env.LIVE_E2E === '1' ? describe : describe.skip;
const { PENDING_PAYMENT, CONFIRMED } = BookingStatus;
const HOUR = 3_600_000;
const DEPOSIT = 150_000;
const TOTAL = 1_000_000;

type Audience = 'client' | 'cms';
interface Notice {
  id: number;
  title: string;
  isRead: boolean;
  audience: Audience | null;
}

describeLive('019 notifications by audience (live MySQL)', () => {
  const tag = randomUUID().replaceAll('-', '');
  const schema = `uc19_be_e2e_${tag}`;
  let conn: Connection;
  let ds: DataSource;
  let app: INestApplication;
  let customerId = 0;
  let applicantId = 0;
  let ownerId = 0;
  let adminId = 0;
  let locationId = 0;
  let jwt: JwtService;
  const pushed: Message[] = [];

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
        email: `e2e-uc19-${label}-${tag}@example.test`,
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
    applicantId = await seedUser('applicant', 2);
    for (const userId of [customerId, ownerId])
      await insert('tb_user_device_token', {
        userId,
        token: `e2e-uc19-${userId}`,
        platform: 'android',
        provider: 'fcm',
      });
    locationId = await insert('tb_location', {
      name: 'UC19 Villa',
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
        fullAddress: '19 Test',
        normalFullAddress: '19 test',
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
    /* eslint-enable @typescript-eslint/no-require-imports */
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailService)
      .useValue({ sendMail: jest.fn().mockResolvedValue(undefined) })
      .overrideProvider(PAYMENT_GATEWAY)
      .useValue({
        cancelPaymentLink: jest.fn(),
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
    pushed.length = 0;
  });

  const tokenOf = (userId: number, aud?: Audience) =>
    jwt.sign({
      sub: userId,
      ...(aud && { aud }),
      jti: randomUUID(),
      tokenType: 'access',
    });
  const call = (
    [userId, aud]: readonly [number, Audience?],
    method: 'get' | 'post' | 'patch' | 'put',
    url: string,
    body?: object,
  ) =>
    request(app.getHttpServer())
      [method](url)
      .set('Authorization', `Bearer ${tokenOf(userId, aud)}`)
      .send(body);
  const listOf = async (userId: number, aud?: Audience, page = 1) =>
    (
      await call(
        [userId, aud],
        'get',
        `/notifications/me?includeUnreadCount=true&page=${page}`,
      ).expect(200)
    ).body as { items: Notice[]; unreadCount: number };
  const titles = async (userId: number, aud?: Audience) =>
    (await listOf(userId, aud)).items.map(({ title }) => title).sort();
  const add = (userId: number, title: string, audience: Audience | null) =>
    insert('tb_notification', { userId, title, message: 'x', audience });
  const until = async (check: () => boolean) => {
    for (let i = 0; i < 200; i++) {
      if (check()) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error('condition not reached');
  };
  const newBooking = async (
    status: BookingStatus,
    hours = status === PENDING_PAYMENT ? 48 : -3,
  ) => {
    const startTime = new Date(Date.now() + hours * HOUR);
    const bookingCode = `BK19${randomUUID().slice(0, 8)}`.toUpperCase();
    const id = await insert('tb_booking', {
      userId: customerId,
      locationId,
      bookingCode,
      bookingType: 'HOURLY',
      startDate: startTime,
      endDate: startTime,
      startTime,
      endTime: new Date(startTime.getTime() + 2 * HOUR),
      roomNumber: 1,
      status,
      totalAmount: TOTAL,
      quotedDepositAmount: DEPOSIT,
      currency: 'vnd',
      holdExpiresAt: new Date(Date.now() + HOUR),
      createdAt: new Date(),
    });
    const unpaid = status === PENDING_PAYMENT;
    await insert('tb_payment', {
      userId: customerId,
      bookingId: id,
      payosOrderCode: 19_000 + id,
      amount: DEPOSIT,
      status: unpaid ? PaymentStatus.UNPAID : PaymentStatus.PAID,
      paidAt: unpaid ? null : new Date(Date.now() - 24 * HOUR),
    });
    return { id, bookingCode, orderCode: 19_000 + id };
  };
  const pay = async () => {
    const { orderCode } = await newBooking(PENDING_PAYMENT);
    await call([customerId, 'client'], 'post', '/transactions/webhook', {
      desc: 'fixture',
      data: {
        orderCode,
        transactionDateTime: '2030-01-01T00:00:00+07:00',
        amount: DEPOSIT,
        code: '00',
      },
    }).expect(200);
  };

  const ok = (res: { status: number }) => expect(res.status).toBeLessThan(300);
  const expectSide = async (
    userId: number,
    key: string,
    type: string,
    audience: Audience | null,
  ) => {
    const found = await rows(
      'SELECT type, audience FROM tb_notification WHERE userId = ? AND eventKey LIKE ?',
      [userId, key],
    );
    expect([key, found]).toEqual([key, [{ type, audience }]]);
  };

  describe('what each side sees', () => {
    beforeEach(async () => {
      await add(ownerId, 'mine', 'client');
      await add(ownerId, 'manage', 'cms');
      await add(ownerId, 'shared', null);
    });

    it('splits the list and the unread total by the session', async () => {
      expect(await titles(ownerId, 'client')).toEqual(['mine', 'shared']);
      expect(await titles(ownerId, 'cms')).toEqual(['manage', 'shared']);
      // Sessions from before audiences count as the app or web.
      expect(await titles(ownerId)).toEqual(['mine', 'shared']);
      for (const aud of ['client', 'cms'] as const)
        expect((await listOf(ownerId, aud)).unreadCount).toBe(2);
    });

    it('ignores an audience sent by the client', async () => {
      const { body } = await call(
        [ownerId, 'client'],
        'get',
        '/notifications/me?audience=cms',
      ).expect(200);
      expect((body as Notice[]).map(({ title }) => title)).not.toContain(
        'manage',
      );
    });

    it('fills every page and counts only its own side', async () => {
      for (const audience of ['client', 'cms'] as const)
        await conn.query(
          'INSERT INTO tb_notification (userId, title, message, audience) VALUES ?',
          [Array.from({ length: 120 }, () => [ownerId, 'bulk', 'x', audience])],
        );
      for (const aud of ['client', 'cms'] as const) {
        const [first, second] = [
          await listOf(ownerId, aud),
          await listOf(ownerId, aud, 2),
        ];
        expect([first.items.length, second.items.length]).toEqual([100, 22]);
        expect([first.unreadCount, second.unreadCount]).toEqual([122, 122]);
        for (const { audience } of [...first.items, ...second.items])
          expect([aud, null]).toContain(audience);
      }
    });

    it('cannot mark a notification of the other side as read', async () => {
      const idOf = async (title: string) =>
        (
          await rows<{ id: number }>(
            'SELECT id FROM tb_notification WHERE title = ?',
            [title],
          )
        )[0].id;
      const read = (aud: Audience, id: number, userId = ownerId) =>
        call([userId, aud], 'patch', `/notifications/${id}/read`);
      await read('client', await idOf('manage')).expect(404);
      await read('cms', await idOf('mine')).expect(404);
      await read('client', await idOf('mine'), customerId).expect(403);
      expect(
        await rows('SELECT id FROM tb_notification WHERE isRead = 1'),
      ).toEqual([]);
      // The shared one is read on both sides at once.
      await read('client', await idOf('shared')).expect(200);
      expect((await listOf(ownerId, 'cms')).unreadCount).toBe(1);
    });

    it('keeps management out of the app after the owner became a guest', async () => {
      await conn.query('UPDATE tb_user_default SET userRole = 2 WHERE id = ?', [
        ownerId,
      ]);
      try {
        expect(await titles(ownerId, 'client')).toEqual(['mine', 'shared']);
      } finally {
        await conn.query(
          'UPDATE tb_user_default SET userRole = 1 WHERE id = ?',
          [ownerId],
        );
      }
    });
  });

  it('streams and pushes a guest payment to the right side only', async () => {
    const abort = new AbortController();
    const open = async (userId: number, aud: Audience) => {
      const url = `${await app.getUrl()}/notifications/stream/${userId}?token=${tokenOf(userId, aud)}`;
      const response = await fetch(url, { signal: abort.signal });
      const seen = { text: '' };
      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      void (async () => {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) return;
          seen.text += decoder.decode(value, { stream: true });
        }
      })().catch(() => undefined);
      return seen;
    };
    try {
      const guest = await open(customerId, 'client');
      const app19 = await open(ownerId, 'client');
      const cms = await open(ownerId, 'cms');
      await pay();
      await until(
        () =>
          guest.text.includes('PAYMENT_SUCCEEDED') &&
          cms.text.includes('PAYMENT_SUCCEEDED'),
      );
      await until(() => pushed.length > 0);
      // A later one that the owner may see closes the wait for the hidden one.
      await conn.query('UPDATE tb_user_default SET status = 2 WHERE id = ?', [
        ownerId,
      ]);
      await call([adminId, 'cms'], 'patch', `/admin/users/${ownerId}/status`, {
        status: 0,
      }).expect(200);
      await until(() => app19.text.includes('kích hoạt lại'));
      expect(app19.text).not.toContain('PAYMENT_SUCCEEDED');
      expect(pushed.map(({ data }) => data?.type)).toEqual([
        'PAYMENT_SUCCEEDED',
      ]);
      expect(pushed[0]).toMatchObject({ token: `e2e-uc19-${customerId}` });
    } finally {
      abort.abort();
    }
  });

  it('writes the side of every notice that is not about a guest booking', async () => {
    const guest = [customerId, 'client'] as const;
    const owner = [ownerId, 'cms'] as const;
    const admin = [adminId, 'cms'] as const;

    const { body: question } = await call(
      guest,
      'post',
      '/location-questions',
      {
        locationId,
        content: 'Có bếp không ạ?',
      },
    ).expect(ok);
    await call(
      owner,
      'patch',
      `/owner/questions/${(question as { id: number }).id}/answer`,
      { answer: 'Có ạ.' },
    ).expect(ok);
    await expectSide(ownerId, 'question:%:created', 'QUESTION_CREATED', 'cms');
    await expectSide(
      customerId,
      'question:%:answered',
      'QUESTION_ANSWERED',
      'client',
    );

    const stay = await newBooking(BookingStatus.COMPLETED);
    const { body: review } = await call(guest, 'post', '/location-reviews', {
      bookingId: stay.id,
      rating: 5,
    }).expect(ok);
    const url = `/location-reviews/${(review as { id: number }).id}`;
    await call(owner, 'patch', `${url}/reply`, { ownerReply: 'Cảm ơn' }).expect(
      ok,
    );
    await call(owner, 'post', `${url}/report`, { reason: 'Spam' }).expect(ok);
    await expectSide(ownerId, 'review:%:created', 'REVIEW_CREATED', 'cms');
    await expectSide(
      customerId,
      'review:%:first-reply',
      'REVIEW_REPLIED',
      'client',
    );
    await expectSide(adminId, 'review-report:%', 'REVIEW_REPORTED', 'cms');

    await call([applicantId, 'client'], 'post', '/users/me/owner-request', {
      businessName: 'E2E Villa',
      businessAddress: '19 Test',
    }).expect(ok);
    await call(admin, 'patch', `/admin/owners/${applicantId}/status`, {
      status: 'rejected',
      rejectReason: 'Thiếu giấy tờ',
    }).expect(ok);
    await expectSide(
      adminId,
      'owner-application:%:submitted',
      'OWNER_APPLICATION_SUBMITTED',
      'cms',
    );
    await expectSide(
      applicantId,
      'owner-application:%:decided',
      'OWNER_APPLICATION_DECIDED',
      'client',
    );

    const absent = await newBooking(CONFIRMED);
    await call(
      owner,
      'post',
      `/owner/bookings/${absent.bookingCode}/no-show`,
    ).expect(ok);
    await call(guest, 'post', `/booking/${absent.bookingCode}/arrival-claim`, {
      note: 'Tôi có ảnh',
    }).expect(ok);
    await expectSide(
      adminId,
      'booking:%:no-show-disputed',
      'NO_SHOW_DISPUTED',
      'cms',
    );

    await call(admin, 'patch', `/admin/locations/${locationId}/status`, {
      isLocked: true,
      lockReason: 'Sai giấy tờ',
    }).expect(ok);
    await expectSide(ownerId, 'location-lock:%', 'GENERAL', 'cms');
    await call(owner, 'post', `/owner/location/${locationId}/unlock-requests`, {
      message: 'Đã bổ sung giấy tờ',
    }).expect(ok);
    await expectSide(
      adminId,
      'unlock-request:%:created',
      'LOCATION_UNLOCK_REQUESTED',
      'cms',
    );
    const [{ id: unlock }] = await rows<{ id: number }>(
      'SELECT id FROM tb_location_unlock_request',
    );
    await call(
      admin,
      'patch',
      `/admin/location-unlock-requests/${unlock}/reject`,
      { reason: 'Vẫn thiếu' },
    ).expect(ok);
    await expectSide(
      ownerId,
      'unlock-request:%:rejected',
      'LOCATION_UNLOCK_REJECTED',
      'cms',
    );

    await conn.query('UPDATE tb_user_default SET status = 2 WHERE id = ?', [
      applicantId,
    ]);
    await call(admin, 'patch', `/admin/users/${applicantId}/status`, {
      status: 0,
    }).expect(ok);
    await expectSide(applicantId, 'user-status:%', 'GENERAL', null);
  });

  it('writes the side of every notice about a guest booking', async () => {
    const guest = [customerId, 'client'] as const;
    const owner = [ownerId, 'cms'] as const;
    const admin = [adminId, 'cms'] as const;

    const stay = await newBooking(CONFIRMED, 0);
    for (const step of ['check-in', 'complete'])
      await call(owner, 'post', `/booking/${step}`, {
        bookingCode: stay.bookingCode,
      }).expect(ok);
    const about = (id: number, event: string) => `booking:${id}:${event}`;
    await expectSide(
      customerId,
      about(stay.id, 'checked-in'),
      'BOOKING_CHECKED_IN',
      'client',
    );
    await expectSide(
      customerId,
      about(stay.id, 'completed'),
      'BOOKING_COMPLETED',
      'client',
    );

    const absent = await newBooking(CONFIRMED);
    await call(
      owner,
      'post',
      `/owner/bookings/${absent.bookingCode}/no-show`,
    ).expect(ok);
    await call(guest, 'post', `/booking/${absent.bookingCode}/arrival-claim`, {
      note: 'Tôi có ảnh',
    }).expect(ok);
    await call(admin, 'post', `/admin/bookings/${absent.id}/no-show-decision`, {
      guestStayed: false,
      note: 'Không có bằng chứng',
    }).expect(ok);
    await expectSide(
      customerId,
      about(absent.id, 'no-show'),
      'BOOKING_NO_SHOW',
      'client',
    );
    for (const [userId, side] of [
      [customerId, 'client'],
      [ownerId, 'cms'],
    ] as const)
      await expectSide(
        userId,
        about(absent.id, 'no-show-decided'),
        'NO_SHOW_DECIDED',
        side,
      );

    const byGuest = await newBooking(CONFIRMED, 80);
    const byAdmin = await newBooking(CONFIRMED, 80);
    await call(guest, 'post', '/transactions/cancel-booking', {
      bookingCode: byGuest.bookingCode,
      bankBin: '970436',
      accountNumber: '0123456789',
      accountHolder: 'KHACH',
    }).expect(ok);
    await call(admin, 'post', `/admin/bookings/${byAdmin.id}/cancel`, {
      reason: 'Cơ sở gặp sự cố',
    }).expect(ok);
    // Without an account to refund to, the guest is asked for one instead.
    for (const [{ id }, guestType] of [
      [byGuest, 'BOOKING_CANCELLED'],
      [byAdmin, 'REFUND_BANK_INFO_REQUIRED'],
    ] as const) {
      const key = about(id, 'cancelled');
      await expectSide(customerId, key, guestType, 'client');
      await expectSide(ownerId, key, 'BOOKING_CANCELLED', 'cms');
    }
    await expectSide(
      adminId,
      'refund-request:%:pending',
      'REFUND_REQUESTED',
      'cms',
    );

    const [{ id: refund }] = await rows<{ id: number }>(
      'SELECT id FROM tb_refund_request WHERE bookingId = ?',
      [byGuest.id],
    );
    await call(admin, 'post', `/admin/refunds/${refund}/request-bank-update`, {
      reason: 'Sai số tài khoản',
    }).expect(ok);
    await expectSide(
      customerId,
      `refund:${refund}:%`,
      'REFUND_BANK_INFO_REQUIRED',
      'client',
    );
    await call(guest, 'put', '/transactions/refund-account', {
      bookingCode: byGuest.bookingCode,
      bankBin: '970436',
      accountNumber: '9876543210',
      accountHolder: 'KHACH',
    }).expect(ok);
    await expectSide(
      adminId,
      `refund-request:${refund}:updated:%`,
      'REFUND_REQUESTED',
      'cms',
    );
    await call(admin, 'patch', `/admin/refunds/${refund}`, {
      status: 'REJECTED',
      adminNote: 'Trùng yêu cầu',
    }).expect(ok);
    await expectSide(
      customerId,
      `refund:${refund}:REJECTED`,
      'REFUND_DECIDED',
      'client',
    );
  });

  // Last: it takes the column away for a moment.
  it('sorts old notifications without touching anything else in them', async () => {
    const live = (await newBooking(CONFIRMED)).id;
    const deleted = (await newBooking(CONFIRMED)).id;
    await conn.query('UPDATE tb_booking SET deletedAt = NOW() WHERE id = ?', [
      deleted,
    ]);
    const [guest, owner, admin] = [customerId, ownerId, adminId];
    const gone = 'booking:99999999';
    const calendar = 'Lịch cơ sở đã thay đổi';
    const cases: [
      Audience | null,
      number,
      string,
      string | null,
      { title?: string; bookingCode?: string }?,
    ][] = [
      ...[
        'BOOKING_CHECKED_IN',
        'BOOKING_COMPLETED',
        'BOOKING_NO_SHOW',
        'REFUND_DECIDED',
        'REFUND_BANK_INFO_REQUIRED',
        'QUESTION_ANSWERED',
        'REVIEW_REPLIED',
        'OWNER_APPLICATION_DECIDED',
      ].map(
        (type) =>
          ['client', guest, type, null] as [Audience, number, string, null],
      ),
      ...[
        'QUESTION_CREATED',
        'REVIEW_CREATED',
        'REVIEW_REPORTED',
        'OWNER_PAYOUT',
        'BANK_ACCOUNT_CHANGED',
        'LOCATION_UNLOCK_REQUESTED',
        'LOCATION_UNLOCK_REJECTED',
        'OWNER_APPLICATION_SUBMITTED',
        'REFUND_REQUESTED',
        'TRANSFER_ALERT',
        'NO_SHOW_DISPUTED',
      ].map(
        (type) =>
          ['cms', owner, type, null] as [Audience, number, string, null],
      ),
      ['cms', owner, 'GENERAL', 'location-lock:1:true:1'],
      ['cms', admin, 'GENERAL', 'payment:1:reconcile:723_2026'],
      ['client', guest, 'GENERAL', 'refund:1:COMPLETED'],
      ['cms', owner, 'PAYMENT_SUCCEEDED', 'payment:1:succeeded:owner'],
      ['client', guest, 'PAYMENT_SUCCEEDED', 'payment:1:succeeded'],
      ['cms', owner, 'HOLD_EXPIRED', `${gone}:expired`, { title: calendar }],
      [
        'client',
        guest,
        'BOOKING_CANCELLED',
        `${gone}:cancelled`,
        { bookingCode: 'GONE' },
      ],
      ['client', guest, 'BOOKING_CANCELLED', `booking:${live}:cancelled`],
      ['cms', owner, 'BOOKING_CANCELLED', `booking:${live}:cancelled`],
      [
        'client',
        guest,
        'NO_SHOW_DECIDED',
        `booking:${deleted}:no-show-decided`,
      ],
      ['cms', owner, 'NO_SHOW_DECIDED', `booking:${deleted}:no-show-decided`],
      // Nothing tells the side of these.
      [null, owner, 'BOOKING_CANCELLED', `${gone}:cancelled`],
      [null, owner, 'BOOKING_CREATED', null],
      [null, owner, 'GENERAL', `user-status:${owner}:0:1`],
      [null, owner, 'GENERAL', 'legacy:not-a-number:1'],
      [null, owner, 'GENERAL', null],
      [null, owner, 'GENERAL', null, { title: calendar }],
    ];

    await undoDownTo(ds, 'LocationUnlockRequest1798761600000');
    expect(
      await rows("SHOW COLUMNS FROM tb_notification LIKE 'audience'"),
    ).toEqual([]);
    const expected = new Map<number, unknown>();
    for (const [
      index,
      [audience, userId, type, eventKey, extra],
    ] of cases.entries())
      expected.set(
        await insert('tb_notification', {
          userId,
          title: 'Cũ',
          message: `Nội dung ${index}`,
          type,
          eventKey,
          isRead: index % 2,
          createdAt: new Date('2026-12-01T00:00:00Z'),
          updatedAt: new Date('2026-12-02T00:00:00Z'),
          ...extra,
        }),
        [type, eventKey, audience],
      );
    const columns =
      'id, userId, title, message, type, eventKey, isRead, bookingCode, locationId, createdAt, updatedAt, deletedAt';
    const content = () =>
      rows(`SELECT ${columns} FROM tb_notification ORDER BY id`);
    const sides = async () =>
      new Map(
        (
          await rows<{
            id: number;
            type: string;
            eventKey: string | null;
            audience: string | null;
          }>('SELECT id, type, eventKey, audience FROM tb_notification')
        ).map((row) => [row.id, [row.type, row.eventKey, row.audience]]),
      );
    const before = await content();

    await ds.runMigrations();
    expect(await sides()).toEqual(expected);
    expect(await content()).toEqual(before);

    // As after a run that stopped halfway: the column is there already.
    await conn.query(
      "DELETE FROM migrations WHERE name LIKE 'NotificationAudience%'",
    );
    await conn.query(
      'UPDATE tb_notification SET audience = NULL, updatedAt = updatedAt WHERE id % 2 = 0',
    );
    await ds.runMigrations();
    expect(await sides()).toEqual(expected);

    await undoDownTo(ds, 'LocationUnlockRequest1798761600000');
    expect(await content()).toEqual(before);
    await ds.runMigrations();
    expect(await sides()).toEqual(expected);
  });
});
