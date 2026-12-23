import { ConfigService } from '@nestjs/config';
import { HoldSlotCacheService } from '@/services/hold-slot-cache.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  addTransactionalDataSource,
  initializeTransactionalContext,
} from 'typeorm-transactional';
import { BookingStatus, PaymentStatus } from '@/assets/enum/payment.enum';
import { TBPayment } from '@/entities/payment.entity';
import { TBPayosWebhookEvent } from '@/entities/payos-webhook-event.entity';
import { BookingProcessService } from '@/services/bookingProcess.service';
import { NotificationWriter } from '@/services/notification-writer.service';

jest.mock('@/utils/nanoID.util', () => ({ generateCode: () => 'FIXTURE' }));
import { NotificationType } from '@/assets/enum/notification.enum';
import { randomUUID } from 'node:crypto';
import { createConnection } from 'mysql2/promise';
import { DataSource, QueryRunner } from 'typeorm';
import { TBBooking } from '@/entities/booking.entity';
import { TBLocation } from '@/entities/location/location.entity';
import { TBNotification } from '@/entities/notifications.entity';
import { TBUserDeviceToken } from '@/entities/user_device_token.entity';
import { BookingRepository } from '@/repositories/booking.repository';
import { NotificationRepository } from '@/repositories/notification.repository';
import { CreateNotifications1780300000000 } from '@/migrations/1780300000000-create-notifications';
import { CreateUserDeviceToken1785000000000 } from '@/migrations/1785000000000-create-user-device-token';
import { Uc02NotificationDelivery1797465600000 } from '@/migrations/1797465600000-uc02-notification-delivery';
import { NotificationTarget1798675200000 } from '@/migrations/1798675200000-notification-target';
import { NotificationAudience1798848000000 } from '@/migrations/1798848000000-notification-audience';

const describeLive =
  process.env.UC02_MYSQL_E2E === '1' ? describe : describe.skip;

