jest.mock('nanoid', () => {
  let sequence = 0;
  return {
    customAlphabet: () => () => `UC21${String(++sequence).padStart(6, '0')}`,
  };
});

import { randomUUID } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import * as dotenv from 'dotenv';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Test } from '@nestjs/testing';
import { createConnection, type Connection } from 'mysql2/promise';
import request from 'supertest';
import { DataSource, type QueryRunner } from 'typeorm';
import { initializeTransactionalContext } from 'typeorm-transactional';
import {
  BookingStatus,
  NoShowState,
  PaymentStatus,
  PayoutStatus,
} from '@/assets/enum/payment.enum';
import { MailService } from '@/services/mail.service';
import {
  NOTIFICATION_PUSH_REQUESTED,
  NotificationWriter,
} from '@/services/notification-writer.service';

const describeLive = process.env.LIVE_E2E === '1' ? describe : describe.skip;

interface Totals {
  count: number;
  amount: number;
}
interface Preview {
  canRevoke: boolean;
  openBookings: number;
  processingPayouts: Totals;
  payablePayouts: Totals;
  payoutsWithoutAccount: Totals;
  activeLocations: number;
}
interface Person {
  id: number;
  email: string;
}
type Audience = 'client' | 'cms';

const none = { count: 0, amount: 0 };
const clean: Preview = {
  canRevoke: true,
  openBookings: 0,
  processingPayouts: none,
  payablePayouts: none,
  payoutsWithoutAccount: none,
  activeLocations: 0,
};
const REASON = 'Cung cấp thông tin sai';

