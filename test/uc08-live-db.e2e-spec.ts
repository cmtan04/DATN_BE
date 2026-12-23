jest.mock('nanoid', () => ({
  customAlphabet: () => () => 'UC08LIVE01',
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
import { BookingStatus, PaymentStatus } from '@/assets/enum/payment.enum';

const describeLive = process.env.LIVE_E2E === '1' ? describe : describe.skip;

describeLive('UC-08 live MySQL reports, dashboards & CSV export', () => {
  const tag = randomUUID().replaceAll('-', '');
  const schema = `uc08_be_e2e_${tag}`;
  const password = `E2e-${randomUUID()}`;
  let conn: Connection;
  let app: INestApplication;
  let ownerToken = '';
  let adminToken = '';
  let villaId = 0;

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
      const email = `e2e-uc08-${label}-${tag}@example.test`;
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
    const owner = await seedUser('owner', 1);
    const customer = await seedUser('customer', 2);

    const [lt] = (await conn.execute(
      "INSERT INTO tb_location_type (name, typeUnit, code) VALUES ('Villa', 'phòng', 'VILLA')",
    )) as [{ insertId: number }, unknown];
    const [addr] = (await conn.execute(
      `INSERT INTO tb_location_address (fullAddress, normalFullAddress, province, district, country, lat, lng)
       VALUES ('10 Test St', '10 test st', 'Hà Nội', 'Tây Hồ', 'Việt Nam', 21.05, 105.82)`,
    )) as [{ insertId: number }, unknown];
    const [loc] = (await conn.execute(
      `INSERT INTO tb_location (name, description, price, priceUnit, hourlyPrice, nightlyPrice, minHours, bufferMinutes, area, maxGuestCount, quantity, isActive, isLocked, ownerId, locationTypeId, locationAddressId)
       VALUES ('UC08 Villa', 'Test', 1000000, 'đêm', 200000, 1000000, 2, 30, 60, 4, 2, 1, 0, ?, ?, ?)`,
      [owner.id, lt.insertId, addr.insertId],
    )) as [{ insertId: number }, unknown];

    const [cancelledOnly] = (await conn.execute(
      `INSERT INTO tb_location (name, price, priceUnit, area, maxGuestCount, quantity, ownerId, locationTypeId, locationAddressId)
       VALUES ('UC08 Cancelled only', 1, 'đêm', 1, 1, 1, ?, 1, 1)`,
      [owner.id],
    )) as [{ insertId: number }, unknown];
    const otherOwner = await seedUser('other', 1);
    const [foreign] = (await conn.execute(
      `INSERT INTO tb_location (name, price, priceUnit, area, maxGuestCount, quantity, ownerId, locationTypeId, locationAddressId)
       VALUES ('UC08 Foreign', 1, 'đêm', 1, 1, 1, ?, 1, 1)`,
      [otherOwner.id],
    )) as [{ insertId: number }, unknown];
    villaId = loc.insertId;

    let sequence = 0;
    const book = async (input: {
      at: number;
      from: string;
      to: string;
      status: BookingStatus;
      total: number;
      out?: string | null;
      rooms?: number;
      start?: string;
      deposit?: number | null;
      paid?: [amount: number, status: PaymentStatus, paidAt: string | null];
    }) => {
      const [row] = (await conn.execute(
        `INSERT INTO tb_booking (userId, locationId, bookingCode, bookingType, startDate, endDate, startTime, roomNumber, status, totalAmount, quotedDepositAmount, currency, createdAt, checkedOutAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'vnd', '2026-06-01 05:00:00', ?)`,
        [
          customer.id,
          input.at,
          `BK08-${++sequence}`,
          input.start ? 'HOURLY' : 'NIGHTLY',
          input.from,
          input.to,
          input.start ?? null,
          input.rooms ?? 1,
          input.status,
          input.total,
          input.deposit ?? null,
          input.out ?? null,
        ],
      )) as [{ insertId: number }, unknown];
      const id = row.insertId;
      if (input.paid) {
        await conn.execute(
          `INSERT INTO tb_payment (userId, bookingId, payosOrderCode, amount, status, paidAt, createdAt)
           VALUES (?, ?, ?, ?, ?, ?, '2026-06-08 05:00:00')`,
          [customer.id, id, sequence, ...input.paid],
        );
      }
      return id;
    };
    const { COMPLETED, CANCELLED, PENDING_PAYMENT } = BookingStatus;
    const { PAID, UNPAID, EXPIRED, REFUNDED } = PaymentStatus;
    const refund = (id: number, amount: number, status: string) =>
      conn.execute(
        `INSERT INTO tb_refund_request (userId, bookingId, paymentId, totalAmount, refundAmount, cancellationFee, refundPercentage, bankName, accountNumber, accountHolder, status, processedAt)
         VALUES (1, ?, 1, 150000, ?, 0, 50, 'VCB', '1', 'A', ?, '2026-06-07 05:00:00')`,
        [id, amount, status],
      );
    // 1.000.000 - 150.000, three nights.
    await book({
      at: villaId,
      from: '2026-06-03',
      to: '2026-06-06',
      status: COMPLETED,
      total: 1000000,
      out: '2026-06-06 05:00:00',
      paid: [150000, PAID, '2026-06-01 16:30:00'],
    });
    // Checked out 00:30 on 11 June in Vietnam; paid at 00:00 on 1 June.
    await book({
      at: villaId,
      from: '2026-06-10',
      to: '2026-06-11',
      start: '2026-06-10 10:00:00',
      status: COMPLETED,
      total: 400000,
      out: '2026-06-10 17:30:00',
      paid: [60000, PAID, '2026-05-31 17:00:00'],
    });
    // Half refunded, a quarter to the owner, a quarter stays.
    const split = await book({
      at: cancelledOnly.insertId,
      from: '2026-06-20',
      to: '2026-06-21',
      status: CANCELLED,
      total: 1000000,
      paid: [150000, REFUNDED, '2026-06-04 05:00:00'],
    });
    await refund(split, 75000, 'COMPLETED');
    await conn.execute(
      `INSERT INTO tb_owner_payout (bookingId, ownerId, amount, history, createdAt)
       VALUES (?, ?, 37500, '[]', '2026-06-05 05:00:00')`,
      [split, owner.id],
    );
    // Never paid: neither attempt is revenue.
    const unpaid = await book({
      at: villaId,
      from: '2026-06-07',
      to: '2026-06-08',
      status: PENDING_PAYMENT,
      total: 9999999,
      paid: [999999, UNPAID, null],
    });
    await conn.execute(
      `INSERT INTO tb_payment (userId, bookingId, payosOrderCode, amount, status, createdAt)
       VALUES (1, ?, 900, 999999, ?, '2026-06-08 05:00:00')`,
      [unpaid, EXPIRED],
    );
    // Old row without paidAt and checkedOutAt, two rooms for one night.
    await book({
      at: villaId,
      from: '2026-06-08',
      to: '2026-06-09',
      status: COMPLETED,
      total: 200000,
      rooms: 2,
      paid: [30000, PAID, null],
    });
    await book({
      at: foreign.insertId,
      from: '2026-06-04',
      to: '2026-06-05',
      status: COMPLETED,
      total: 500000,
      out: '2026-06-05 05:00:00',
      paid: [75000, PAID, '2026-06-05 05:00:00'],
    });
    // Rejected refund: the money stays on the platform.
    const rejected = await book({
      at: villaId,
      from: '2026-06-25',
      to: '2026-06-26',
      status: CANCELLED,
      total: 700000,
      paid: [100000, PAID, '2026-06-02 05:00:00'],
    });
    await refund(rejected, 100000, 'REJECTED');

    initializeTransactionalContext();
    const { AppModule } =
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('@/app.module') as typeof import('@/app.module');
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ transform: true, whitelist: true }),
    );
    await app.init();

    const signIn = async (email: string) => {
      const res = await request(app.getHttpServer())
        .post('/auth/sign-in')
        .send({ email, password, audience: 'cms' })
        .expect(200);
      return (res.body as { accessToken: string }).accessToken;
    };
    adminToken = await signIn(admin.email);
    ownerToken = await signIn(owner.email);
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

  const get = async <T = Record<string, unknown>>(
    token: string,
    url: string,
    status = 200,
  ): Promise<T> => {
    const res = await request(app.getHttpServer())
      .get(url)
      .set('Authorization', `Bearer ${token}`)
      .expect(status);
    return res.body as T;
  };
  const PERIOD = 'fromDate=2026-06-01&toDate=2026-06-10';

  it('matches hand-computed owner figures', async () => {
    const expected = {
      completedRevenue: 1020000, // 850.000 + 170.000
      cancellationRevenue: 37500,
      totalRevenue: 1057500,
    };
    const dashboard = await get<{
      series: { date: string; revenue: number }[];
    }>(ownerToken, `/owner/dashboard?${PERIOD}`);
    expect(dashboard).toMatchObject({
      ...expected,
      period: { fromDate: '2026-06-01', toDate: '2026-06-10', groupBy: 'day' },
      totalRooms: 3,
      occupancyRate: 20, // (3 + 1 + 2) / (3 * 10)
      totalBookings: 6,
      completedBookings: 3,
      cancelledBookings: 2,
      statusCounts: {
        created: 0,
        pending_payment: 1,
        confirmed: 0,
        cancelled: 2,
        completed: 3,
        checked_in: 0,
      },
    });
    expect(dashboard.series).toHaveLength(10);
    expect(dashboard.series.reduce((sum, p) => sum + p.revenue, 0)).toBe(
      expected.totalRevenue,
    );
    expect(dashboard.series[5]).toMatchObject({
      date: '2026-06-06',
      revenue: 850000,
    });

    expect(
      await get(ownerToken, `/owner/reports/revenue?${PERIOD}`),
    ).toMatchObject({
      ...expected,
      totalBookings: 2,
      items: [
        { locationName: 'UC08 Villa', bookingCount: 2, totalRevenue: 1020000 },
        {
          locationName: 'UC08 Cancelled only',
          bookingCount: 0,
          totalRevenue: 37500,
        },
      ],
    });
    expect(
      await get(ownerToken, `/owner/dashboard?${PERIOD}&locationId=${villaId}`),
    ).toMatchObject({ totalRevenue: 1020000, occupancyRate: 30 });

    // The late check-out belongs to the next Vietnam day.
    expect(
      await get(
        ownerToken,
        '/owner/dashboard?fromDate=2026-06-11&toDate=2026-06-11',
      ),
    ).toMatchObject({ completedRevenue: 340000 });
    expect(
      await get(
        ownerToken,
        '/owner/dashboard?fromDate=2025-01-01&toDate=2025-01-03',
      ),
    ).toMatchObject({ totalRevenue: 0, occupancyRate: 0, totalBookings: 0 });
  });

  it('counts deposits minus refunds minus owner shares for the platform', async () => {
    // 565.000 received - 75.000 refunded - 37.500 to the owner.
    expect(await get(adminToken, `/admin/dashboard?${PERIOD}`)).toMatchObject({
      totalRevenue: 452500,
      totalBookings: 7,
      pendingQueues: { ownerPayouts: 1 },
    });
    const report = await get<{ items: { locationName: string }[] }>(
      adminToken,
      `/admin/reports/overview?${PERIOD}`,
    );
    expect(report).toMatchObject({ totalRevenue: 452500, totalBookings: 6 });
    expect(
      report.items.find((i) => i.locationName === 'UC08 Cancelled only'),
    ).toMatchObject({ bookingCount: 1, totalRevenue: 37500 });
  });

  it('fills the charts, recent bookings and customers', async () => {
    interface Activity {
      statusCounts: Record<string, number>;
      series: {
        date: string;
        revenue: number;
        bookings: number;
        occupancyRate: number;
      }[];
      recentBookings: { bookingCode: string; locationName: string }[];
      recentCustomers: Record<string, unknown>[];
    }
    const owner = await get<Activity>(ownerToken, `/owner/dashboard?${PERIOD}`);
    expect(owner.series[0]).toMatchObject({ date: '2026-06-01', bookings: 6 });
    expect(owner.recentBookings).toHaveLength(5);
    expect(owner.recentBookings[0]).toMatchObject({
      bookingCode: 'BK08-7',
      locationName: 'UC08 Villa',
      guestName: 'E2E customer',
      status: BookingStatus.CANCELLED,
    });
    expect(owner.recentBookings.map((b) => b.locationName)).not.toContain(
      'UC08 Foreign',
    );
    const ownerReport = await get<Activity>(
      ownerToken,
      `/owner/reports/revenue?${PERIOD}`,
    );
    expect(ownerReport.statusCounts).toEqual(owner.statusCounts);
    expect(ownerReport.recentCustomers).toEqual([
      expect.objectContaining({
        fullName: 'E2E customer',
        bookingCount: 6,
        totalAmount: 1600000, // without the unpaid and the cancelled
      }),
    ]);

    const admin = await get<Activity>(adminToken, `/admin/dashboard?${PERIOD}`);
    expect(admin.statusCounts).toMatchObject({
      completed: 4,
      cancelled: 2,
      pending_payment: 1,
    });
    expect(admin.series[0].bookings).toBe(7);
    expect(admin.series.reduce((sum, p) => sum + p.revenue, 0)).toBe(452500);
    expect(admin.recentBookings).toHaveLength(5);
    const adminReport = await get<Activity>(
      adminToken,
      `/admin/reports/overview?${PERIOD}`,
    );
    expect(adminReport.series[3]).toMatchObject({
      date: '2026-06-04',
      occupancyRate: 50, // the villa and the foreign place, 2 of 4 rooms
    });
    expect(adminReport.recentCustomers[0]).toMatchObject({
      bookingCount: 7,
      totalAmount: 2100000,
    });
    // Nothing was booked then, but the latest bookings still show.
    expect(
      await get(
        ownerToken,
        '/owner/dashboard?fromDate=2025-01-01&toDate=2025-01-03',
      ),
    ).toMatchObject({
      totalBookings: 0,
      recentBookings: expect.arrayContaining([]) as unknown,
    });
  });

  it('lists only the customers of the owner', async () => {
    type Page = {
      data: Record<string, unknown>[];
      meta: Record<string, number>;
    };
    const list = (query: string) =>
      get<Page>(ownerToken, `/owner/customers?${query}`);
    const all = await list('page=1&limit=10&sortBy=amount&sortOrder=ASC');
    expect(all.meta).toEqual({ page: 1, limit: 10, total: 1, totalPages: 1 });
    expect(all.data[0]).toMatchObject({
      fullName: 'E2E customer',
      // No booking with this guest is close to check-in.
      email: null,
      phoneNumber: null,
      status: 0,
      bookingCount: 6,
      totalAmount: 1600000,
    });
    expect((await list('search=e2e CUSTOMER')).data).toHaveLength(1);
    expect((await list('search=%25')).data).toHaveLength(0);
    expect((await list('status=2')).data).toHaveLength(0);
    await get(ownerToken, '/owner/customers?sortBy=password', 400);
    await get(adminToken, '/owner/customers', 403);
  });

  it('sorts admin bookings and shows type and creation time', async () => {
    const page = await get<{ data: Record<string, unknown>[] }>(
      adminToken,
      '/admin/bookings?sortBy=amount&sortOrder=ASC&limit=3',
    );
    expect(page.data.map((b) => b.totalAmount)).toEqual([
      200000, 400000, 500000,
    ]);
    expect(page.data[1]).toMatchObject({
      bookingType: 'HOURLY',
      createdAt: expect.stringMatching(/Z$/) as unknown,
    });
    expect(
      (
        await get<{ data: unknown[] }>(
          adminToken,
          '/admin/bookings?search=e2e customer&limit=1',
        )
      ).data,
    ).toHaveLength(1);
    await get(adminToken, '/admin/bookings?sortBy=password', 400);
  });

  it('sorts the bookings of an owner', async () => {
    type Page = { data: { totalAmount: number; createdAt: string }[] };
    const list = async (query: string) =>
      (await get<Page>(ownerToken, `/owner/bookings?limit=100&${query}`)).data;
    const ascending = <T>(values: T[]) =>
      [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

    const amounts = (await list('sortBy=amount&sortOrder=ASC')).map(
      (b) => b.totalAmount,
    );
    expect(new Set(amounts).size).toBeGreaterThan(1);
    expect(amounts).toEqual(ascending(amounts));
    expect(
      (await list('sortBy=amount&sortOrder=DESC')).map((b) => b.totalAmount),
    ).toEqual(ascending(amounts).reverse());

    // The oldest row becomes the newest booking: ids alone cannot sort this.
    await conn.query(
      `UPDATE tb_booking SET createdAt = createdAt + INTERVAL 1 MINUTE
       WHERE locationId = ? ORDER BY id LIMIT 1`,
      [villaId],
    );
    const dates = (await list('sortBy=date&sortOrder=ASC')).map(
      (b) => b.createdAt,
    );
    expect(new Set(dates).size).toBeGreaterThan(1);
    expect(dates).toEqual(ascending(dates));
    // Newest first unless asked otherwise.
    expect((await list('')).map((b) => b.createdAt)).toEqual(
      ascending(dates).reverse(),
    );
    await get(ownerToken, '/owner/bookings?sortBy=password', 400);
  });

  it('exports the same figures and keeps roles apart', async () => {
    const csv = async (token: string, role: string) => {
      const res = await request(app.getHttpServer())
        .get(`/${role}/reports/export?format=csv&${PERIOD}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.text.charCodeAt(0)).toBe(0xfeff);
      return res.text;
    };
    expect(await csv(ownerToken, 'owner')).toContain(
      '"UC08 Villa","2","1020000"',
    );
    expect(await csv(adminToken, 'admin')).toContain(
      '"UC08 Cancelled only","1","37500"',
    );
    await get(ownerToken, '/admin/dashboard', 403);
  });

  it('defaults to this month and rejects bad periods', async () => {
    const today = new Date(Date.now() + 7 * 3_600_000).toISOString();
    expect(await get(ownerToken, '/owner/dashboard')).toMatchObject({
      period: { fromDate: today.slice(0, 8) + '01', groupBy: 'day' },
    });
    for (const query of [
      'fromDate=2026-06-01',
      'fromDate=2026-06-02&toDate=2026-06-01',
      'fromDate=2025-01-01&toDate=2026-06-01',
      'fromDate=2026-02-30&toDate=2026-03-01',
      'fromDate=2026-06-01T00:00:00Z&toDate=2026-06-02',
    ]) {
      await get(ownerToken, `/owner/reports/revenue?${query}`, 400);
      await get(adminToken, `/admin/reports/overview?${query}`, 400);
    }
  });

  it('reports a year of 5.000 bookings within a second', async () => {
    const values = Array.from({ length: 5000 }, (_, i) => {
      const day = new Date(Date.UTC(2024, 0, 1 + (i % 365)));
      const next = new Date(day.getTime() + 86_400_000);
      const text = (date: Date) => date.toISOString().slice(0, 10);
      return [
        1,
        villaId,
        `BK08-BULK-${i}`,
        text(day),
        text(next),
        1,
        BookingStatus.COMPLETED,
        1000,
        150,
        `${text(next)} 05:00:00`,
      ];
    });
    await conn.query(
      'INSERT INTO tb_booking (userId, locationId, bookingCode, startDate, endDate, roomNumber, status, totalAmount, quotedDepositAmount, checkedOutAt) VALUES ?',
      [values],
    );
    await conn.query(
      `INSERT INTO tb_payment (userId, bookingId, payosOrderCode, amount, status, paidAt)
       SELECT 1, id, 10000 + id, 150, 1, checkedOutAt FROM tb_booking WHERE bookingCode LIKE 'BK08-BULK-%'`,
    );
    // MySQL refreshes statistics some seconds after a bulk insert; until then it
    // picks a plan it would not use on a live system.
    await conn.query('ANALYZE TABLE tb_booking, tb_payment');
    for (const [token, url] of [
      [ownerToken, '/owner/dashboard'],
      [ownerToken, '/owner/reports/revenue'],
      [adminToken, '/admin/reports/overview'],
    ]) {
      const startedAt = Date.now();
      const body = await get<{ totalRevenue: number }>(
        token,
        `${url}?fromDate=2024-01-01&toDate=2024-12-31`,
      );
      expect(Date.now() - startedAt).toBeLessThan(1000);
      expect(body.totalRevenue).toBe(token === ownerToken ? 4250000 : 750000);
    }
  });

  // Last on purpose: new places change the occupancy of the cases above.
  describe('new accounts and place filters', () => {
    type Figures = {
      totalRevenue: number;
      totalBookings: number;
      totalLocations: number;
      newUsers: number;
      newOwners: number;
      statusCounts: Record<string, number>;
      series: { revenue: number; bookings: number; occupancyRate: number }[];
      recentBookings: { locationName: string }[];
      recentCustomers: { bookingCount: number }[];
    };
    const AUGUST = 'fromDate=2026-08-01&toDate=2026-08-10';
    const insert = async (sql: string, values: (string | number | null)[]) => {
      const [row] = (await conn.execute(sql, values)) as [
        { insertId: number },
        unknown,
      ];
      return row.insertId;
    };
    const dashboard = (query: string) =>
      get<Figures>(adminToken, `/admin/dashboard?${query}`);
    const report = (query: string) =>
      get<Figures>(adminToken, `/admin/reports/overview?${query}`);
    /** What the rows of the file add up to, and how many there are. */
    const file = async (query: string) => {
      const res = await request(app.getHttpServer())
        .get(`/admin/reports/export?${query}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      const rows = res.text.split('\r\n').slice(1);
      return {
        rows: rows.length,
        revenue: rows.reduce(
          (sum, row) => sum + Number(row.split(',')[3].replaceAll('"', '')),
          0,
        ),
      };
    };
    let homestay = 0;
    const place: Record<string, number> = {};

    beforeAll(async () => {
      // As the server does, so that the moments below are UTC.
      await conn.query("SET time_zone = '+00:00'");
      homestay = await insert(
        "INSERT INTO tb_location_type (name, typeUnit, code) VALUES ('Homestay', 'phòng', 'HOME')",
        [],
      );
      const address = (province: string) =>
        insert(
          `INSERT INTO tb_location_address (fullAddress, normalFullAddress, province, district, country, lat, lng)
           VALUES ('1', '1', ?, 'Q', 'Việt Nam', 1, 1)`,
          [province],
        );
      const daNang = await address('Đà Nẵng');
      for (const [name, type, addressId, deletedAt] of [
        ['A', homestay, daNang, null],
        ['B', 1, daNang, null],
        ['C', null, await address('ha noi'), null], // no type
        ['D', homestay, await address('Huế'), '2026-08-09 00:00:00'],
      ] as const)
        place[name] = await insert(
          `INSERT INTO tb_location (name, price, priceUnit, area, maxGuestCount, quantity, ownerId, locationTypeId, locationAddressId, deletedAt)
           VALUES (?, 1, 'đêm', 1, 1, 1, 1, ?, ?, ?)`,
          [`Lọc ${name}`, type, addressId, deletedAt],
        );
      // Every deposit has its own digit, so a sum tells which places are in it.
      for (const [locationId, code, deposit, from, to, status] of [
        [villaId, 'V', 5000000, '08-01', '08-02', BookingStatus.COMPLETED],
        [place.A, 'A', 100000, '08-02', '08-04', BookingStatus.COMPLETED],
        [place.B, 'B', 20000, '08-05', '08-06', BookingStatus.COMPLETED],
        [place.C, 'C', 3000, '08-06', '08-07', BookingStatus.CANCELLED],
        [place.D, 'D', 400, '08-07', '08-08', BookingStatus.COMPLETED],
      ] as const) {
        const id = await insert(
          `INSERT INTO tb_booking (userId, locationId, bookingCode, startDate, endDate, roomNumber, status, totalAmount, currency, createdAt)
           VALUES (1, ?, ?, ?, ?, 1, ?, 9000000, 'vnd', '2026-08-01 05:00:00')`,
          [locationId, `LOC-${code}`, `2026-${from}`, `2026-${to}`, status],
        );
        await insert(
          `INSERT INTO tb_payment (userId, bookingId, payosOrderCode, amount, status, paidAt)
           VALUES (1, ?, ?, ?, ?, '2026-08-03 05:00:00')`,
          [id, 90000 + locationId, deposit, PaymentStatus.PAID],
        );
      }
    });

    it('counts the customers and owners who are new in the period', async () => {
      const user = async (createdAt: string, role = 2, verified = 1) => {
        const profile = await insert(
          "INSERT INTO tb_user_profile (fullName, phoneNumber) VALUES ('Mới', '0912345678')",
          [],
        );
        return insert(
          'INSERT INTO tb_user_default (email, password, userRole, status, isEmailVerified, userProfileId, createdAt) VALUES (?, ?, ?, 0, ?, ?, ?)',
          [
            `e2e-uc08-new-${profile}-${tag}@example.test`,
            'x',
            role,
            verified,
            profile,
            createdAt,
          ],
        );
      };
      const apply = (userId: number, status: string, reviewedAt: string) =>
        insert(
          `INSERT INTO tb_owner_application (userId, businessName, businessAddress, status, reviewedAt, createdAt)
           VALUES (?, 'E2E', 'E2E', ?, ?, '2026-02-10 05:00:00')`,
          [userId, status, reviewedAt],
        );
      // 10 to 20 March in Vietnam: both ends count.
      await user('2026-03-09 17:00:00');
      await user('2026-03-20 16:59:59');
      const before = await user('2026-03-09 16:59:59');
      await user('2026-03-20 17:00:00');
      await user('2026-03-15 05:00:00', 2, 0); // email not confirmed
      await user('2026-03-15 05:00:00', 0); // an administrator
      const nowOwner = await user('2026-03-15 05:00:00', 1);
      const refused = await user('2026-03-15 05:00:00');
      await apply(nowOwner, 'APPROVED', '2026-03-16 05:00:00');
      await apply(nowOwner, 'APPROVED', '2026-03-17 05:00:00');
      await apply(refused, 'REJECTED', '2026-03-16 05:00:00');
      await apply(refused, 'APPROVED', '2026-03-20 16:59:59');
      await apply(before, 'APPROVED', '2026-03-20 17:00:00');

      const march = 'fromDate=2026-03-10&toDate=2026-03-20';
      expect(await dashboard(march)).toMatchObject({
        newUsers: 4,
        newOwners: 2,
      });
      expect(
        await dashboard('fromDate=2026-03-21&toDate=2026-03-21'),
      ).toMatchObject({ newUsers: 1, newOwners: 1 });
      // Applied in February, approved in March.
      expect(
        await dashboard('fromDate=2026-02-01&toDate=2026-02-28'),
      ).toMatchObject({ newUsers: 0, newOwners: 0 });
      // Accounts belong to no place.
      for (const filter of [
        `locationTypeId=${homestay}`,
        'province=Atlantis',
        `locationId=${place.A}`,
      ])
        expect(await dashboard(`${march}&${filter}`)).toMatchObject({
          newUsers: 4,
          newOwners: 2,
        });
    });

    it('filters every figure of a place by type, area and both', async () => {
      const all = await dashboard(AUGUST);
      const danang = `province=${encodeURIComponent('đà nẵng')}`;
      const hanoi = `province=${encodeURIComponent('Hà Nội')}`;
      const hue = `province=${encodeURIComponent('Huế')}`;
      const type = `locationTypeId=${homestay}`;
      for (const [filter, revenue, bookings, locations, recent] of [
        ['', 5123400, 5, 6, null],
        [type, 100400, 2, 1, ['Lọc A']],
        ['locationTypeId=1', 5020000, 2, 4, null],
        [danang, 120000, 2, 2, ['Lọc B', 'Lọc A']],
        [hanoi, 5003000, 2, 4, null],
        [`${type}&${danang}`, 100000, 1, 1, ['Lọc A']],
        [`${type}&${hanoi}`, 0, 0, 0, []],
        [`locationId=${place.B}&locationTypeId=1`, 20000, 1, 1, ['Lọc B']],
        [`locationId=${place.A}&locationTypeId=1`, 0, 0, 0, []],
        // The money of a deleted place stays, the place does not.
        [hue, 400, 1, 0, []],
        ['locationTypeId=999999', 0, 0, 0, []],
        ['province=Atlantis', 0, 0, 0, []],
      ] as const) {
        const query = `${AUGUST}&${filter}`;
        const [board, overview, csv] = [
          await dashboard(query),
          await report(query),
          await file(query),
        ];
        const sum = (rows: Figures['series'], key: 'revenue' | 'bookings') =>
          rows.reduce((total, row) => total + row[key], 0);
        expect({
          filter,
          revenue: [
            board.totalRevenue,
            overview.totalRevenue,
            csv.revenue,
            sum(board.series, 'revenue'),
          ],
          bookings: [
            board.totalBookings,
            overview.totalBookings,
            csv.rows,
            sum(board.series, 'bookings'),
            sum(overview.series, 'bookings'),
          ],
          locations: board.totalLocations,
          days: board.series.length,
        }).toEqual({
          filter,
          revenue: Array(4).fill(revenue),
          bookings: Array(5).fill(bookings),
          locations,
          days: 10,
        });
        expect(overview.statusCounts).toEqual(board.statusCounts);
        expect(overview.series).toEqual(board.series);
        if (recent)
          expect([
            ...new Set(board.recentBookings.map((b) => b.locationName)),
          ]).toEqual(recent);
        // Guests are listed without the bookings of deleted places.
        const guests = overview.recentCustomers.map((c) => c.bookingCount);
        const deleted = filter === '' || filter === type || filter === hue;
        const shown = bookings - (deleted ? 1 : 0);
        expect(guests).toEqual(shown ? [shown] : []);
        // The rest does not belong to a place.
        for (const key of ['totalUsers', 'totalOwners', 'pendingQueues'])
          expect(board).toHaveProperty(key, all[key as keyof Figures]);
      }
      expect(
        (await dashboard(`${AUGUST}&${hanoi}`)).statusCounts,
      ).toMatchObject({ completed: 1, cancelled: 1 });
      // Two nights of the only homestay left.
      expect(
        (await report(`${AUGUST}&${type}`)).series.map((p) => p.occupancyRate),
      ).toEqual([0, 100, 100, 0, 0, 0, 0, 0, 0, 0]);
      // One night in A or B, which have a room each.
      expect(
        (await dashboard(`${AUGUST}&${danang}`)).series.map(
          (p) => p.occupancyRate,
        ),
      ).toEqual([0, 50, 50, 0, 50, 0, 0, 0, 0, 0]);
      // The types and the place without one add up to everything.
      const revenue = async (filter: string) =>
        (await dashboard(`${AUGUST}&${filter}`)).totalRevenue;
      expect(
        (await revenue(type)) +
          (await revenue('locationTypeId=1')) +
          (await revenue(`locationId=${place.C}`)),
      ).toBe(all.totalRevenue);
    });

    it('refuses filters it cannot read, and leaves owners alone', async () => {
      for (const path of ['dashboard', 'reports/overview', 'reports/export'])
        for (const query of [
          'locationTypeId=0',
          'locationTypeId=a',
          'province=',
        ])
          await get(adminToken, `/admin/${path}?${query}`, 400);
      for (const path of ['dashboard', 'reports/revenue'])
        expect(
          await get(
            ownerToken,
            `/owner/${path}?${PERIOD}&locationTypeId=${homestay}&province=x`,
          ),
        ).toEqual(await get(ownerToken, `/owner/${path}?${PERIOD}`));
    });

    it('lists the provinces that have places', async () => {
      const url = '/admin/reports/provinces';
      const provinces = await get<string[]>(adminToken, url);
      // "ha noi" is the same province, and most places say "Hà Nội"; Huế only has a deleted place.
      expect(provinces).toEqual(['Đà Nẵng', 'Hà Nội']);
      for (const province of provinces)
        expect(
          (await dashboard(`province=${encodeURIComponent(province)}`))
            .totalLocations,
        ).toBeGreaterThan(0);
      await get(ownerToken, url, 403);
    });

    it('filters a year of 5.000 bookings within a second', async () => {
      const query = `fromDate=2024-01-01&toDate=2024-12-31&locationTypeId=1&province=${encodeURIComponent('Hà Nội')}`;
      for (const read of [dashboard, report]) {
        const startedAt = Date.now();
        const { totalRevenue } = await read(query);
        expect(Date.now() - startedAt).toBeLessThan(1000);
        expect(totalRevenue).toBe(750000);
      }
    });
  });
});
