let codes = 0;
jest.mock('nanoid', () => ({
  customAlphabet: () => () => `UC14${String(++codes).padStart(6, '0')}`,
}));

import { randomUUID } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import * as dotenv from 'dotenv';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Test } from '@nestjs/testing';
import { createConnection, type Connection } from 'mysql2/promise';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { initializeTransactionalContext } from 'typeorm-transactional';
import { PaymentStatus } from '@/assets/enum/payment.enum';
import { MailService } from '@/services/mail.service';
import { undoDownTo } from './undo-down-to';

const describeLive = process.env.LIVE_E2E === '1' ? describe : describe.skip;

interface CatalogItem {
  id: number;
  name: string;
  icon: string | null;
  isActive: boolean;
}
interface Page<T> {
  data: T[];
  meta: { total: number };
}
interface Place {
  id: number;
  reviewCount: number;
  services: { name: string }[];
}
interface Refund {
  id: number;
  refundAmount: number;
  locationName: string | null;
  cancelledAt: string | null;
  checkInAt: string | null;
}

describeLive('014 backend gaps of the current UI (live MySQL)', () => {
  const tag = randomUUID().replaceAll('-', '');
  const schema = `uc14_be_e2e_${tag}`;
  const password = `E2e-${randomUUID()}`;
  let conn: Connection;
  let ds: DataSource;
  let app: INestApplication;
  let adminToken = '';
  let ownerToken = '';
  let customerToken = '';
  let ownerId = 0;
  let customerId = 0;
  let typeId = 0;
  let orderCode = 1;

  const insert = async (sql: string, values: unknown[] = []) => {
    const [result] = (await conn.query(sql, values)) as unknown as [
      { insertId: number },
      unknown,
    ];
    return result.insertId;
  };
  const rows = async (sql: string, values: unknown[] = []) => {
    const [result] = await conn.query(sql, values);
    return result as Record<string, unknown>[];
  };

  const http = (
    method: 'get' | 'post' | 'patch' | 'delete',
    path: string,
    token?: string,
    body?: object,
  ) => {
    const req = request(app.getHttpServer())[method](path);
    if (token) void req.set('Authorization', `Bearer ${token}`);
    return body ? req.send(body) : req;
  };
  const get = async <T>(path: string, token?: string): Promise<T> =>
    (await http('get', path, token).expect(200)).body as T;

  const seedService = (name: string) =>
    insert('INSERT INTO tb_service (name) VALUES (?)', [name]);
  const seedType = (code: string) =>
    insert(
      "INSERT INTO tb_location_type (name, typeUnit, code) VALUES (?, 'phòng', ?)",
      [`Loại ${code}`, code],
    );
  const seedPlace = async (
    name: string,
    extra: Record<string, unknown> = {},
  ) => {
    const address = await insert(
      `INSERT INTO tb_location_address (fullAddress, normalFullAddress, province, district, country, lat, lng)
       VALUES ('14 Test', '14 test', 'Hà Nội', 'Tây Hồ', 'Việt Nam', 21.05, 105.82)`,
    );
    return insert('INSERT INTO tb_location SET ?', [
      {
        name,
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
        locationAddressId: address,
        ...extra,
      },
    ]);
  };
  const link = (locationId: number, serviceId: number) =>
    conn.query(
      'INSERT INTO tb_location_service (locationId, serviceId) VALUES (?, ?)',
      [locationId, serviceId],
    );
  const newPlaceBody = (extra: object) => ({
    name: 'UC14 Created',
    price: 1000,
    priceUnit: 'đêm',
    nightlyPrice: 1000,
    area: 10,
    maxGuestCount: 2,
    quantity: 2,
    locationTypeId: typeId,
    media: [{ type: 'image', url: 'https://e2e.test/1.jpg' }],
    address: {
      fullAddress: '1 Test',
      province: 'Hà Nội',
      district: 'Tây Hồ',
      country: 'Việt Nam',
      lat: 21,
      lng: 105,
    },
    ...extra,
  });
  const serviceNames = async (id: number) =>
    (await get<Place>(`/locations/${id}`)).services.map((s) => s.name);
  const services = () => get<CatalogItem[]>('/services');
  const free = (serviceId: number) => ({ serviceId, isFree: true });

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

    const hash = await bcrypt.hash(password, 4);
    const seedUser = async (label: string, role: number, createdAt: string) => {
      const profile = await insert(
        'INSERT INTO tb_user_profile (fullName, phoneNumber) VALUES (?, ?)',
        [`E2E ${label}`, '0912345678'],
      );
      const email = `e2e-uc14-${label}-${tag}@example.test`;
      const id = await insert(
        'INSERT INTO tb_user_default (email, password, userRole, status, isEmailVerified, userProfileId, createdAt) VALUES (?, ?, ?, 0, 1, ?, ?)',
        [email, hash, role, profile, createdAt],
      );
      return { id, email };
    };
    const admin = await seedUser('admin', 0, '2026-01-01 00:00:00');
    const owner = await seedUser('owner', 1, '2026-01-01 00:00:00');
    const customer = await seedUser('customer', 2, '2026-01-03 00:00:00');
    ownerId = owner.id;
    customerId = customer.id;
    typeId = await seedType('VILLA');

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

    const signIn = async (email: string, audience: string) => {
      const res = await http('post', '/auth/sign-in', undefined, {
        email,
        password,
        audience,
      }).expect(200);
      return (res.body as { accessToken: string }).accessToken;
    };
    adminToken = await signIn(admin.email, 'cms');
    ownerToken = await signIn(owner.email, 'cms');
    customerToken = await signIn(customer.email, 'client');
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

  describe('US1 catalog', () => {
    it('creates, edits, switches and deletes an amenity', async () => {
      const created = (
        await http('post', '/services', adminToken, {
          name: ' Hồ bơi ',
          icon: 'pool',
        }).expect(201)
      ).body as CatalogItem;
      expect(created).toEqual({
        id: created.id,
        name: 'Hồ bơi',
        icon: 'pool',
        isActive: true,
      });
      const path = `/services/${created.id}`;
      for (const [change, expected] of [
        [{ name: 'Bể bơi' }, { name: 'Bể bơi', icon: 'pool', isActive: true }],
        [{ icon: 'star' }, { name: 'Bể bơi', icon: 'star', isActive: true }],
        [
          { isActive: false },
          { name: 'Bể bơi', icon: 'star', isActive: false },
        ],
      ] as const) {
        const { body } = await http('patch', path, adminToken, change).expect(
          200,
        );
        expect(body).toEqual({ id: created.id, ...expected });
        expect(await services()).toContainEqual(body);
      }
      await http('patch', path, adminToken, { isActive: true }).expect(200);
      await http('patch', path, adminToken, { name: 'BỂ BƠI' }).expect(200);
      expect((await http('delete', path, adminToken).expect(200)).body).toEqual(
        { deleted: true, id: created.id },
      );
      expect((await services()).map((s) => s.id)).not.toContain(created.id);
      await http('delete', path, adminToken).expect(404);
      await http('patch', path, adminToken, { name: 'X' }).expect(404);
    });

    it('refuses invalid input and callers other than the admin', async () => {
      const id = await seedService('Máy sấy');
      const path = `/services/${id}`;
      for (const body of [
        {},
        { unknown: 1 },
        { name: ' ' },
        { name: 'x'.repeat(51) },
        { name: null },
        { icon: null },
        { icon: '' },
        { icon: '<b>' },
        { icon: 'x'.repeat(31) },
        { isActive: null },
        { isActive: 'no' },
      ])
        await http('patch', path, adminToken, body).expect(400);
      await http('post', '/services', adminToken, {
        name: 'Bad icon',
        icon: 'A B',
      }).expect(400);
      for (const [token, status] of [
        [undefined, 401],
        [ownerToken, 403],
        [customerToken, 403],
      ] as const) {
        await http('patch', path, token, { name: 'Hack' }).expect(status);
        await http('delete', path, token).expect(status);
      }
      expect((await services()).find((s) => s.id === id)?.name).toBe('Máy sấy');
    });

    it('keeps names unique, also for disabled items and in a race', async () => {
      const first = await seedService('Gà nướng');
      const second = await seedService('Sân vườn');
      await http('patch', `/services/${first}`, adminToken, {
        isActive: false,
      }).expect(200);
      await http('patch', `/services/${second}`, adminToken, {
        name: ' GÀ NƯỚNG ',
      }).expect(409);
      await http('post', '/services', adminToken, {
        name: 'gà nướng',
        icon: 'star',
      }).expect(409);
      // Another word in Vietnamese, although MySQL compares them as equal.
      await http('post', '/services', adminToken, { name: 'Ga nướng' }).expect(
        201,
      );
      const raced = await Promise.all(
        [first, second].map((id) =>
          http('patch', `/services/${id}`, adminToken, { name: 'Chung tên' }),
        ),
      );
      expect(raced.map((r) => r.status).sort()).toEqual([200, 409]);

      // Old data may hold a name twice; the CMS resends it with a new icon.
      const twin = await seedService('Trùng cũ');
      await seedService('Trùng cũ');
      await http('patch', `/services/${twin}`, adminToken, {
        name: 'Trùng cũ',
        icon: 'star',
      }).expect(200);
    });

    it('deletes only unused amenities, also while one is being attached', async () => {
      const used = await seedService('Đang dùng');
      const place = await seedPlace('UC14 Attach');
      await link(place, used);
      await http('delete', `/services/${used}`, adminToken).expect(409);

      for (let round = 0; round < 5; round++) {
        const id = await seedService(`Đua ${round}`);
        const [removed, attached] = await Promise.all([
          http('delete', `/services/${id}`, adminToken),
          http('patch', `/owner/location/${place}`, ownerToken, {
            services: [free(used), free(id)],
          }),
        ]);
        expect([
          [200, 400],
          [409, 200],
        ]).toContainEqual([removed.status, attached.status]);
        const fresh = await seedService(`Đua tạo ${round}`);
        const [deleted, created] = await Promise.all([
          http('delete', `/services/${fresh}`, adminToken),
          http(
            'post',
            '/owner/location',
            ownerToken,
            newPlaceBody({ services: [free(fresh)] }),
          ),
        ]);
        expect([
          [200, 400],
          [409, 201],
        ]).toContainEqual([deleted.status, created.status]);
        const dangling = await rows(
          'SELECT 1 FROM tb_location_service ls LEFT JOIN tb_service s ON s.id = ls.serviceId WHERE s.id IS NULL',
        );
        expect(dangling).toHaveLength(0);
      }
    });

    it('hides a disabled amenity from guests and brings it back unchanged', async () => {
      const pool = await seedService('Hồ bơi ẩn');
      const wifi = await seedService('Wifi hiện');
      const place = await seedPlace('UC14 Hide');
      await link(place, pool);
      await link(place, wifi);
      const matches = async () =>
        (
          await get<Page<Place>>(
            `/locations?page=1&limit=50&serviceIds=${pool}`,
          )
        ).data.map((l) => l.id);
      expect(await matches()).toEqual([place]);

      const toggle = (isActive: boolean) =>
        http('patch', `/services/${pool}`, adminToken, { isActive }).expect(
          200,
        );
      await toggle(false);
      expect(await serviceNames(place)).toEqual(['Wifi hiện']);
      expect(await matches()).toEqual([]);
      // The owner form does not know the hidden one, so it is not sent.
      await http('patch', `/owner/location/${place}`, ownerToken, {
        services: [free(wifi)],
      }).expect(200);
      await http('patch', `/owner/location/${place}`, ownerToken, {
        services: [],
      }).expect(200);
      // Sending the one it already has is fine too.
      await http('patch', `/owner/location/${place}`, ownerToken, {
        services: [free(pool), free(wifi)],
      }).expect(200);
      await toggle(true);
      expect((await serviceNames(place)).sort()).toEqual([
        'Hồ bơi ẩn',
        'Wifi hiện',
      ]);
      await http('patch', `/owner/location/${place}`, ownerToken, {
        services: [free(wifi)],
      }).expect(200);
      expect(await serviceNames(place)).toEqual(['Wifi hiện']);
    });

    it('does not offer disabled items to places that do not have them', async () => {
      const off = await seedService('Đã tắt');
      await http('patch', `/services/${off}`, adminToken, {
        isActive: false,
      }).expect(200);
      const place = await seedPlace('UC14 Refuse');
      await http('patch', `/owner/location/${place}`, ownerToken, {
        services: [free(off)],
      }).expect(400);
      const create = (extra: object) =>
        http('post', '/owner/location', ownerToken, newPlaceBody(extra));
      await create({ services: [free(off)] }).expect(400);
      await create({ services: [free(999999)] }).expect(400);
      await create({}).expect(201);

      const cabin = await seedType('CABIN');
      const cabinPlace = await seedPlace('UC14 Cabin', {
        locationTypeId: cabin,
      });
      const { body } = await http(
        'patch',
        `/admin/location-types/${cabin}`,
        adminToken,
        { isActive: false },
      ).expect(200);
      expect(body).toMatchObject({
        id: cabin,
        name: 'Loại CABIN',
        code: 'CABIN',
        typeUnit: 'phòng',
        isActive: false,
      });
      await http('patch', `/admin/location-types/${cabin}`, adminToken, {
        isActive: null,
      }).expect(400);
      const types = await get<CatalogItem[]>('/locations/location-types');
      expect(types.find((t) => t.id === cabin)?.isActive).toBe(false);
      expect(types.find((t) => t.id === typeId)?.isActive).toBe(true);

      await create({ locationTypeId: cabin }).expect(400);
      await http('patch', `/owner/location/${place}`, ownerToken, {
        locationTypeId: cabin,
      }).expect(400);
      // Places that already are cabins go on as before.
      await http('patch', `/owner/location/${cabinPlace}`, ownerToken, {
        locationTypeId: cabin,
        area: 61,
      }).expect(200);
      const found = await get<Page<Place>>(
        `/locations?page=1&limit=50&locationTypeId=${cabin}`,
      );
      expect(found.data.map((l) => l.id)).toEqual([cabinPlace]);
      await http('get', `/locations/${cabinPlace}`).expect(200);
      await http('post', '/booking', customerToken, {
        locationId: cabinPlace,
        bookingType: 'NIGHTLY',
        startDate: '2031-05-10',
        endDate: '2031-05-12',
        roomNumber: 1,
      }).expect(201);
    });
  });

  describe('US2 refunds', () => {
    const ids: number[] = [];
    const list = (query: string) =>
      get<Page<Refund>>(`/admin/refunds?${query}`, adminToken);

    beforeAll(async () => {
      const place = await seedPlace('Nhà gỗ Mộc Châu');
      const other = await seedPlace('Căn hộ khác');
      for (let i = 0; i < 12; i++) {
        const booking = await insert('INSERT INTO tb_booking SET ?', [
          {
            userId: customerId,
            locationId: i === 0 ? place : other,
            bookingCode: `RF14-${String(i).padStart(2, '0')}`,
            bookingType: i === 1 ? 'HOURLY' : 'NIGHTLY',
            startDate: '2030-05-10',
            endDate: '2030-05-12',
            // Nightly rows of old versions hold a start time that means nothing.
            startTime: i === 1 ? '2030-05-10 03:30:00' : '2030-05-10 14:00:00',
            roomNumber: 1,
            status: 3,
            totalAmount: 2000000,
            currency: 'vnd',
            cancelledAt: i === 2 ? null : '2030-05-01 01:00:00',
          },
        ]);
        const payment = await insert('INSERT INTO tb_payment SET ?', [
          {
            userId: customerId,
            bookingId: booking,
            payosOrderCode: 14000 + orderCode++,
            amount: 300000,
            status: PaymentStatus.PAID,
          },
        ]);
        ids.push(
          await insert('INSERT INTO tb_refund_request SET ?', [
            {
              userId: customerId,
              bookingId: booking,
              paymentId: payment,
              totalAmount: 300000,
              // Several equal amounts, so pages need a second sort key.
              refundAmount: i < 2 ? 100000 : 200000,
              cancellationFee: 0,
              refundPercentage: 100,
              bankName: i === 0 ? 'Ngân hàng 50%_An' : 'VCB',
              accountNumber: i === 0 ? '7770001' : '1230000',
              accountHolder: 'E2E',
              status: i === 0 ? 'COMPLETED' : 'PENDING',
              createdAt: `2030-04-${String(i + 1).padStart(2, '0')} 00:00:00`,
            },
          ]),
        );
      }
    });

    it.each([
      ['RF14-00'],
      ['rf14-00'],
      ['moc chau'],
      ['Ngân hàng 50'],
      ['7770001'],
      ['%'],
      ['_'],
      ['50%_an'],
    ])('finds the oldest refund by %s', async (search) => {
      const page = await list(
        `page=1&limit=10&search=${encodeURIComponent(search)}`,
      );
      expect(page.data.map((r) => r.id)).toEqual([ids[0]]);
      expect(page.meta.total).toBe(1);
    });

    it('searches the guest and combines the search with a status', async () => {
      for (const search of ['E2E customer', `e2e-uc14-customer-${tag}`]) {
        const q = `limit=100&search=${encodeURIComponent(search)}`;
        expect((await list(q)).meta.total).toBe(12);
        expect((await list(`${q}&status=PENDING`)).meta.total).toBe(11);
      }
      expect((await list('search=RF14-00&status=PENDING')).data).toHaveLength(
        0,
      );
    });

    it('sorts every page both ways', async () => {
      const walk = async (sort: string) => {
        const seen: number[] = [];
        for (const page of [1, 2, 3])
          seen.push(
            ...(await list(`page=${page}&limit=5&${sort}`)).data.map(
              (r) => r.id,
            ),
          );
        return seen;
      };
      const newest = [...ids].reverse();
      expect(await walk('')).toEqual(newest);
      expect(await walk('sortBy=date&sortOrder=ASC')).toEqual(ids);
      expect(await walk('sortBy=amount&sortOrder=ASC')).toEqual(ids);
      expect(await walk('sortBy=amount&sortOrder=DESC')).toEqual(newest);
      for (const bad of ['sortBy=name', 'sortOrder=up'])
        await http('get', `/admin/refunds?${bad}`, adminToken).expect(400);
    });

    it('shows the place, the cancellation and the refund check-in time', async () => {
      const { data } = await list('limit=100');
      const byId = (id: number) => data.find((r) => r.id === id);
      expect(byId(ids[0])).toMatchObject({
        locationName: 'Nhà gỗ Mộc Châu',
        cancelledAt: '2030-05-01T01:00:00.000Z',
        checkInAt: '2030-05-10T07:00:00.000Z',
      });
      expect(byId(ids[1])?.checkInAt).toBe('2030-05-10T03:30:00.000Z');
      expect(byId(ids[2])?.cancelledAt).toBeNull();
    });
  });

  describe('US3 places by status', () => {
    const places: Record<string, number> = {};
    const list = async (path: string, token?: string) => {
      const page = await get<Page<Place & Record<string, unknown>>>(
        `${path}?page=1&limit=100&keyword=UC14S`,
        token,
      );
      return page;
    };
    const idsOf = async (path: string, status: string, token?: string) => {
      const page = await get<Page<Place>>(
        `${path}?page=1&limit=100&keyword=UC14S&status=${status}`,
        token,
      );
      expect(page.meta.total).toBe(page.data.length);
      return page.data.map((l) => l.id).sort((a, b) => a - b);
    };

    beforeAll(async () => {
      places.active = await seedPlace('UC14S active');
      places.hidden = await seedPlace('UC14S hidden', { isActive: 0 });
      places.locked = await seedPlace('UC14S locked', {
        isActive: 0,
        isLocked: 1,
      });
      // Only places of an owner are public.
      const otherOwnerId = await insert(
        "INSERT INTO tb_user_default (email, password, userRole, status, isEmailVerified, userProfileId, createdAt) VALUES (?, '', 1, 0, 1, 0, '2026-01-01 00:00:00')",
        ['e2e-uc14-other-owner@example.test'],
      );
      places.foreign = await seedPlace('UC14S foreign', {
        ownerId: otherOwnerId,
      });
    });

    it('filters for the admin and the owner', async () => {
      const admin = (status: string) =>
        idsOf('/admin/locations', status, adminToken);
      const owner = (status: string) =>
        idsOf('/owner/location', status, ownerToken);
      expect(await admin('active')).toEqual([places.active, places.foreign]);
      expect(await owner('active')).toEqual([places.active]);
      for (const list of [admin, owner]) {
        expect(await list('hidden')).toEqual([places.hidden]);
        expect(await list('locked')).toEqual([places.locked]);
      }
      for (const [path, token] of [
        ['/admin/locations', adminToken],
        ['/owner/location', ownerToken],
      ])
        await http(
          'get',
          `${path}?page=1&limit=10&status=pending`,
          token,
        ).expect(400);
    });

    it('never shows closed places to the public', async () => {
      for (const status of ['hidden', 'locked', 'pending'])
        expect(await idsOf('/locations', status)).toEqual([
          places.active,
          places.foreign,
        ]);
    });

    it('gives the admin the fields of the list screen', async () => {
      const { data } = await list('/admin/locations', adminToken);
      expect(data.find((l) => l.id === places.active)).toMatchObject({
        createdAt: expect.any(String) as string,
        quantity: 2,
        hourlyPrice: 200000,
        nightlyPrice: 1000000,
        minHours: 2,
        bufferMinutes: 30,
        address: {
          province: 'Hà Nội',
          district: 'Tây Hồ',
          country: 'Việt Nam',
        },
      });
    });
  });

  it('US4 sorts users by the day they joined', async () => {
    const emails = async (query: string, limit = 100) =>
      (
        await get<Page<{ email: string }>>(
          `/admin/users?limit=${limit}&search=${tag}${query}`,
          adminToken,
        )
      ).data.map((u) => u.email.split('-')[2]);
    const oldest = ['admin', 'owner', 'customer'];
    expect(await emails('&sortOrder=ASC')).toEqual(oldest);
    expect(await emails('&sortOrder=DESC')).toEqual([...oldest].reverse());
    expect(await emails('')).toEqual([...oldest].reverse());
    // Two of them joined at the same moment, so pages need a second sort key.
    for (const [sort, expected] of [
      ['ASC', oldest],
      ['DESC', [...oldest].reverse()],
    ] as const) {
      const walked: string[] = [];
      for (const page of [1, 2, 3])
        walked.push(...(await emails(`&sortOrder=${sort}&page=${page}`, 1)));
      expect(walked).toEqual(expected);
    }
    await http('get', '/admin/users?sortOrder=up', adminToken).expect(400);
  });

  it('US5 counts the reviews a guest can read, on every route', async () => {
    const type = await seedType('REVIEW');
    const place = await seedPlace('UC14R reviewed', { locationTypeId: type });
    const empty = await seedPlace('UC14R empty', { locationTypeId: type });
    for (let i = 0; i < 4; i++)
      await insert('INSERT INTO tb_location_review SET ?', [
        {
          userId: customerId,
          locationId: place,
          bookingId: 900000 + i,
          rating: 5,
          isHidden: i === 0 ? 1 : 0,
          deletedAt: i === 1 ? '2030-01-01 00:00:00' : null,
        },
      ]);
    const counts = async (path: string, token?: string) =>
      Object.fromEntries(
        (await get<Page<Place>>(path, token)).data.map((l) => [
          l.id,
          l.reviewCount,
        ]),
      );
    const query = '?page=1&limit=50&keyword=UC14R';
    const both = { [place]: 2, [empty]: 0 };
    expect(await counts(`/locations${query}`)).toEqual(both);
    expect(await counts(`/owner/location${query}`, ownerToken)).toEqual(both);
    expect(await counts(`/admin/locations${query}`, adminToken)).toEqual(both);
    expect(await counts(`/locations/${empty}/related`)).toEqual({ [place]: 2 });
    expect((await get<Place>(`/locations/${place}`)).reviewCount).toBe(2);
    expect((await get<Place>(`/locations/${empty}`)).reviewCount).toBe(0);
  });

  // Last on purpose: the app runs without the new columns for a moment.
  it('migrates down and up, and turns old rows on', async () => {
    await undoDownTo(ds, 'CatalogStatus');
    await ds.undoLastMigration();
    const [row] = await rows('SELECT * FROM tb_service LIMIT 1');
    expect(row).not.toHaveProperty('isActive');
    expect(row).not.toHaveProperty('icon');
    await ds.runMigrations();
    const [{ off }] = await rows(
      'SELECT (SELECT COUNT(*) FROM tb_service WHERE isActive = 0 OR icon IS NOT NULL) + (SELECT COUNT(*) FROM tb_location_type WHERE isActive = 0) AS off',
    );
    expect(Number(off)).toBe(0);
  });
});