describeLive('021 removing the owner role (live MySQL)', () => {
  const tag = randomUUID().replaceAll('-', '');
  const schema = `uc21_be_e2e_${tag}`;
  const password = `E2e-${randomUUID()}`;
  const pushed: number[] = [];
  let hash = '';
  let sequence = 0;
  let conn: Connection;
  let ds: DataSource;
  let app: INestApplication;
  let typeId = 0;
  let admin: Person;
  let customer: Person;
  let adminToken = '';
  let customerToken = '';

  const insert = async (table: string, values: Record<string, unknown>) => {
    const [result] = (await conn.query(`INSERT INTO ${table} SET ?`, [
      values,
    ])) as unknown as [{ insertId: number }, unknown];
    return result.insertId;
  };
  const rows = async (sql: string, values: unknown[] = []) => {
    const [result] = await conn.query(sql, values);
    return result as Record<string, unknown>[];
  };
  const http = (
    method: 'get' | 'post' | 'patch' | 'put',
    path: string,
    token?: string,
    body?: object,
  ) => {
    const req = request(app.getHttpServer())[method](path);
    if (token) void req.set('Authorization', `Bearer ${token}`);
    return body ? req.send(body) : req;
  };
  const signIn = (email: string, audience: Audience) =>
    http('post', '/auth/sign-in', undefined, { email, password, audience });
  const session = async ({ email }: Person, audience: Audience) =>
    (await signIn(email, audience).expect(200)).body as {
      accessToken: string;
      refreshToken: string;
    };

  const seedUser = async (
    label: string,
    userRole: number,
    extra: Record<string, unknown> = {},
  ): Promise<Person> => {
    const email = `e2e-uc21-${label}-${++sequence}-${tag}@example.test`;
    const userProfileId = await insert('tb_user_profile', {
      fullName: `E2E ${label}`,
      phoneNumber: '0987000000',
    });
    const id = await insert('tb_user_default', {
      email,
      password: hash,
      userRole,
      status: 0,
      isEmailVerified: 1,
      ownerRequestStatus: userRole === 1 ? 2 : 0,
      userProfileId,
      ...extra,
    });
    return { id, email };
  };
  const seedOwner = async (extra: Record<string, unknown> = {}) => {
    const owner = await seedUser('owner', 1, extra);
    await insert('tb_owner_application', {
      userId: owner.id,
      businessName: 'UC21 Homestay',
      businessAddress: '21 Test',
      status: 'APPROVED',
      reviewedBy: 999,
      reviewedAt: '2026-01-01 00:00:00',
    });
    return owner;
  };
  const seedPlace = async (
    ownerId: number,
    extra: Record<string, unknown> = {},
  ) =>
    insert('tb_location', {
      name: `UC21 ${++sequence}`,
      price: 1000000,
      priceUnit: 'đêm',
      hourlyPrice: 200000,
      nightlyPrice: 1000000,
      minHours: 2,
      bufferMinutes: 30,
      area: 60,
      maxGuestCount: 4,
      quantity: 2,
      isActive: 1,
      isLocked: 0,
      ownerId,
      locationTypeId: typeId,
      locationAddressId: await insert('tb_location_address', {
        fullAddress: '21 Test',
        normalFullAddress: '21 test',
        province: 'Hà Nội',
        district: 'Tây Hồ',
        country: 'Việt Nam',
        lat: 21.05,
        lng: 105.82,
      }),
      ...extra,
    });
  const utc = (hours: number) =>
    new Date(Date.now() + hours * 3_600_000)
      .toISOString()
      .slice(0, 19)
      .replace('T', ' ');
  const seedBooking = (
    locationId: number,
    status: BookingStatus,
    extra: Record<string, unknown> = {},
  ) =>
    insert('tb_booking', {
      userId: customer.id,
      locationId,
      bookingCode: `S21${++sequence}${tag.slice(0, 8)}`,
      bookingType: 'HOURLY',
      startDate: utc(5).slice(0, 10),
      endDate: utc(7).slice(0, 10),
      startTime: utc(5),
      endTime: utc(7),
      // Far away, so the scheduler leaves unpaid holds alone.
      holdExpiresAt: utc(24),
      roomNumber: 1,
      status,
      totalAmount: 1000000,
      quotedDepositAmount: 150000,
      currency: 'vnd',
      ...extra,
    });
  const seedPayout = async (
    ownerId: number,
    locationId: number,
    status: PayoutStatus,
    amount: number,
  ) =>
    insert('tb_owner_payout', {
      bookingId: await seedBooking(locationId, BookingStatus.CANCELLED),
      ownerId,
      amount,
      status,
      history: '[]',
    });
  const seedAccount = (ownerId: number) =>
    insert('tb_owner_bank_account', {
      ownerId,
      bankBin: '970436',
      accountNumber: '1111122222',
      accountHolder: 'NGUYEN VAN A',
      changedAt: utc(0),
    });

  const revoke = (
    { id }: { id: number },
    reason: unknown = REASON,
    token = adminToken,
  ) => http('post', `/admin/owners/${id}/revoke`, token, { reason });
  const preview = async ({ id }: Person) =>
    (
      await http('get', `/admin/owners/${id}/revocation`, adminToken).expect(
        200,
      )
    ).body as Preview;
  const userOf = async ({ id }: Person) =>
    (await rows('SELECT * FROM tb_user_default WHERE id = ?', [id]))[0];
  const placeOf = async (id: number) =>
    (await rows('SELECT * FROM tb_location WHERE id = ?', [id]))[0];
  const applicationsOf = ({ id }: Person) =>
    rows('SELECT * FROM tb_owner_application WHERE userId = ? ORDER BY id', [
      id,
    ]);
  const noticesOf = ({ id }: Person) =>
    rows(
      "SELECT * FROM tb_notification WHERE userId = ? AND eventKey LIKE 'owner-role:%' ORDER BY id",
      [id],
    );
  const book = (locationId: number, token = customerToken) =>
    http('post', '/booking', token, {
      locationId,
      roomNumber: 1,
      bookingType: 'HOURLY',
      startTime: new Date(Date.now() + 48 * 3_600_000).toISOString(),
      endTime: new Date(Date.now() + 51 * 3_600_000).toISOString(),
    });
  const newPlace = () => ({
    name: `UC21 new ${++sequence}`,
    price: 1000000,
    priceUnit: 'đêm',
    hourlyPrice: 200000,
    nightlyPrice: 1000000,
    area: 60,
    maxGuestCount: 4,
    quantity: 2,
    locationTypeId: typeId,
    media: [
      {
        type: 'image',
        url: 'https://res.cloudinary.com/demo/image/upload/a.jpg',
        displayOrder: 1,
      },
    ],
    address: {
      fullAddress: '21 Test',
      province: 'Hà Nội',
      district: 'Tây Hồ',
      country: 'Việt Nam',
      lat: 21.05,
      lng: 105.82,
    },
  });
  /** Nothing of a refused or failed attempt may stay behind. */
  const expectStillOwner = async (owner: Person, places: number[] = []) => {
    expect(await userOf(owner)).toMatchObject({
      userRole: 1,
      ownerRequestStatus: 2,
      tokenVersion: 0,
    });
    for (const id of places)
      expect(await placeOf(id)).toMatchObject({ isActive: 1 });
    expect(await noticesOf(owner)).toEqual([]);
  };
  /** Runs `work` in a transaction of its own, to hold locks. */
  const holding = async (work: (runner: QueryRunner) => Promise<void>) => {
    const runner = ds.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      await work(runner);
    } finally {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      await runner.release();
    }
  };
  const pause = (ms: number) =>
    new Promise((resolve) => setTimeout(resolve, ms));
  const until = async (done: () => boolean) => {
    for (let i = 0; i < 100 && !done(); i++)
      await new Promise((resolve) => setTimeout(resolve, 50));
    expect(done()).toBe(true);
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
    // After changeUser, which resets it.
    await conn.query("SET time_zone = '+00:00'");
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
    typeId = await insert('tb_location_type', {
      name: 'Villa',
      typeUnit: 'phòng',
      code: 'VILLA',
    });
    admin = await seedUser('admin', 0);
    customer = await seedUser('customer', 2);

    initializeTransactionalContext();
    const { AppModule } =
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('@/app.module') as typeof import('@/app.module');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailService)
      .useValue({ sendMail: jest.fn() })
      .compile();
    jest.spyOn(ThrottlerGuard.prototype, 'canActivate').mockResolvedValue(true);
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ transform: true, whitelist: true }),
    );
    await app.listen(0, '127.0.0.1');
    adminToken = (await session(admin, 'cms')).accessToken;
    customerToken = (await session(customer, 'client')).accessToken;
    app
      .get(EventEmitter2)
      .on(NOTIFICATION_PUSH_REQUESTED, (row: { userId: number }) =>
        pushed.push(row.userId),
      );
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

  describe('US1 the admin removes the role', () => {
    it('turns the owner into a customer and closes their places', async () => {
      const owner = await seedOwner();
      const open = await seedPlace(owner.id);
      const locked = await seedPlace(owner.id, { isActive: 0, isLocked: 1 });
      const bystander = await seedOwner();
      const untouched = await seedPlace(bystander.id);
      await http(
        'post',
        `/locations/${open}/toggle-favourite`,
        customerToken,
      ).expect(201);

      const { body } = await revoke(owner, `  ${REASON}  `).expect(200);
      expect(body).toEqual({ id: owner.id, userRole: 2, hiddenLocations: 1 });

      expect(await userOf(owner)).toMatchObject({
        userRole: 2,
        status: 0,
        ownerRequestStatus: 0,
        isApplyingForOwner: 0,
        tokenVersion: 1,
      });
      const [application] = await applicationsOf(owner);
      expect(application).toMatchObject({
        status: 'REVOKED',
        rejectReason: REASON,
        reviewedBy: admin.id,
      });
      expect(
        Math.abs(Number(application.reviewedAt as Date) - Date.now()),
      ).toBeLessThan(60_000);
      expect(await placeOf(open)).toMatchObject({ isActive: 0, isLocked: 0 });
      expect(await placeOf(locked)).toMatchObject({ isActive: 0, isLocked: 1 });

      await http('get', `/locations/${open}`).expect(404);
      await book(open).expect(404);
      const list = async (query: string, token?: string) =>
        (
          (
            await http(
              'get',
              `/locations?page=1&limit=100${query}`,
              token,
            ).expect(200)
          ).body as { data: { id: number; isActive: unknown }[] }
        ).data;
      const listed = (await list('')).map(({ id }) => id);
      expect(listed).toContain(untouched);
      expect(listed).not.toContain(open);
      const saved = (await list('&isFavourite=true', customerToken)).find(
        ({ id }) => id === open,
      );
      expect(Boolean(saved?.isActive)).toBe(false);
      await expectStillOwner(bystander, [untouched]);
    });

    it('hides a place that is on while its holder is no owner', async () => {
      const place = await seedPlace(customer.id);
      const visitor = await seedUser('visitor', 2);
      const { accessToken } = await session(visitor, 'client');
      await http('get', `/locations/${place}`).expect(404);
      await book(place, accessToken).expect(404);
    });

    it('ends every session and stream, then works as a customer', async () => {
      const owner = await seedOwner();
      const cms = await session(owner, 'cms');
      const client = await session(owner, 'client');
      let closed = false;
      const abort = new AbortController();
      const stream = await fetch(
        `${await app.getUrl()}/notifications/stream/${owner.id}?token=${cms.accessToken}`,
        { signal: abort.signal },
      );
      expect(stream.status).toBe(200);
      const reader = stream.body!.getReader();
      void (async () => {
        while (!(await reader.read()).done);
        closed = true;
      })().catch(() => undefined);

      try {
        await revoke(owner).expect(200);
        await until(() => closed);
      } finally {
        abort.abort();
      }
      for (const { accessToken, refreshToken } of [cms, client]) {
        await http('get', '/users/me', accessToken).expect(401);
        await http('post', '/auth/refresh-token', undefined, {
          refreshToken,
        }).expect(401);
      }

      expect((await signIn(owner.email, 'cms')).status).toBeGreaterThanOrEqual(
        400,
      );
      const { accessToken } = await session(owner, 'client');
      const other = await seedOwner();
      await book(await seedPlace(other.id), accessToken).expect(201);
      await http('get', '/owner/location', accessToken).expect(403);
    });

    it('tells the person once, with the reason', async () => {
      const owner = await seedOwner();
      await revoke(owner).expect(200);
      const notices = await noticesOf(owner);
      expect(notices).toHaveLength(1);
      expect(notices[0]).toMatchObject({
        type: 'OWNER_APPLICATION_DECIDED',
        audience: 'client',
      });
      expect(notices[0].message).toContain(REASON);
      expect(notices[0].message).not.toContain('VND');
      await until(() => pushed.includes(owner.id));
    });

    it('refuses bad reasons, targets and callers', async () => {
      const owner = await seedOwner();
      const place = await seedPlace(owner.id);
      for (const reason of [undefined, '', '   ', 5, 'x'.repeat(501)])
        await http('post', `/admin/owners/${owner.id}/revoke`, adminToken, {
          reason,
        }).expect(400);
      for (const { id } of [customer, admin]) {
        await revoke({ id }).expect(400);
        await http('get', `/admin/owners/${id}/revocation`, adminToken).expect(
          400,
        );
      }
      await revoke({ id: 999_999 }).expect(404);
      await http('get', '/admin/owners/999999/revocation', adminToken).expect(
        404,
      );
      const { accessToken } = await session(owner, 'cms');
      for (const token of [accessToken, customerToken]) {
        await revoke(owner, REASON, token).expect(403);
        await http('get', `/admin/owners/${owner.id}/revocation`, token).expect(
          403,
        );
      }
      await http('post', `/admin/owners/${owner.id}/revoke`, undefined, {
        reason: REASON,
      }).expect(401);
      await expectStillOwner(owner, [place]);
    });

    it('takes effect once for two admins', async () => {
      const owner = await seedOwner();
      const results = await Promise.all([revoke(owner), revoke(owner)]);
      expect(results.map(({ status }) => status).sort()).toEqual([200, 400]);
      expect(await userOf(owner)).toMatchObject({ tokenVersion: 1 });
      expect(await noticesOf(owner)).toHaveLength(1);
    });

    it('works on a blocked account and without an application or place', async () => {
      const blocked = await seedOwner({ status: 2 });
      await revoke(blocked).expect(200);
      expect(await userOf(blocked)).toMatchObject({ userRole: 2, status: 2 });

      const legacy = await seedUser('legacy', 1);
      expect(await preview(legacy)).toEqual(clean);
      expect((await revoke(legacy).expect(200)).body).toMatchObject({
        hiddenLocations: 0,
      });
      expect(await noticesOf(legacy)).toHaveLength(1);
    });

    it('closes waiting unlock requests', async () => {
      const owner = await seedOwner();
      const place = await seedPlace(owner.id, { isActive: 0, isLocked: 1 });
      const { accessToken } = await session(owner, 'cms');
      await http(
        'post',
        `/owner/location/${place}/unlock-requests`,
        accessToken,
        { message: 'Đã sửa' },
      ).expect(201);
      await revoke(owner).expect(200);
      const [unlock] = await rows(
        'SELECT * FROM tb_location_unlock_request WHERE locationId = ?',
        [place],
      );
      expect(unlock).toMatchObject({ status: 'REJECTED', decidedBy: admin.id });
      expect(unlock.rejectReason).toBeTruthy();
      expect(unlock.decidedAt).toBeTruthy();
      const { body } = await http(
        'get',
        '/admin/location-unlock-requests',
        adminToken,
      ).expect(200);
      expect((body as { pendingCount: number }).pendingCount).toBe(0);
    });

    it('changes nothing when the last step fails', async () => {
      const owner = await seedOwner();
      const place = await seedPlace(owner.id);
      const revoked: unknown[] = [];
      const listen = (event: unknown) => revoked.push(event);
      const events = app.get(EventEmitter2);
      events.on('session.revoked', listen);
      const stage = jest
        .spyOn(app.get(NotificationWriter), 'stage')
        .mockRejectedValueOnce(new Error('no notice'));
      try {
        await revoke(owner).expect(500);
        expect(stage).toHaveBeenCalledTimes(1);
      } finally {
        stage.mockRestore();
        events.off('session.revoked', listen);
      }
      await expectStillOwner(owner, [place]);
      expect(await applicationsOf(owner)).toMatchObject([
        { status: 'APPROVED', rejectReason: null },
      ]);
      expect(revoked).toEqual([]);
    });

    it('keeps the history', async () => {
      const owner = await seedOwner();
      const place = await seedPlace(owner.id);
      const bookingId = await seedBooking(place, BookingStatus.COMPLETED);
      await insert('tb_location_review', {
        userId: customer.id,
        locationId: place,
        bookingId,
        rating: 5,
        ownerReply: 'Cảm ơn',
      });
      await insert('tb_location_question', {
        userId: customer.id,
        locationId: place,
        content: 'Có sân không?',
        answer: 'Có',
        answeredAt: utc(0),
      });
      await seedAccount(owner.id);
      await seedPayout(owner.id, place, PayoutStatus.PAID, 50000);
      const history = async () => ({
        bookings: await rows('SELECT * FROM tb_booking WHERE locationId = ?', [
          place,
        ]),
        reviews: await rows(
          'SELECT * FROM tb_location_review WHERE locationId = ?',
          [place],
        ),
        questions: await rows(
          'SELECT * FROM tb_location_question WHERE locationId = ?',
          [place],
        ),
        payouts: await rows('SELECT * FROM tb_owner_payout WHERE ownerId = ?', [
          owner.id,
        ]),
        accounts: await rows(
          'SELECT * FROM tb_owner_bank_account WHERE ownerId = ?',
          [owner.id],
        ),
        owner: (await placeOf(place)).ownerId,
      });
      const before = await history();
      await revoke(owner).expect(200);
      expect(await history()).toEqual(before);
    });
  });

  describe('US2 unfinished business blocks it', () => {
    /** The preview and the refusal must tell the same. */
    const expectBlocked = async (
      owner: Person,
      expected: Partial<Preview>,
      places: number[],
    ) => {
      const seen = await preview(owner);
      expect(seen).toMatchObject({ ...expected, canRevoke: false });
      const { body } = await revoke(owner).expect(409);
      expect((body as { blockers: Preview }).blockers).toEqual(seen);
      expect((body as { message: string }).message).toBeTruthy();
      await expectStillOwner(owner, places);
    };

    it.each<[string, BookingStatus, Record<string, unknown>]>([
      ['new', BookingStatus.CREATED, {}],
      ['unpaid', BookingStatus.PENDING_PAYMENT, {}],
      ['confirmed', BookingStatus.CONFIRMED, {}],
      ['checked in', BookingStatus.CHECKED_IN, {}],
      [
        'no-show waiting for the guest',
        BookingStatus.NO_SHOW,
        { noShowState: NoShowState.WAITING_GUEST, noShowAt: utc(0) },
      ],
      [
        'disputed no-show',
        BookingStatus.NO_SHOW,
        { noShowState: NoShowState.DISPUTED, noShowAt: utc(0) },
      ],
    ])('a %s booking', async (_, status, extra) => {
      const owner = await seedOwner();
      const place = await seedPlace(owner.id);
      const booking = await seedBooking(place, status, extra);
      await expectBlocked(owner, { openBookings: 1, activeLocations: 1 }, [
        place,
      ]);
      await rows('UPDATE tb_booking SET status = ? WHERE id = ?', [
        BookingStatus.CANCELLED,
        booking,
      ]);
      await revoke(owner).expect(200);
    });

    it('counts bookings of every place, deleted ones too', async () => {
      const owner = await seedOwner();
      const place = await seedPlace(owner.id);
      const deleted = await seedPlace(owner.id, { deletedAt: utc(0) });
      await seedBooking(place, BookingStatus.CONFIRMED);
      await seedBooking(deleted, BookingStatus.CONFIRMED);
      await expectBlocked(owner, { openBookings: 2, activeLocations: 1 }, [
        place,
      ]);
    });

    it('not finished bookings', async () => {
      const owner = await seedOwner();
      const place = await seedPlace(owner.id);
      await seedBooking(place, BookingStatus.COMPLETED);
      await seedBooking(place, BookingStatus.CANCELLED);
      await seedBooking(place, BookingStatus.NO_SHOW, {
        noShowState: NoShowState.CLOSED,
      });
      expect(await preview(owner)).toEqual({ ...clean, activeLocations: 1 });
      await revoke(owner).expect(200);
    });

    it('a running payout, even without an account', async () => {
      const owner = await seedOwner();
      const place = await seedPlace(owner.id);
      await seedPayout(owner.id, place, PayoutStatus.PROCESSING, 40000);
      await expectBlocked(
        owner,
        { processingPayouts: { count: 1, amount: 40000 } },
        [place],
      );
    });

    it('unpaid payouts only once they can be paid', async () => {
      const owner = await seedOwner();
      const place = await seedPlace(owner.id);
      await seedPayout(owner.id, place, PayoutStatus.PENDING, 40000);
      await seedPayout(owner.id, place, PayoutStatus.FAILED, 25000);
      await seedPayout(owner.id, place, PayoutStatus.PAID, 99000);
      const owed = { count: 2, amount: 65000 };

      await seedAccount(owner.id);
      await expectBlocked(
        owner,
        { payablePayouts: owed, payoutsWithoutAccount: none },
        [place],
      );

      await rows('DELETE FROM tb_owner_bank_account WHERE ownerId = ?', [
        owner.id,
      ]);
      expect(await preview(owner)).toEqual({
        ...clean,
        payoutsWithoutAccount: owed,
        activeLocations: 1,
      });
      await revoke(owner).expect(200);
      expect(
        await rows(
          "SELECT amount FROM tb_owner_payout WHERE ownerId = ? AND status <> 'PAID' ORDER BY id",
          [owner.id],
        ),
      ).toEqual([{ amount: 40000 }, { amount: 25000 }]);
      expect((await noticesOf(owner))[0].message).toContain('65000 VND');
    });

    it('never leaves a booking made at the same time', async () => {
      for (let round = 0; round < 10; round++) {
        const owner = await seedOwner();
        const place = await seedPlace(owner.id);
        const [booked, revoked] = await Promise.all([
          book(place),
          revoke(owner),
        ]);
        expect([
          [201, 409],
          [404, 200],
        ]).toContainEqual([booked.status, revoked.status]);
        await rows('UPDATE tb_booking SET status = ? WHERE locationId = ?', [
          BookingStatus.CANCELLED,
          place,
        ]);
      }
    }, 30_000);

    it('never misses the share of a cancellation made at the same time', async () => {
      for (let round = 0; round < 10; round++) {
        const owner = await seedOwner();
        await seedAccount(owner.id);
        const place = await seedPlace(owner.id);
        const code = `C21${++sequence}${tag.slice(0, 8)}`;
        const bookingId = await seedBooking(place, BookingStatus.CONFIRMED, {
          bookingCode: code,
        });
        await insert('tb_payment', {
          userId: customer.id,
          bookingId,
          payosOrderCode: 21_000 + round,
          amount: 150000,
          status: PaymentStatus.PAID,
          paidAt: utc(0),
        });
        const [cancelled, revoked] = await Promise.all([
          http('post', '/transactions/cancel-booking', customerToken, {
            bookingCode: code,
            bankName: 'VCB',
            accountNumber: '5555566666',
            accountHolder: 'KHACH',
          }),
          revoke(owner),
        ]);
        expect(cancelled.status).toBeLessThan(300);
        expect(revoked.status).toBe(409);
        expect(await preview(owner)).toMatchObject({
          openBookings: 0,
          payablePayouts: { count: 1 },
        });
      }
    }, 30_000);

    it('leaves no place on when one is added or turned on at the same time', async () => {
      for (let round = 0; round < 10; round++) {
        const owner = await seedOwner();
        const hidden = await seedPlace(owner.id, { isActive: 0 });
        const { accessToken } = await session(owner, 'cms');
        const [created, turnedOn, revoked] = await Promise.all([
          http('post', '/owner/location', accessToken, newPlace()),
          http('patch', `/owner/location/${hidden}`, accessToken, {
            isActive: true,
          }),
          revoke(owner),
        ]);
        expect(revoked.status).toBe(200);
        expect([201, 401, 403]).toContain(created.status);
        expect([200, 401, 403]).toContain(turnedOn.status);
        expect(
          await rows(
            'SELECT id FROM tb_location WHERE ownerId = ? AND isActive = 1',
            [owner.id],
          ),
        ).toEqual([]);
      }
    }, 30_000);

    it.each([
      ['booking', 201, 409],
      ['removal', 404, 200],
    ])(
      'lets only one of the two through when the %s waits first',
      async (first, booked, revoked) => {
        const owner = await seedOwner();
        const place = await seedPlace(owner.id);
        let results: Promise<{ status: number }[]>;
        await holding(async (runner) => {
          await runner.query(
            'SELECT id FROM tb_location WHERE id = ? FOR UPDATE',
            [place],
          );
          const start = [
            () => book(place).then((response) => response),
            () => revoke(owner).then((response) => response),
          ];
          const order = first === 'booking' ? [0, 1] : [1, 0];
          const running: Promise<{ status: number }>[] = [];
          for (const index of order) {
            running[index] = start[index]();
            await pause(400);
          }
          results = Promise.all(running);
          await runner.commitTransaction();
        });
        expect((await results!).map(({ status }) => status)).toEqual([
          booked,
          revoked,
        ]);
      },
    );

    /**
     * The requests above rarely meet in the narrow window, so this one holds
     * the locks until every owner request is past the role guard.
     */
    it('refuses owner requests that were waiting for the lock', async () => {
      const owner = await seedOwner();
      const hidden = await seedPlace(owner.id, { isActive: 0 });
      const locked = await seedPlace(owner.id, { isActive: 0, isLocked: 1 });
      const { accessToken } = await session(owner, 'cms');
      let waiting: Promise<{ status: number }[]>;
      await holding(async (runner) => {
        await runner.query(
          'SELECT id FROM tb_user_default WHERE id = ? FOR UPDATE',
          [owner.id],
        );
        await runner.query(
          'SELECT id FROM tb_location WHERE id IN (?, ?) FOR UPDATE',
          [hidden, locked],
        );
        waiting = Promise.all([
          http('post', '/owner/location', accessToken, newPlace()),
          http('patch', `/owner/location/${hidden}`, accessToken, {
            isActive: true,
          }),
          http(
            'post',
            `/owner/location/${locked}/unlock-requests`,
            accessToken,
            { message: 'Đã sửa' },
          ),
          http('put', '/owner/bank-account', accessToken, {
            bankBin: '970436',
            accountNumber: '1111122222',
            accountHolder: 'NGUYEN VAN A',
            currentPassword: password,
          }),
        ]);
        await pause(700);
        await runner.query(
          'UPDATE tb_user_default SET userRole = 2 WHERE id = ?',
          [owner.id],
        );
        await runner.commitTransaction();
      });
      expect((await waiting!).map(({ status }) => status)).toEqual([
        403, 403, 403, 403,
      ]);
      expect(
        await rows(
          'SELECT id, isActive FROM tb_location WHERE ownerId = ? ORDER BY id',
          [owner.id],
        ),
      ).toEqual([
        { id: hidden, isActive: 0 },
        { id: locked, isActive: 0 },
      ]);
      expect(
        await rows(
          'SELECT id FROM tb_location_unlock_request WHERE ownerId = ?',
          [owner.id],
        ),
      ).toEqual([]);
      expect(
        await rows('SELECT id FROM tb_owner_bank_account WHERE ownerId = ?', [
          owner.id,
        ]),
      ).toEqual([]);
    });
  });

  describe('US3 applying again', () => {
    it('starts over and can be removed again', async () => {
      const owner = await seedOwner();
      const place = await seedPlace(owner.id);
      const locked = await seedPlace(owner.id, { isLocked: 1 });
      await revoke(owner).expect(200);

      const { accessToken } = await session(owner, 'client');
      await http('post', '/users/me/owner-request', accessToken, {
        businessName: 'UC21 lần hai',
        businessAddress: '22 Test',
      }).expect(({ status }) => expect(status).toBeLessThan(300));
      expect((await applicationsOf(owner)).map(({ status }) => status)).toEqual(
        ['REVOKED', 'PENDING'],
      );

      await http('patch', `/admin/owners/${owner.id}/status`, adminToken, {
        status: 'approved',
      }).expect(200);
      expect((await applicationsOf(owner)).map(({ status }) => status)).toEqual(
        ['REVOKED', 'APPROVED'],
      );
      await http('get', `/locations/${place}`).expect(404);
      const cms = await session(owner, 'cms');
      const turnOn = (id: number) =>
        http('patch', `/owner/location/${id}`, cms.accessToken, {
          isActive: true,
        });
      await turnOn(locked).expect(403);
      await turnOn(place).expect(200);
      await http('post', '/owner/location', cms.accessToken, newPlace()).expect(
        201,
      );
      await http('get', `/locations/${place}`).expect(200);

      await revoke(owner, 'Lần hai').expect(200);
      expect(await applicationsOf(owner)).toMatchObject([
        { status: 'REVOKED', rejectReason: REASON },
        { status: 'REVOKED', rejectReason: 'Lần hai' },
      ]);
      expect(await noticesOf(owner)).toHaveLength(2);
    });
  });
});
