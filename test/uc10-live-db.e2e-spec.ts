jest.mock('nanoid', () => ({
  customAlphabet: () => () => 'UC10LIVE01',
}));

import { randomUUID } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import * as dotenv from 'dotenv';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createConnection, type Connection } from 'mysql2/promise';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { JwtService } from '@nestjs/jwt';
import { MailService } from '@/services/mail.service';
import { initializeTransactionalContext } from 'typeorm-transactional';
import {
  BookingStatus,
  PaymentStatus,
  RefundStatus,
} from '@/assets/enum/payment.enum';

const describeLive = process.env.LIVE_E2E === '1' ? describe : describe.skip;

describeLive('UC-10 live MySQL admin moderation & refunds', () => {
  const tag = randomUUID().replaceAll('-', '');
  const schema = `uc10_be_e2e_${tag}`;
  const password = `E2e-${randomUUID()}`;
  let conn: Connection;
  let app: INestApplication;
  let adminToken = '';
  let adminId = 0;
  let locationId = 0;
  let reviewId = 0;
  let reportId = 0;
  let refundId = 0;
  let paymentId = 0;
  let customerId = 0;
  const sendMail = jest.fn();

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
      const email = `e2e-uc10-${label}-${tag}@example.test`;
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

    const admin = await seedUser('admin', 0);
    adminId = admin.id;
    const owner = await seedUser('owner', 1);
    const customer = await seedUser('customer', 2);
    customerId = customer.id;

    const [lt] = (await conn.execute(
      "INSERT INTO tb_location_type (name, typeUnit, code) VALUES ('Villa', 'phòng', 'VILLA')",
    )) as [{ insertId: number }, unknown];
    const [addr] = (await conn.execute(
      `INSERT INTO tb_location_address (fullAddress, normalFullAddress, province, district, country, lat, lng)
       VALUES ('10 Test St', '10 test st', 'Hà Nội', 'Tây Hồ', 'Việt Nam', 21.05, 105.82)`,
    )) as [{ insertId: number }, unknown];
    const [loc] = (await conn.execute(
      `INSERT INTO tb_location (name, description, price, priceUnit, hourlyPrice, nightlyPrice, minHours, bufferMinutes, area, maxGuestCount, quantity, isActive, isLocked, ownerId, locationTypeId, locationAddressId)
       VALUES ('UC10 Villa', 'Test', 1000000, 'đêm', 200000, 1000000, 2, 30, 60, 4, 2, 1, 0, ?, ?, ?)`,
      [owner.id, lt.insertId, addr.insertId],
    )) as [{ insertId: number }, unknown];
    locationId = loc.insertId;

    const [bk] = (await conn.execute(
      `INSERT INTO tb_booking (userId, locationId, bookingCode, bookingType, startDate, endDate, roomNumber, status, totalAmount, quotedDepositAmount, currency)
       VALUES (?, ?, ?, 'NIGHTLY', '2030-05-10', '2030-05-12', 1, ?, 2000000, 300000, 'vnd')`,
      [
        customer.id,
        locationId,
        `BK-UC10-${tag.slice(0, 6)}`,
        BookingStatus.CANCELLED,
      ],
    )) as [{ insertId: number }, unknown];

    const [pay] = (await conn.execute(
      `INSERT INTO tb_payment (userId, bookingId, payosOrderCode, amount, status)
       VALUES (?, ?, ?, 300000, ?)`,
      [
        customer.id,
        bk.insertId,
        Math.floor(Math.random() * 1e9),
        PaymentStatus.PAID,
      ],
    )) as [{ insertId: number }, unknown];
    paymentId = pay.insertId;

    const [rf] = (await conn.execute(
      `INSERT INTO tb_refund_request (userId, bookingId, paymentId, totalAmount, refundAmount, cancellationFee, refundPercentage, bankName, accountNumber, accountHolder, status)
       VALUES (?, ?, ?, 300000, 300000, 0, 100, 'VCB', '0123456789', 'NGUYEN VAN A', ?)`,
      [customer.id, bk.insertId, paymentId, RefundStatus.PENDING],
    )) as [{ insertId: number }, unknown];
    refundId = rf.insertId;

    const [rv] = (await conn.execute(
      `INSERT INTO tb_location_review (userId, locationId, bookingId, rating, comment, isHidden)
       VALUES (?, ?, ?, 1, 'Spam content', 0)`,
      [customer.id, locationId, bk.insertId],
    )) as [{ insertId: number }, unknown];
    reviewId = rv.insertId;

    const [rr] = (await conn.execute(
      `INSERT INTO tb_review_report (reviewId, reporterId, reason, status)
       VALUES (?, ?, 'Spam', 'PENDING')`,
      [reviewId, owner.id],
    )) as [{ insertId: number }, unknown];
    reportId = rr.insertId;

    initializeTransactionalContext();
    const { AppModule } =
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('@/app.module') as typeof import('@/app.module');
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
    await app.init();

    const res = await request(app.getHttpServer())
      .post('/auth/sign-in')
      .send({ email: admin.email, password, audience: 'cms' })
      .expect(200);
    adminToken = (res.body as { accessToken: string }).accessToken;
  }, 60_000);

  afterAll(async () => {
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

  it('locks location, manages location types, resolves review report, and completes refund', async () => {
    // UC-10.1 lock requires reason
    await request(app.getHttpServer())
      .patch(`/admin/locations/${locationId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isLocked: true })
      .expect(400);

    const lockRes = await request(app.getHttpServer())
      .patch(`/admin/locations/${locationId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isLocked: true, lockReason: 'Policy violation' })
      .expect(200);
    expect(
      (lockRes.body as { isLocked: boolean; isActive: boolean }).isLocked,
    ).toBe(true);
    expect((lockRes.body as { isActive: boolean }).isActive).toBe(false);

    // UC-10.2 location type CRUD
    const typeRes = await request(app.getHttpServer())
      .post('/admin/location-types')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Cabin', code: 'CABIN', typeUnit: 'căn' })
      .expect(201);
    const typeId = (typeRes.body as { id: number }).id;
    await request(app.getHttpServer())
      .delete(`/admin/location-types/${typeId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    // UC-10.3 review reports queue + hide review
    const reportsRes = await request(app.getHttpServer())
      .get('/admin/review-reports?status=PENDING')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect((reportsRes.body as { data: unknown[] }).data).toHaveLength(1);

    await request(app.getHttpServer())
      .patch(`/admin/review-reports/${reportId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'RESOLVED', hideReview: true, resolvedNote: 'Hidden' })
      .expect(200);

    // UC-10.4 refunds queue + complete + sync payment REFUNDED + 409 duplicate
    const refundsRes = await request(app.getHttpServer())
      .get('/admin/refunds?status=PENDING')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect((refundsRes.body as { data: unknown[] }).data).toHaveLength(1);

    const send = (action: string, body: object) =>
      request(app.getHttpServer())
        .post(`/admin/refunds/${refundId}/${action}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send(body);
    // Paying by hand starts with a hold, so nobody can approve it meanwhile.
    await request(app.getHttpServer())
      .patch(`/admin/refunds/${refundId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'COMPLETED', transferReference: 'FT-10' })
      .expect(409);
    await send('manual-claim', {}).expect(200);
    await send('manual-release', {}).expect(400);
    await send('manual-release', { notTransferred: true }).expect(200);
    await send('manual-claim', {}).expect(200);

    // Concurrent clicks: exactly one decision wins.
    const decisions = await Promise.all(
      Array.from({ length: 8 }, () =>
        request(app.getHttpServer())
          .patch(`/admin/refunds/${refundId}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            status: 'COMPLETED',
            adminNote: 'Transferred',
            transferReference: 'FT-10',
          }),
      ),
    );
    expect(decisions.map(({ status }) => status).sort()).toEqual([
      200, 409, 409, 409, 409, 409, 409, 409,
    ]);
    const processed = await request(app.getHttpServer())
      .get('/admin/refunds?status=COMPLETED')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(processed.body).toMatchObject({
      data: [
        {
          adminNote: 'Transferred',
          transferReference: 'FT-10',
          processedBy: adminId,
          processedAt: expect.any(String) as string,
        },
      ],
    });

    await request(app.getHttpServer())
      .patch(`/admin/refunds/${refundId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'REJECTED' })
      .expect(409);

    const [payRows] = (await conn.execute(
      'SELECT status FROM tb_payment WHERE id = ?',
      [paymentId],
    )) as [Array<{ status: number }>, unknown];
    expect(payRows[0]?.status).toBe(PaymentStatus.REFUNDED);
  });

  it('rejects a refund: payment is PAID again and the guest gets reason and contact', async () => {
    process.env.SUPPORT_ZALO = '0900000000';
    const [bk] = (await conn.execute(
      `INSERT INTO tb_booking (userId, locationId, bookingCode, bookingType, startDate, endDate, roomNumber, status, totalAmount, quotedDepositAmount, currency)
       VALUES (?, ?, 'BK10-REJECT', 'NIGHTLY', '2030-06-10', '2030-06-12', 1, ?, 2000000, 300000, 'vnd')`,
      [customerId, locationId, BookingStatus.CANCELLED],
    )) as [{ insertId: number }, unknown];
    const [pay] = (await conn.execute(
      `INSERT INTO tb_payment (userId, bookingId, payosOrderCode, amount, status, paidAt)
       VALUES (?, ?, 1000000001, 300000, ?, '2026-01-02 03:04:05')`,
      [customerId, bk.insertId, PaymentStatus.REFUND_PENDING],
    )) as [{ insertId: number }, unknown];
    const [rf] = (await conn.execute(
      `INSERT INTO tb_refund_request (userId, bookingId, paymentId, totalAmount, refundAmount, cancellationFee, refundPercentage, bankName, accountNumber, accountHolder, status)
       VALUES (?, ?, ?, 300000, 300000, 0, 100, 'VCB', '0123456789', 'NGUYEN VAN A', ?)`,
      [customerId, bk.insertId, pay.insertId, RefundStatus.PENDING],
    )) as [{ insertId: number }, unknown];
    const decide = (body: object) =>
      request(app.getHttpServer())
        .patch(`/admin/refunds/${rf.insertId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send(body);

    await decide({ status: 'REJECTED' }).expect(400);
    await decide({ status: 'REJECTED', adminNote: '   ' }).expect(400);
    sendMail.mockReset().mockRejectedValue(new Error('smtp down'));
    await decide({ status: 'REJECTED', adminNote: 'Sai <b>tên</b>' }).expect(
      200,
    );
    await new Promise((resolve) => setTimeout(resolve, 150));

    const [payments] = await conn.query(
      'SELECT status, paidAt = "2026-01-02 03:04:05" AS samePaidAt FROM tb_payment WHERE id = ?',
      [pay.insertId],
    );
    expect(payments).toEqual([{ status: PaymentStatus.PAID, samePaidAt: 1 }]);
    expect(sendMail).toHaveBeenCalledTimes(1);
    const [, , html] = sendMail.mock.calls[0] as [string, string, string];
    expect(html).toContain('Sai &lt;b&gt;tên&lt;/b&gt;');
    expect(html).toContain('0900000000');
    const [notices] = await conn.query(
      "SELECT id FROM tb_notification WHERE userId = ? AND type = 'REFUND_DECIDED' AND eventKey LIKE ?",
      [customerId, `refund:${rf.insertId}:%`],
    );
    expect(notices).toHaveLength(1);

    const token = app.get(JwtService, { strict: false }).sign({
      sub: customerId,
      aud: 'client',
      jti: randomUUID(),
      tokenType: 'access',
    });
    const history = await request(app.getHttpServer())
      .get('/booking/me?limit=20')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const { data } = history.body as {
      data: { bookingCode: string; refundRejectReason: string | null }[];
    };
    expect(data.find((b) => b.bookingCode === 'BK10-REJECT')).toMatchObject({
      refundStatus: 'REJECTED',
      refundRejectReason: 'Sai <b>tên</b>',
      supportZalo: '0900000000',
    });
    // Internal notes on completed refunds stay internal.
    expect(data.find((b) => b.bookingCode !== 'BK10-REJECT')).toMatchObject({
      refundRejectReason: null,
      supportZalo: null,
    });
    delete process.env.SUPPORT_ZALO;
  });
});
