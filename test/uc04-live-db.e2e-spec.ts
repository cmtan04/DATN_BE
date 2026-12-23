import {
  PAYMENT_GATEWAY,
  type IPaymentGateway,
} from '@/common/interfaces/payment-gateway.interface';
import { BookingProcessService } from '@/services/bookingProcess.service';
import { BookingService } from '@/services/booking.service';
import { PaymentService } from '@/services/payment.service';
import { UserService } from '@/services/user.service';
import { TransactionEmailService } from '@/services/transaction-email.service';
import { NotificationWriter } from '@/services/notification-writer.service';
jest.mock('@/utils/nanoID.util', () => ({
  generateCode: () => randomUUID().slice(0, 16),
}));

import { randomUUID } from 'node:crypto';
import * as path from 'node:path';
import * as dotenv from 'dotenv';
import { createConnection } from 'mysql2/promise';
import { DataSource, In } from 'typeorm';
import {
  addTransactionalDataSource,
  initializeTransactionalContext,
} from 'typeorm-transactional';
import {
  BadRequestException,
  type INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import request from 'supertest';
import {
  BookingStatus,
  BookingType,
  PaymentStatus,
  RefundStatus,
} from '@/assets/enum/payment.enum';
import { UserRole, UserStatus } from '@/assets/enum/user.enum';
import { RolesGuard } from '@/common/guards/role.guard';
import { JwtAuthGuard } from '@/common/jwt/jwt.guard';
import { BookingProcessModule } from '@/modules/bookingProcess.module';
import { BookingExpirationScheduler } from '@/services/booking-expiration.scheduler';
import { utcDriver } from '@/data-source';
import { MailService } from '@/services/mail.service';
import { PayOSService } from '@/services/payos.service';
import { HoldSlotCacheService } from '@/services/hold-slot-cache.service';
import type {
  CreatePayosPaymentLinkInput,
  Webhook,
} from '@/dtos/payment/payos.dto';
import { TBBooking } from '@/entities/booking.entity';
import { TBLocationAddress } from '@/entities/location/location-address.entity';
import { TBLocationFavourite } from '@/entities/location/location_favourite.entity';
import { TBLocationMedia } from '@/entities/location/location_media.entity';
import { TBLocationReview } from '@/entities/location/location_review.entity';
import { TBLocationService } from '@/entities/location/location_service.entity';
import { TBLocationType } from '@/entities/location/location_type.entity';
import { TBLocation } from '@/entities/location/location.entity';
import { TBLocationAvailability } from '@/entities/location_availability.entity';
import { TBNotification } from '@/entities/notifications.entity';
import { TBOTP } from '@/entities/otp.entity';
import { TBPayment } from '@/entities/payment.entity';
import { TBPayosWebhookEvent } from '@/entities/payos-webhook-event.entity';
import { TBRefundRequest } from '@/entities/refund_request.entity';
import { TBService } from '@/entities/service.entity';
import { TBOwnerBankAccount } from '@/entities/owner_bank_account.entity';
import { TBOwnerPayout } from '@/entities/owner_payout.entity';
import { TBTokenBlacklist } from '@/entities/token_blacklist.entity';
import { TBOwnerApplication } from '@/entities/user/owner_application.entity';
import { TBUserDefault } from '@/entities/user/user_default.entity';
import { TBUserProfile } from '@/entities/user/user_profile.entity';
import { TBUserDeviceToken } from '@/entities/user_device_token.entity';

const ENTITIES = [
  TBLocation,
  TBLocationReview,
  TBLocationAvailability,
  TBLocationAddress,
  TBLocationMedia,
  TBLocationService,
  TBLocationType,
  TBBooking,
  TBNotification,
  TBUserDeviceToken,
  TBPayment,
  TBPayosWebhookEvent,
  TBService,
  TBUserDefault,
  TBUserProfile,
  TBOwnerApplication,
  TBOTP,
  TBLocationFavourite,
  TBRefundRequest,
  TBTokenBlacklist,
  TBOwnerBankAccount,
  TBOwnerPayout,
];

const describeLive = process.env.LIVE_E2E === '1' ? describe : describe.skip;

interface BookingFixture {
  id: number;
  bookingCode: string;
  totalAmount: number;
  depositAmount: number;
  holdExpiresAt: string;
}
interface CheckoutFixture {
  orderCode: number;
  paymentId: number;
  holdExpiresAt: string;
  depositAmount: number;
}

describeLive('UC-04 live MySQL migrations + Nest HTTP + SSE', () => {
  jest.setTimeout(60000);
  const schema = 'uc04_e2e_' + randomUUID().replaceAll('-', '');
  let admin: Awaited<ReturnType<typeof createConnection>> | undefined;
  let migrations: DataSource | undefined;
  let db: DataSource;
  let app: INestApplication | undefined;
  let url: string;
  let schemaCreated = false;
  let token: string;
  let ownerToken: string;
  let locationId: number;

  const createPaymentLink = jest.fn(
    async (input: CreatePayosPaymentLinkInput) => ({
      orderCode: input.orderCode,
      qrCode: 'fixture-qr',
      bankName: 'Fixture Bank',
      accountName: 'Fixture Name',
      accountNumber: '12345',
      ammount: input.amount,
      description: input.description,
      expiredAt: input.expiredAt,
    }),
  );
  const cancelPaymentLink = jest
    .fn()
    .mockResolvedValue({ status: 'CANCELLED' });
  const retrievePaymentLink = jest
    .fn()
    .mockResolvedValue({ status: 'PENDING' });
  const verifyWebhook = jest.fn(async (payload: Webhook) => {
    if (payload.signature !== 'fixture-valid')
      throw new BadRequestException('Invalid signature');
    return payload.data;
  });
  const sendMail = jest.fn().mockResolvedValue(undefined);

  beforeAll(async () => {
    dotenv.config({ path: path.resolve(__dirname, '../.env'), quiet: true });
    const options = {
      host: '127.0.0.1',
      port: 3306,
      user: process.env.DB_USERNAME || 'root',
      password: process.env.DB_PASSWORD || '',
      charset: 'utf8mb4',
    };
    admin = await createConnection(options);
    await admin.query(
      'CREATE DATABASE ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci',
      [schema],
    );
    schemaCreated = true;
    const orm = {
      type: 'mysql' as const,
      ...utcDriver,
      host: options.host,
      port: options.port,
      username: options.user,
      password: options.password,
      charset: options.charset,
      database: schema,
      timezone: 'Z',
      synchronize: false,
      entities: ENTITIES,
      migrations: [path.resolve(__dirname, '../src/migrations/*.ts')],
    };
    migrations = await new DataSource(orm).initialize();
    const executed = await migrations.runMigrations();
    const uc04Index = executed.findIndex(
      ({ name }) => name === 'Uc04BookingHoldAndPayment1797638400000',
    );
    expect(uc04Index).toBeGreaterThan(-1);
    for (let i = executed.length; i > uc04Index; i--)
      await migrations.undoLastMigration();
    const runner = migrations.createQueryRunner();
    try {
      expect(await runner.hasColumn('tb_booking', 'holdExpiresAt')).toBe(false);
      expect(await runner.hasColumn('tb_payment', 'paidAt')).toBe(false);
      await runner.query(
        "INSERT INTO tb_booking (userId,locationId,bookingCode,roomNumber,startDate,endDate,status,totalAmount,createdAt) VALUES (0,0,'BACKFILL-UC04',1,'2030-01-01','2030-01-02',0,100000,'2026-12-18 01:00:00')",
      );
      await migrations.runMigrations();
      expect(await runner.hasColumn('tb_payment', 'paidAt')).toBe(true);
      expect(
        await runner.query(
          "SELECT TIMESTAMPDIFF(MINUTE, createdAt, holdExpiresAt) AS minutes FROM tb_booking WHERE bookingCode = 'BACKFILL-UC04'",
        ),
      ).toEqual([{ minutes: '10' }]);
      await runner.query(
        "DELETE FROM tb_booking WHERE bookingCode = 'BACKFILL-UC04'",
      );
    } finally {
      await runner.release();
    }

    initializeTransactionalContext();
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              JWT_ACCESS_SECRET: randomUUID(),
              PAYOS_RETURN_URL: 'https://client.example.test/payment/return',
              PAYOS_CANCEL_URL: 'https://client.example.test/payment/cancel',
            }),
          ],
        }),
        EventEmitterModule.forRoot(),
        TypeOrmModule.forRootAsync({
          useFactory: () => ({ ...orm, retryAttempts: 1 }),
          dataSourceFactory: async (options) =>
            addTransactionalDataSource(new DataSource(options!)),
        }),
        BookingProcessModule,
      ],
      providers: [
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    })
      .overrideProvider(PayOSService)
      .useValue({
        createPaymentLink,
        cancelPaymentLink,
        retrievePaymentLink,
        verifyWebhook,
      })
      .overrideProvider(MailService)
      .useValue({ sendMail })
      .compile();
    db = module.get(DataSource);
    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ transform: true, whitelist: true }),
    );
    await app.listen(0, '127.0.0.1');
    url = await app.getUrl();
    const createUser = async (name: string, userRole: UserRole) => {
      const profile = await db
        .getRepository(TBUserProfile)
        .save({ fullName: name, phoneNumber: '0901234567' });
      return db.getRepository(TBUserDefault).save({
        email: 'e2e-uc04-' + name + '@example.test',
        password: 'fixture-only',
        userRole,
        status: UserStatus.ACTIVE,
        isEmailVerified: true,
        userProfileId: profile.id,
      });
    };
    const owner = await createUser('owner', UserRole.OWNER);
    const customer = await createUser('customer', UserRole.USER);
    await createUser('admin', UserRole.ADMIN);
    const jwt = module.get(JwtService);
    token = jwt.sign({
      sub: customer.id,
      aud: 'client',
      jti: randomUUID(),
      tokenType: 'access',
    });
    ownerToken = jwt.sign({
      sub: owner.id,
      aud: 'client',
      jti: randomUUID(),
      tokenType: 'access',
    });
    const location = await db.getRepository(TBLocation).save({
      ownerId: owner.id,
      name: 'E2E UC-04',
      price: 600000,
      hourlyPrice: 120000,
      nightlyPrice: 600000,
      minHours: 2,
      bufferMinutes: 15,
      area: 30,
      priceUnit: 'VND',
      maxGuestCount: 2,
      quantity: 1,
      isActive: true,
      isLocked: false,
    });
    locationId = location.id;
  });

  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      try {
        if (migrations?.isInitialized) await migrations.destroy();
      } finally {
        try {
          if (schemaCreated) {
            await admin!.query('DROP DATABASE ??', [schema]);
            const [remaining] = await admin!.query(
              'SELECT SCHEMA_NAME FROM INFORMATION_SCHEMA.SCHEMATA WHERE SCHEMA_NAME = ?',
              [schema],
            );
            expect(remaining).toEqual([]);
          }
        } finally {
          await admin?.end();
        }
      }
    }
  });

  const hourly = (hours: number) => {
    const startTime = new Date(Date.now() + hours * 3_600_000);
    return {
      locationId,
      roomNumber: 1,
      bookingType: BookingType.HOURLY,
      startTime,
      endTime: new Date(startTime.getTime() + 2 * 3_600_000),
    };
  };
  const create = async (hours: number) => {
    const response = await request(url)
      .post('/booking')
      .auth(token, { type: 'bearer' })
      .send({ ...hourly(hours), note: 'E2E fixture', totalAmount: 1 })
      .expect(201);
    return response.body as BookingFixture;
  };
  const checkout = async (booking: BookingFixture) => {
    const response = await request(url)
      .post('/transactions/checkout')
      .auth(token, { type: 'bearer' })
      .send({ bookingCode: booking.bookingCode, note: '' })
      .expect(201);
    return response.body as CheckoutFixture;
  };
  const webhook = (payment: CheckoutFixture, signature = 'fixture-valid') =>
    request(url)
      .post('/transactions/webhook')
      .send({
        desc: 'fixture',
        signature,
        data: {
          orderCode: payment.orderCode,
          transactionDateTime: '2030-01-01T00:00:00+07:00',
          amount: payment.depositAmount,
          code: '00',
        },
      });
  const cancel = (booking: BookingFixture, bank: object = {}) =>
    request(url)
      .post('/transactions/cancel-booking')
      .auth(token, { type: 'bearer' })
      .send({ bookingCode: booking.bookingCode, ...bank });

  // The tests share one customer, who may hold only three unpaid bookings.
  afterEach(async () => {
    if (!app) return;
    await db
      .getRepository(TBBooking)
      .update(
        { status: In([BookingStatus.CREATED, BookingStatus.PENDING_PAYMENT]) },
        { holdExpiresAt: new Date(Date.now() - 60_000) },
      );
    await app.get(BookingExpirationScheduler).handleExpiredBookings();
  });

  it('serializes competing bookings at the DB lock and rejects self-booking', async () => {
    const body = hourly(120);
    await request(url)
      .post('/booking')
      .auth(ownerToken, { type: 'bearer' })
      .send(body)
      .expect(403);
    const cache = app!.get(HoldSlotCacheService);
    const cacheRead = jest.spyOn(cache, 'getHeldRooms').mockReturnValue(0);
    try {
      const requests = await Promise.all(
        Array.from({ length: 8 }, () =>
          request(url)
            .post('/booking')
            .auth(token, { type: 'bearer' })
            .send(body),
        ),
      );
      expect(requests.map(({ status }) => status).sort()).toEqual([
        201, 400, 400, 400, 400, 400, 400, 400,
      ]);
      expect(
        await db
          .getRepository(TBBooking)
          .countBy({ locationId, status: BookingStatus.CREATED }),
      ).toBe(1);
    } finally {
      cacheRead.mockRestore();
    }
  });

  it('persists a ten-minute NIGHTLY hold, expires an unpaid payment and restores its room', async () => {
    const date = new Date(Date.now() + 10 * 86_400_000);
    const payload = {
      locationId,
      roomNumber: 1,
      note: 'Tầng cao',
      startDate: date.toISOString().slice(0, 10),
      endDate: new Date(date.getTime() + 86_400_000).toISOString().slice(0, 10),
    };
    const result = await request(url)
      .post('/booking')
      .auth(token, { type: 'bearer' })
      .send(payload)
      .expect(201);
    const booking = result.body as BookingFixture;
    expect(booking.totalAmount).toBe(600000);
    const stored = await db
      .getRepository(TBBooking)
      .findOneByOrFail({ id: booking.id });
    expect(stored.holdExpiresAt!.getTime() - stored.createdAt.getTime()).toBe(
      600000,
    );
    const payment = await checkout(booking);
    await db
      .getRepository(TBBooking)
      .update(booking.id, { holdExpiresAt: new Date(Date.now() - 1000) });
    const calls = createPaymentLink.mock.calls.length;
    await request(url)
      .post('/transactions/checkout')
      .auth(token, { type: 'bearer' })
      .send({ bookingCode: booking.bookingCode })
      .expect(400);
    expect(createPaymentLink).toHaveBeenCalledTimes(calls);
    await Promise.all([
      app!.get(BookingExpirationScheduler).handleExpiredBookings(),
      app!.get(BookingExpirationScheduler).handleExpiredBookings(),
    ]);
    expect(
      await db.getRepository(TBBooking).findOneBy({ id: booking.id }),
    ).toMatchObject({ status: BookingStatus.CANCELLED, note: 'Tầng cao' });
    expect(
      await db.getRepository(TBPayment).findOneBy({ id: payment.paymentId }),
    ).toMatchObject({ status: PaymentStatus.EXPIRED });
    await webhook(payment).expect(200);
    expect(
      await db.getRepository(TBPayosWebhookEvent).findOneBy({
        payosEventKey: payment.orderCode + '_2030-01-01 00:00:00',
      }),
    ).toMatchObject({
      type: 'verified_late_payment_requires_reconciliation',
      paymentId: payment.paymentId,
      amount: payment.depositAmount,
    });
    const alerts = () =>
      db.query(
        "SELECT u.userRole, n.message, n.audience FROM tb_notification n JOIN tb_user_default u ON u.id = n.userId WHERE n.eventKey LIKE 'payment:%:reconcile:%'",
      );
    expect(await alerts()).toEqual([
      {
        userRole: UserRole.ADMIN,
        message: expect.stringContaining(booking.bookingCode) as string,
        audience: 'cms',
      },
    ]);
    await webhook(payment).expect(200);
    expect(await alerts()).toHaveLength(1);
    // The guest gets everything back through the normal refund queue.
    expect(
      await db.getRepository(TBPayment).findOneBy({ id: payment.paymentId }),
    ).toMatchObject({
      status: PaymentStatus.REFUND_PENDING,
      paidAt: expect.any(Date) as Date,
    });
    expect(
      await db.getRepository(TBRefundRequest).findBy({ bookingId: booking.id }),
    ).toEqual([
      expect.objectContaining({
        status: RefundStatus.NEEDS_BANK_INFO,
        refundAmount: payment.depositAmount,
        cancellationFee: 0,
      }),
    ]);
    await request(url)
      .put('/transactions/refund-account')
      .auth(token, { type: 'bearer' })
      .send({
        bookingCode: booking.bookingCode,
        bankBin: '970436',
        accountNumber: '1234567',
        accountHolder: 'E2E',
      })
      .expect(200);
    await request(url)
      .post('/booking')
      .auth(token, { type: 'bearer' })
      .send(payload)
      .expect(201);
  });

  it('accepts twenty duplicate webhook requests with one settlement and sends an SSE update', async () => {
    const booking = await create(90);
    const payment = await checkout(booking);
    expect(payment).toMatchObject({
      depositAmount: 36000,
      holdExpiresAt: booking.holdExpiresAt,
    });
    await webhook(payment, 'invalid').expect(400);
    await request(url)
      .get('/transactions/stream')
      .query({ paymentId: payment.paymentId, token: ownerToken })
      .expect(403);
    const abort = new AbortController();
    const streamUrl = new URL('/transactions/stream', url);
    streamUrl.search = new URLSearchParams({
      paymentId: String(payment.paymentId),
      token,
    }).toString();
    try {
      const stream = await fetch(streamUrl, {
        signal: AbortSignal.any([abort.signal, AbortSignal.timeout(15000)]),
      });
      expect(stream.headers.get('content-type')).toContain('text/event-stream');
      const results = await Promise.all(
        Array.from({ length: 20 }, () => webhook(payment).expect(200)),
      );
      expect(
        results.filter(
          ({ body }) =>
            (body as { message: string }).message ===
            'Webhook already processed',
        ),
      ).toHaveLength(19);
      const reader = stream.body!.getReader();
      const decoder = new TextDecoder();
      let data = '';
      while (!data.includes('"paymentStatus":1')) {
        const chunk = await reader.read();
        if (chunk.done) break;
        data += decoder.decode(chunk.value, { stream: true });
      }
      expect(data).toContain('"paymentStatus":1');
      expect(
        await db.getRepository(TBPayment).findOneBy({ id: payment.paymentId }),
      ).toMatchObject({ status: PaymentStatus.PAID, paidAt: expect.any(Date) });
      expect(
        await db.getRepository(TBBooking).findOneBy({ id: booking.id }),
      ).toMatchObject({ status: BookingStatus.CONFIRMED });
      expect(
        await db
          .getRepository(TBNotification)
          .countBy({ eventKey: 'payment:' + payment.paymentId + ':succeeded' }),
      ).toBe(1);
      expect(
        await db
          .getRepository(TBNotification)
          .countBy({ eventKey: 'booking:' + booking.id + ':created' }),
      ).toBe(2);
    } finally {
      abort.abort();
    }
  });

  it.each([
    [76, 100],
    [48, 50],
    [23, 0],
  ])(
    'applies %s-hour refund policy (%s percent)',
    async (hours, percentage) => {
      const booking = await create(hours);
      const payment = await checkout(booking);
      await webhook(payment).expect(200);
      const bank = percentage
        ? {
            bankBin: '970436',
            accountNumber: '123 4567',
            accountHolder: 'Test',
          }
        : {};
      if (percentage) {
        await cancel(booking).expect(400);
        await cancel(booking, { ...bank, bankBin: '000000' }).expect(400);
        await cancel(booking, { ...bank, accountNumber: '1' }).expect(400);
        expect(
          await db.getRepository(TBBooking).findOneBy({ id: booking.id }),
        ).toMatchObject({ status: BookingStatus.CONFIRMED });
      }
      const response = await cancel(booking, bank).expect(201);
      const refundAmount = Math.round(
        (payment.depositAmount * percentage) / 100,
      );
      expect(response.body).toMatchObject({
        refundPercentage: percentage,
        refundAmount,
        refundRequestId: percentage ? expect.any(Number) : null,
        paymentStatus: percentage
          ? PaymentStatus.REFUND_PENDING
          : PaymentStatus.PAID,
      });
      const refund = await db
        .getRepository(TBRefundRequest)
        .findOneBy({ bookingId: booking.id });
      if (percentage)
        expect(refund).toMatchObject({
          totalAmount: payment.depositAmount,
          refundAmount,
          status: RefundStatus.PENDING,
          bankBin: '970436',
          bankName: 'Vietcombank',
          accountNumber: '1234567',
        });
      else expect(refund).toBeNull();
      const history = await request(url)
        .get('/booking/me')
        .auth(token, { type: 'bearer' })
        .query({ search: booking.bookingCode })
        .expect(200);
      expect(history.body).toMatchObject({
        data: [
          expect.objectContaining({
            holdExpiresAt: booking.holdExpiresAt,
            depositAmount: payment.depositAmount,
            paidAt: expect.any(String),
            refundAmount: percentage ? refundAmount : null,
            refundStatus: percentage ? RefundStatus.PENDING : null,
          }),
        ],
      });
    },
  );

  it('keeps the committed quote and one PayOS order across concurrent and repeated checkout', async () => {
    const booking = await create(210);
    const gatewayCalls = createPaymentLink.mock.calls.length;
    await db
      .getRepository(TBLocation)
      .update(locationId, { hourlyPrice: 300000 });
    try {
      const results = await Promise.all(
        Array.from({ length: 8 }, () => checkout(booking)),
      );
      expect(await checkout(booking)).toEqual(results[0]);
      expect(new Set(results.map(({ paymentId }) => paymentId)).size).toBe(1);
      expect(results[0].depositAmount).toBe(booking.depositAmount);
      expect(
        await db.getRepository(TBPayment).countBy({ bookingId: booking.id }),
      ).toBe(1);
      expect(createPaymentLink).toHaveBeenCalledTimes(gatewayCalls + 1);
      expect(createPaymentLink).toHaveBeenLastCalledWith(
        expect.objectContaining({
          returnUrl: 'https://client.example.test/payment/return',
          cancelUrl: 'https://client.example.test/payment/cancel',
          description: expect.stringMatching(/^[a-z0-9]{1,9}$/i),
        }),
      );
    } finally {
      await db
        .getRepository(TBLocation)
        .update(locationId, { hourlyPrice: 120000 });
    }
  });

  describe('when a payment webhook is lost', () => {
    const paidLink = (payment: CheckoutFixture) => {
      cancelPaymentLink.mockResolvedValue(null);
      retrievePaymentLink.mockResolvedValue({
        status: 'PAID',
        transactions: [
          {
            amount: payment.depositAmount,
            transactionDateTime: '2030-01-01T00:00:00+07:00',
          },
        ],
      });
    };
    const refunds = (booking: BookingFixture) =>
      db.getRepository(TBRefundRequest).findBy({ bookingId: booking.id });
    afterEach(() => {
      cancelPaymentLink.mockResolvedValue({ status: 'CANCELLED' });
      retrievePaymentLink.mockResolvedValue({ status: 'PENDING' });
    });

    it('confirms the booking when its hold ends, and once only', async () => {
      const booking = await create(400);
      const payment = await checkout(booking);
      paidLink(payment);
      await db
        .getRepository(TBBooking)
        .update(booking.id, { holdExpiresAt: new Date(Date.now() - 1000) });
      await app!.get(BookingExpirationScheduler).handleExpiredBookings();
      expect(
        await db.getRepository(TBBooking).findOneBy({ id: booking.id }),
      ).toMatchObject({ status: BookingStatus.CONFIRMED });
      expect(
        await db.getRepository(TBPayment).findOneBy({ id: payment.paymentId }),
      ).toMatchObject({
        status: PaymentStatus.PAID,
        linkClosedAt: expect.any(Date) as Date,
      });
      // The webhook may still come: it is the same money.
      const late = await webhook(payment).expect(200);
      expect(late.body).toEqual({ message: 'Webhook already processed' });
      expect(await refunds(booking)).toEqual([]);
    });

    it('refunds a guest who cancels right after paying, then stops asking', async () => {
      const booking = await create(420);
      const payment = await checkout(booking);
      paidLink(payment);
      await cancel(booking).expect(201);
      expect(await refunds(booking)).toEqual([
        expect.objectContaining({
          status: RefundStatus.NEEDS_BANK_INFO,
          refundAmount: payment.depositAmount,
        }),
      ]);
      const calls = retrievePaymentLink.mock.calls.length;
      await app!.get(BookingExpirationScheduler).handleExpiredBookings();
      expect(retrievePaymentLink).toHaveBeenCalledTimes(calls);
    });
  });

  it('retries a failed PayOS close after the cancelled booking commits', async () => {
    const booking = await create(225);
    const payment = await checkout(booking);
    cancelPaymentLink.mockResolvedValueOnce(null);
    await cancel(booking).expect(502);
    expect(
      await db.getRepository(TBPayment).findOneBy({ id: payment.paymentId }),
    ).toMatchObject({ status: PaymentStatus.CANCELLED, linkClosedAt: null });
    await app!.get(BookingExpirationScheduler).handleExpiredBookings();
    expect(
      await db.getRepository(TBPayment).findOneBy({ id: payment.paymentId }),
    ).toMatchObject({
      status: PaymentStatus.CANCELLED,
      linkClosedAt: expect.any(Date),
    });
    await cancel(booking).expect(400);
  });

  it('recovers a lost create response only after closing the prior gateway order', async () => {
    const booking = await create(275);
    createPaymentLink.mockRejectedValueOnce(
      new Error('fixture lost gateway response'),
    );
    const payment = await checkout(booking);
    const attempts = await db
      .getRepository(TBPayment)
      .find({ where: { bookingId: booking.id }, order: { id: 'ASC' } });
    expect(attempts).toHaveLength(2);
    expect(attempts[0]).toMatchObject({
      status: PaymentStatus.CANCELLED,
      linkClosedAt: expect.any(Date),
    });
    expect(attempts[1]).toMatchObject({
      id: payment.paymentId,
      status: PaymentStatus.UNPAID,
      checkoutDetails: expect.any(Object),
    });
    expect(attempts[0].payosOrderCode).not.toBe(payment.orderCode);
    expect(cancelPaymentLink).toHaveBeenCalledWith(
      attempts[0].payosOrderCode,
      expect.any(String),
    );
  });

  it('fences a stalled checkout claimant when a second backend instance takes over', async () => {
    const booking = await create(295);
    let started!: (order: number) => void;
    let release!: () => void;
    const startedPromise = new Promise<number>((resolve) => {
      started = resolve;
    });
    const waitForRelease = new Promise<void>((resolve) => {
      release = resolve;
    });
    createPaymentLink
      .mockImplementationOnce(async (input) => {
        started(input.orderCode);
        await waitForRelease;
        return {
          orderCode: input.orderCode,
          qrCode: 'stale',
          bankName: 'Fixture Bank',
          accountName: 'Fixture',
          accountNumber: '1234567',
          ammount: input.amount,
          description: input.description,
          expiredAt: input.expiredAt,
        };
      })
      .mockRejectedValueOnce(new Error('fixture provider duplicate'));
    const first = checkout(booking).then(
      (value) => ({ value }),
      (error) => ({ error: String(error) }),
    );
    try {
      const oldOrder = await startedPromise;
      const old = await db
        .getRepository(TBPayment)
        .findOneByOrFail({ payosOrderCode: oldOrder });
      await db
        .getRepository(TBPayment)
        .update(old.id, { updatedAt: new Date(Date.now() - 60_000) });
      const replica = new BookingProcessService(
        db,
        app!.get(BookingService),
        app!.get(PaymentService),
        app!.get<IPaymentGateway>(PAYMENT_GATEWAY),
        app!.get(UserService),
        app!.get(NotificationWriter),
        app!.get(EventEmitter2),
        app!.get(HoldSlotCacheService),
        app!.get(ConfigService),
        app!.get(TransactionEmailService, { strict: false }),
      );
      const replacement = await replica.createCheckout(old.userId, {
        bookingCode: booking.bookingCode,
      });
      expect(replacement.paymentId).not.toBe(old.id);
      expect(replacement.qrCode).toBe('fixture-qr');
      expect(
        await db.getRepository(TBPayment).findOneBy({ id: old.id }),
      ).toMatchObject({
        status: PaymentStatus.CANCELLED,
        checkoutDetails: null,
      });
      const closureCalls = cancelPaymentLink.mock.calls.length;
      release();
      await expect(first).resolves.toMatchObject({
        error: expect.stringContaining('409'),
      });
      expect(cancelPaymentLink).toHaveBeenCalledTimes(closureCalls);
    } finally {
      release();
      await first;
    }
  });

  it('blocks replacement when the provider reports a payment during recovery', async () => {
    const booking = await create(320);
    let oldOrder: number | undefined;
    createPaymentLink.mockImplementationOnce(async (input) => {
      oldOrder = input.orderCode;
      throw new Error('fixture lost create response');
    });
    cancelPaymentLink.mockImplementation(async (order: number) => ({
      status: order === oldOrder ? 'PAID' : 'CANCELLED',
    }));
    const sendCheckout = () =>
      request(url)
        .post('/transactions/checkout')
        .auth(token, { type: 'bearer' })
        .send({ bookingCode: booking.bookingCode });
    try {
      const before = createPaymentLink.mock.calls.length;
      await sendCheckout().expect(502);
      await app!.get(BookingExpirationScheduler).handleExpiredBookings();
      await sendCheckout().expect(409);
      expect(createPaymentLink).toHaveBeenCalledTimes(before + 1);
      expect(
        await db.getRepository(TBPayment).findBy({ bookingId: booking.id }),
      ).toEqual([
        expect.objectContaining({
          payosOrderCode: oldOrder,
          status: PaymentStatus.CANCELLED,
          linkClosedAt: null,
        }),
      ]);
    } finally {
      cancelPaymentLink.mockResolvedValue({ status: 'CANCELLED' });
    }
  });

  it('filters status 0 and 1 independently and closes an unpaid PayOS link', async () => {
    const created = await create(150);
    const pending = await create(160);
    const payment = await checkout(pending);
    for (const [status, booking] of [
      [0, created],
      [1, pending],
    ] as const) {
      const result = await request(url)
        .get('/booking/me')
        .auth(token, { type: 'bearer' })
        .query({ status, search: booking.bookingCode })
        .expect(200);
      expect(result.body).toMatchObject({
        data: [
          expect.objectContaining({
            id: booking.id,
            status,
            paymentStatus: status === 1 ? PaymentStatus.UNPAID : null,
          }),
        ],
        summary: {
          allCount: expect.any(Number),
          pendingCount: expect.any(Number),
        },
      });
      const { summary } = result.body as {
        summary: { allCount: number; pendingCount: number };
      };
      expect(summary.allCount).toBeGreaterThan(summary.pendingCount);
      expect(summary.pendingCount).toBeGreaterThanOrEqual(2);
    }
    await cancel(pending).expect(201);
    expect(cancelPaymentLink).toHaveBeenCalledWith(
      payment.orderCode,
      expect.any(String),
    );
  });
});