describeLive('UC-02 MySQL migration in a disposable local database', () => {
  const database = 'uc02_e2e_' + randomUUID().replaceAll('-', '');
  const user = process.env.UC02_MYSQL_USER;
  const password = process.env.UC02_MYSQL_PASSWORD;
  const port = Number(process.env.UC02_MYSQL_PORT ?? 3306);
  const migration = new Uc02NotificationDelivery1797465600000();
  let connection: Awaited<ReturnType<typeof createConnection>> | undefined;
  let dataSource: DataSource | undefined;
  let runner: QueryRunner;
  let created = false;

  beforeAll(async () => {
    if (!user || password === undefined) {
      throw new Error('Configure UC02_MYSQL_USER and UC02_MYSQL_PASSWORD');
    }
    connection = await createConnection({
      host: '127.0.0.1',
      port,
      user,
      password,
    });
    await connection.query('CREATE DATABASE ' + database);
    created = true;
    initializeTransactionalContext();
    dataSource = await addTransactionalDataSource(
      new DataSource({
        type: 'mysql',
        host: '127.0.0.1',
        port,
        username: user,
        password,
        database,
        entities: [
          TBBooking,
          TBNotification,
          TBUserDeviceToken,
          TBPayment,
          TBPayosWebhookEvent,
          TBLocation,
        ],
        synchronize: false,
      }),
    ).initialize();
    runner = dataSource.createQueryRunner();
    await new CreateNotifications1780300000000().up(runner);
    await new CreateUserDeviceToken1785000000000().up(runner);
    await new NotificationTarget1798675200000().up(runner);
    await runner.query(
      'CREATE TABLE tb_booking (' +
        'id int NOT NULL PRIMARY KEY, createdAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP, ' +
        'updatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP, deletedAt timestamp NULL, ' +
        'userId int NOT NULL, locationId int NOT NULL, bookingCode varchar(32) NOT NULL, ' +
        'bookingType varchar(16) NOT NULL, startDate date NOT NULL, endDate date NOT NULL, ' +
        'startTime datetime NULL, endTime datetime NULL, holdExpiresAt datetime NULL, qrTicketToken varchar(512) NULL, checkedInAt datetime NULL, checkedOutAt datetime NULL, cancelledAt datetime NULL, cancelledBy int NULL, cancelReason varchar(500) NULL, noShowState varchar(16) NULL, noShowAt datetime NULL, noShowBy int NULL, arrivalNote varchar(500) NULL, noShowDecidedBy int NULL, noShowDecisionNote varchar(500) NULL, quotedDepositAmount int NULL, roomNumber int NOT NULL, note text NULL, ' +
        'status int NOT NULL, totalAmount int NOT NULL, currency varchar(3) NOT NULL) ENGINE=InnoDB',
    );
  });

  afterAll(async () => {
    await runner?.release();
    if (dataSource?.isInitialized) await dataSource.destroy();
    try {
      if (created) await connection?.query('DROP DATABASE ' + database);
    } finally {
      await connection?.end();
    }
  });

  it('recovers after partial DDL, keeps old rows and protects rollback', async () => {
    await runner.query(
      "INSERT INTO tb_notification (userId,title,message) VALUES (1,'Old','Old')",
    );
    await runner.query(
      "INSERT INTO tb_user_device_token (userId,token,platform) VALUES (1,'OldToken','ios')",
    );
    const query = runner.query.bind(runner);
    const interruption = jest
      .spyOn(runner, 'query')
      .mockImplementation(async (sql: string, params?: unknown[]) => {
        if (/ALTER TABLE [^a-z]*tb_user_device_token/i.test(sql)) {
          throw new Error('Simulated interruption');
        }
        return query(sql, params);
      });
    try {
      await expect(migration.up(runner)).rejects.toThrow(
        'Simulated interruption',
      );
    } finally {
      interruption.mockRestore();
    }

    expect(await runner.hasColumn('tb_notification', 'eventKey')).toBe(true);
    expect(await runner.hasColumn('tb_user_device_token', 'provider')).toBe(
      false,
    );
    await migration.up(runner);
    await migration.up(runner);
    expect(
      await runner.query('SELECT type,eventKey FROM tb_notification'),
    ).toEqual([{ type: 'GENERAL', eventKey: null }]);
    expect(
      await runner.query(
        'SELECT provider,registrationVersion FROM tb_user_device_token',
      ),
    ).toEqual([{ provider: 'legacy', registrationVersion: 1 }]);

    await runner.query(
      "INSERT INTO tb_notification (userId,title,message,eventKey) VALUES (1,'A','A','booking:1:created')",
    );
    await expect(
      runner.query(
        "INSERT INTO tb_notification (userId,title,message,eventKey) VALUES (1,'B','B','booking:1:created')",
      ),
    ).rejects.toMatchObject({ code: 'ER_DUP_ENTRY' });
    await runner.query(
      "INSERT INTO tb_user_device_token (userId,token,platform) VALUES (2,'oldtoken','android')",
    );
    await expect(migration.down(runner)).rejects.toThrow('collation');
    expect(await runner.hasColumn('tb_notification', 'eventKey')).toBe(true);
    await runner.query('DELETE FROM tb_user_device_token WHERE userId=2');
    await migration.down(runner);
    await migration.down(runner);
    expect(await runner.hasColumn('tb_notification', 'eventKey')).toBe(false);
    expect(await runner.hasColumn('tb_user_device_token', 'provider')).toBe(
      false,
    );
    expect(
      await runner.query('SELECT title FROM tb_notification ORDER BY id'),
    ).toEqual([{ title: 'Old' }, { title: 'A' }]);
  });

  it('serializes registrations and rejects delayed invalidation of a re-bound device', async () => {
    await migration.up(runner);
    if (!dataSource) throw new Error('Missing fixture data source');
    const repo = new NotificationRepository(
      dataSource.getRepository(TBNotification),
      dataSource.getRepository(TBUserDeviceToken),
    );
    const sample = {
      token: 'uc02-rebind-token',
      provider: 'fcm',
      platform: 'ios',
    } as const;
    await repo.upsertDeviceToken({ ...sample, userId: 5 });
    const [old] = await repo.listFcmRecipients(5);
    await Promise.all([
      repo.upsertDeviceToken({ ...sample, userId: 6 }),
      repo.upsertDeviceToken({ ...sample, userId: 6 }),
    ]);
    await repo.disableFcmRegistration(old);
    expect(await repo.findActiveFcmRegistration(old)).toBeNull();
    const [current] = await repo.listFcmRecipients(6);
    expect(current.id).toBe(old.id);
    expect(current.registrationVersion).toBe(old.registrationVersion + 2);
    await repo.disableFcmRegistration(current);
    expect(await repo.listFcmRecipients(6)).toEqual([]);
    await repo.upsertDeviceToken({ ...sample, userId: 6 });
    expect(await repo.listFcmRecipients(6)).toHaveLength(1);
  });

  it('can be rerun after an interruption at any step, in both directions', async () => {
    const query = runner.query.bind(runner);
    const interruptAt = async (step: number, run: () => Promise<void>) => {
      let altered = 0;
      const spy = jest
        .spyOn(runner, 'query')
        .mockImplementation(async (sql: string, params?: unknown[]) => {
          if (/^ALTER TABLE/.test(sql) && altered++ === step)
            throw new Error('Simulated interruption');
          return query(sql, params);
        });
      try {
        await run();
        return false;
      } catch (error) {
        expect((error as Error).message).toBe('Simulated interruption');
        return true;
      } finally {
        spy.mockRestore();
      }
    };
    const shape = async () =>
      JSON.stringify([
        await query('SHOW CREATE TABLE tb_notification'),
        await query('SHOW CREATE TABLE tb_user_device_token'),
      ]).replace(/ AUTO_INCREMENT=\d+/g, '');
    await migration.up(runner);
    const upgraded = await shape();
    await migration.down(runner);
    const legacy = await shape();

    let steps = 0;
    while (await interruptAt(steps, () => migration.up(runner))) {
      await migration.up(runner);
      expect(await shape()).toBe(upgraded);
      await migration.down(runner);
      expect(await shape()).toBe(legacy);
      steps++;
    }
    expect(steps).toBe(8);
    steps = 0;
    while (await interruptAt(steps, () => migration.down(runner))) {
      await migration.down(runner);
      expect(await shape()).toBe(legacy);
      await migration.up(runner);
      steps++;
    }
    expect(steps).toBe(8);
    await migration.up(runner);
  }, 60_000);

  it('makes the expiry worker wait for a competing transaction and read its result', async () => {
    await runner.query(
      "INSERT INTO tb_booking (id,userId,locationId,bookingCode,bookingType,startDate,endDate,roomNumber,status,totalAmount,currency) VALUES (3,5,1,'TEST-ROW','NIGHTLY','2026-12-17','2026-12-18',1,1,100,'vnd')",
    );
    if (!dataSource) throw new Error('Missing fixture data source');
    const owner = dataSource.createQueryRunner();
    const worker = dataSource.createQueryRunner();
    const bookingRepo = (transaction: QueryRunner) =>
      new BookingRepository(
        transaction.manager.getRepository(TBBooking),
        {} as never,
        {} as never,
      );
    await owner.startTransaction();
    await worker.startTransaction();
    try {
      expect(await bookingRepo(owner).lockBooking(3)).toMatchObject({
        id: 3,
      });
      await owner.query('UPDATE tb_booking SET status = 5 WHERE id = 3');
      const waiting = bookingRepo(worker).lockBooking(3);
      const first = await Promise.race([
        waiting,
        new Promise((resolve) => setTimeout(resolve, 300, 'still waiting')),
      ]);
      expect(first).toBe('still waiting');
      await owner.commitTransaction();
      expect(await waiting).toMatchObject({ id: 3, status: 5 });
      await worker.commitTransaction();
    } finally {
      if (owner.isTransactionActive) await owner.rollbackTransaction();
      if (worker.isTransactionActive) await worker.rollbackTransaction();
      await owner.release();
      await worker.release();
    }
  });
  it('rolls back history with the transaction and suppresses a committed replay', async () => {
    await migration.up(runner);
    await new NotificationAudience1798848000000().up(runner);
    if (!dataSource) throw new Error('Missing fixture data source');
    const repo = new NotificationRepository(
      dataSource.getRepository(TBNotification),
      dataSource.getRepository(TBUserDeviceToken),
    );
    const rows = [
      {
        userId: 44,
        title: 'Confirmation',
        message: 'Fixture',
        type: NotificationType.PAYMENT_SUCCEEDED,
        eventKey: 'payment:44:succeeded',
        audience: 'client' as const,
      },
    ];
    await expect(
      dataSource.transaction(async (manager) => {
        await repo.createMany(manager, rows);
        throw new Error('fixture rollback');
      }),
    ).rejects.toThrow('fixture rollback');
    expect(await repo.findByUserId(44, 'client')).toEqual([]);
    expect(
      await dataSource.transaction((manager) => repo.createMany(manager, rows)),
    ).toHaveLength(1);
    expect(
      await dataSource.transaction((manager) => repo.createMany(manager, rows)),
    ).toEqual([]);
    const [item] = await repo.findByUserId(44, 'client');
    await Promise.all([repo.markRead(item.id, 44), repo.markRead(item.id, 44)]);
    expect(await repo.findByUserId(44, 'client')).toEqual([
      expect.objectContaining({ isRead: true }),
    ]);
  });
  it('runs two expiry workers against a verified PayOS callback with one outcome', async () => {
    await migration.up(runner);
    if (!dataSource) throw new Error('Missing fixture data source');
    const db = dataSource;
    await runner.query(
      'CREATE TABLE tb_location (id int PRIMARY KEY, ownerId int NULL, deletedAt timestamp NULL) ENGINE=InnoDB',
    );
    await runner.query(
      'CREATE TABLE tb_payment (id int PRIMARY KEY, bookingId int NOT NULL, userId int NOT NULL, method varchar(20), amount int, currency varchar(3), status int, payosOrderCode int, qrCode text, paidAt datetime NULL, checkoutDetails json NULL, checkoutClaimId varchar(36) NULL, linkClosedAt datetime NULL, createdAt timestamp DEFAULT CURRENT_TIMESTAMP, updatedAt timestamp DEFAULT CURRENT_TIMESTAMP, deletedAt timestamp NULL) ENGINE=InnoDB',
    );
    await runner.query(
      'CREATE TABLE tb_payos_webhook_event (id int AUTO_INCREMENT PRIMARY KEY, payosEventKey varchar(255) NOT NULL UNIQUE, type varchar(255), paymentId int NULL, amount int NULL, processedAt timestamp DEFAULT CURRENT_TIMESTAMP, createdAt timestamp DEFAULT CURRENT_TIMESTAMP, updatedAt timestamp DEFAULT CURRENT_TIMESTAMP, deletedAt timestamp NULL) ENGINE=InnoDB',
    );
    await runner.query(
      "INSERT INTO tb_booking (id,userId,locationId,bookingCode,bookingType,startDate,endDate,roomNumber,status,totalAmount,currency,createdAt) VALUES (91,42,1,'UC02-RACE','NIGHTLY','2099-12-17','2099-12-18',1,1,100,'vnd','2026-11-01 00:00:00')",
    );
    await runner.query(
      "INSERT INTO tb_payment (id,bookingId,userId,method,amount,currency,status,payosOrderCode) VALUES (91,91,42,'payos',15,'vnd',0,9091),(92,91,42,'payos',15,'vnd',0,9092)",
    );
    const booking = db.getRepository(TBBooking);
    const payment = db.getRepository(TBPayment);
    const receipt = db.getRepository(TBPayosWebhookEvent);
    const history = new NotificationRepository(
      db.getRepository(TBNotification),
      db.getRepository(TBUserDeviceToken),
    );
    const bookingLocks = new BookingRepository(
      booking,
      {} as never,
      {} as never,
    );
    const events = new EventEmitter2();
    const writer = new NotificationWriter(history, db, events);
    jest
      .spyOn(writer, 'bookingNotifications')
      .mockImplementation(async (type, row) => [
        {
          userId: row.userId,
          type,
          eventKey: 'booking:' + row.id + ':' + type,
          title: 'Fixture',
          message: 'Fixture',
          audience: 'client',
        },
      ]);
    jest.spyOn(writer, 'activeAdminIds').mockResolvedValue([]);
    const release = jest.fn();
    const refund = jest.fn();
    const service = new BookingProcessService(
      db,
      {
        lockBooking: (id: number) => bookingLocks.lockBooking(id),
        findExpiredBookings: () =>
          booking.findBy({ id: 91, status: BookingStatus.PENDING_PAYMENT }),
        updateBookingStatus: (id: number, status: BookingStatus) =>
          booking.update(id, { status }),
        restoreBookingAvailabilities: release,
      } as never,
      {
        findPayments: (where: {
          id?: number;
          bookingId?: number;
          status?: PaymentStatus;
        }) => payment.findBy(where),
        findPaymentByOrderCode: (payosOrderCode: number) =>
          payment.findOneBy({ payosOrderCode }),
        tryInsertWebhookEvent: async (payosEventKey: string, type: string) => {
          const result = await receipt
            .createQueryBuilder()
            .insert()
            .values({ payosEventKey, type })
            .orIgnore()
            .updateEntity(false)
            .execute();
          return (result.raw as { affectedRows: number }).affectedRows === 1;
        },
        updatePaymentStatus: (
          where: { id?: number; bookingId?: number; status?: PaymentStatus },
          status: PaymentStatus,
        ) => payment.update(where, { status }),
        emitPaymentEvent: jest.fn(),
        markLinkClosed: jest.fn(),
        createAndSaveRefundRequest: refund,
      } as never,
      {
        cancelPaymentLink: () => Promise.resolve({ status: 'CANCELLED' }),
        verifyWebhook: () =>
          Promise.resolve({
            orderCode: 9091,
            transactionDateTime: '2026-12-17T12:05:00Z',
            code: '00',
            amount: 15,
          }),
      } as never,
      {} as never,
      writer,
      events,
      new HoldSlotCacheService(),
      new ConfigService(),
      { stage: jest.fn() } as never,
    );
    const callback = { desc: 'Fixture' } as Parameters<
      BookingProcessService['handleWebhook']
    >[0];
    await Promise.all([
      service.handleExpiredBookings(),
      service.handleExpiredBookings(),
      service.handleWebhook(callback),
    ]);
    const final = await booking.findOneByOrFail({ id: 91 });
    const items = await history.findByUserId(42, 'client');
    const captured = await receipt.find();
    expect(captured).toHaveLength(1);
    const closed = final.status === BookingStatus.CANCELLED;
    // The guest hears about the expiry and then about the refund.
    expect(items).toHaveLength(closed ? 2 : 1);
    expect(refund).toHaveBeenCalledTimes(closed ? 1 : 0);
    if (closed) {
      const attempts = await payment.findBy({ bookingId: 91 });
      expect(attempts.map((attempt) => attempt.status)).toEqual([
        PaymentStatus.REFUND_PENDING,
        PaymentStatus.EXPIRED,
      ]);
      expect(release).toHaveBeenCalledTimes(1);
      expect(items.map(({ type }) => type).sort()).toEqual(
        [
          NotificationType.HOLD_EXPIRED,
          NotificationType.REFUND_BANK_INFO_REQUIRED,
        ].sort(),
      );
      expect(captured[0].type).toBe(
        'verified_late_payment_requires_reconciliation',
      );
    } else {
      expect(final.status).toBe(BookingStatus.CONFIRMED);
      expect(release).not.toHaveBeenCalled();
      expect(items[0].type).toBe(NotificationType.PAYMENT_SUCCEEDED);
    }
    await expect(service.handleWebhook(callback)).resolves.toEqual({
      message: 'Webhook already processed',
    });
    expect(await history.findByUserId(42, 'client')).toHaveLength(items.length);
  }, 15000);
});
