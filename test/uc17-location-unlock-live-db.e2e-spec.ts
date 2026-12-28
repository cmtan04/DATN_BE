jest.mock('nanoid', () => ({ customAlphabet: () => () => 'UC17000001' }));

import { randomUUID } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import * as dotenv from 'dotenv';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Test } from '@nestjs/testing';
import { createConnection, type Connection } from 'mysql2/promise';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { initializeTransactionalContext } from 'typeorm-transactional';
import { MailService } from '@/services/mail.service';
import { NOTIFICATION_PUSH_REQUESTED } from '@/services/notification-writer.service';
import { undoDownTo } from './undo-down-to';

const describeLive = process.env.LIVE_E2E === '1' ? describe : describe.skip;

interface UnlockRequest {
  id: number;
  message: string;
  status: string;
  rejectReason: string | null;
  createdAt: string;
  decidedAt: string | null;
}
interface Detail {
  id: number;
  isLocked: boolean;
  isActive: boolean;
  lockReason: string | null;
  lockedAt: string | null;
  unlockRequest: UnlockRequest | null;
  media: { type: string; url: string; displayOrder: number }[];
  services: Record<string, unknown>[];
  address: Record<string, unknown>;
}
interface Queue {
  data: (UnlockRequest & {
    location: Record<string, unknown>;
    owner: Record<string, unknown>;
  })[];
  meta: Record<string, number>;
  pendingCount: number;
}

const IMAGE = 'https://res.cloudinary.com/demo/image/upload/a.jpg';
const IMAGE_2 = 'https://res.cloudinary.com/demo/image/upload/b.jpg';
const VIDEO = 'https://res.cloudinary.com/demo/video/upload/c.mp4';

describeLive('018 unlock requests of locked locations (live MySQL)', () => {
  const tag = randomUUID().replaceAll('-', '');
  const schema = `uc17_be_e2e_${tag}`;
  const password = `E2e-${randomUUID()}`;
  let conn: Connection;
  let ds: DataSource;
  let app: INestApplication;
  let adminToken = '';
  let ownerToken = '';
  let ownerClientToken = '';
  let otherOwnerToken = '';
  let customerToken = '';
  let adminId = 0;
  let ownerId = 0;
  let customerId = 0;
  const pushed: number[] = [];
  let typeId = 0;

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
  const seedMedia = (locationId: number, media: [string, string][]) =>
    Promise.all(
      media.map(([type, url], index) =>
        insert('INSERT INTO tb_location_media SET ?', [
          { locationId, type, url, displayOrder: index + 1 },
        ]),
      ),
    );
  const setLocked = (id: number, isLocked: boolean, lockReason?: string) =>
    http('patch', `/admin/locations/${id}/status`, adminToken, {
      isLocked,
      lockReason,
    });
  const seedLocked = async (name: string, reason = 'Ảnh sai') => {
    const id = await seedPlace(name);
    await setLocked(id, true, reason).expect(200);
    return id;
  };
  const mine = (id: number, token = ownerToken) =>
    get<Detail>(`/owner/location/${id}`, token);
  const edit = (id: number, body: object) =>
    http('patch', `/owner/location/${id}`, ownerToken, body);
  const send = (id: number, message = 'Đã thay ảnh', token = ownerToken) =>
    http('post', `/owner/location/${id}/unlock-requests`, token, { message });
  const sent = async (id: number, message?: string) =>
    (await send(id, message).expect(201)).body as UnlockRequest;
  const reject = (id: number, reason?: string, token = adminToken) =>
    http('patch', `/admin/location-unlock-requests/${id}/reject`, token, {
      reason,
    });
  const queue = (query = '') =>
    get<Queue>(`/admin/location-unlock-requests${query}`, adminToken);
  const notices = (userId: number, type: string) =>
    rows('SELECT * FROM tb_notification WHERE userId = ? AND type = ?', [
      userId,
      type,
    ]);
  const lockNotices = (id: number) =>
    rows('SELECT * FROM tb_notification WHERE eventKey LIKE ? ORDER BY id', [
      `location-lock:${id}:%`,
    ]);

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
    const seedUser = async (label: string, role: number, phone: string) => {
      const profile = await insert(
        'INSERT INTO tb_user_profile (fullName, phoneNumber) VALUES (?, ?)',
        [`E2E ${label}`, phone],
      );
      const email = `e2e-uc17-${label}-${tag}@example.test`;
      const id = await insert(
        'INSERT INTO tb_user_default (email, password, userRole, status, isEmailVerified, userProfileId) VALUES (?, ?, ?, 0, 1, ?)',
        [email, hash, role, profile],
      );
      return { id, email };
    };
    const admin = await seedUser('admin', 0, '0987000000');
    const owner = await seedUser('owner', 1, '0987000001');
    const other = await seedUser('other', 1, '0987000003');
    const customer = await seedUser('customer', 2, '0987000002');
    adminId = admin.id;
    ownerId = owner.id;
    customerId = customer.id;
    typeId = await insert(
      "INSERT INTO tb_location_type (name, typeUnit, code) VALUES ('Villa', 'phòng', 'VILLA')",
    );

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
    otherOwnerToken = await signIn(other.email, 'cms');
    ownerClientToken = await signIn(owner.email, 'client');
    customerToken = await signIn(customer.email, 'client');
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

  describe('US1 closed locations stay editable', () => {
    it('gives the owner and the admin all of a locked location', async () => {
      const place = await seedLocked('UC17 Detail', '  Ảnh không đúng  ');
      await seedMedia(place, [
        ['IMAGE', IMAGE],
        ['VIDEO', VIDEO],
      ]);
      const detail = await mine(place);
      expect(detail).toMatchObject({
        id: place,
        name: 'UC17 Detail',
        isLocked: true,
        isActive: false,
        lockReason: 'Ảnh không đúng',
        unlockRequest: null,
        address: {
          province: 'Hà Nội',
          district: 'Tây Hồ',
          country: 'Việt Nam',
        },
        media: [
          { type: 'image', url: IMAGE },
          { type: 'video', url: VIDEO },
        ],
      });
      expect(
        Math.abs(Date.parse(String(detail.lockedAt)) - Date.now()),
      ).toBeLessThan(60_000);
      expect(
        await get<Detail>(`/admin/locations/${place}`, adminToken),
      ).toEqual(detail);

      const hidden = await seedPlace('UC17 Hidden', { isActive: 0 });
      expect(await mine(hidden)).toMatchObject({
        isActive: false,
        lockReason: null,
        lockedAt: null,
        unlockRequest: null,
      });
    });

    it('refuses everyone else', async () => {
      const place = await seedLocked('UC17 Private');
      const path = `/owner/location/${place}`;
      await http('get', path, otherOwnerToken).expect(403);
      await http('get', path, customerToken).expect(403);
      await http('get', path, ownerClientToken).expect(403);
      await http('get', path).expect(401);
      await http('get', '/owner/location/999999', ownerToken).expect(404);
      await http('get', '/owner/location/abc', ownerToken).expect(400);
      await http('get', `/admin/locations/${place}`, ownerToken).expect(403);
      await http('get', '/admin/locations/999999', adminToken).expect(404);
    });

    it('shows guests neither the location nor the reason', async () => {
      const open = await seedPlace('UC17 Near');
      const place = await seedLocked('UC17 Unseen', 'Lý do riêng');
      await http('get', `/locations/${place}`, customerToken).expect(404);
      const list = await get<{ data: { id: number }[] }>(
        '/locations?page=1&limit=50',
      );
      expect(list.data.map(({ id }) => id)).not.toContain(place);
      const seen = await get<object>(`/locations/${open}`);
      for (const key of ['lockReason', 'lockedAt', 'unlockRequest'])
        expect(seen).not.toHaveProperty(key);
      expect(JSON.stringify(list)).not.toContain('Lý do riêng');
    });

    it('saves every change while the location stays locked', async () => {
      const place = await seedLocked('UC17 Edit');
      const service = await insert(
        "INSERT INTO tb_service (name) VALUES ('UC17 Bếp')",
      );
      await edit(place, {
        name: 'UC17 Edited',
        description: 'Mới',
        price: 2000000,
        services: [{ serviceId: service, isFree: true }],
        media: [
          { type: 'image', url: IMAGE_2 },
          { type: 'video', url: VIDEO },
        ],
      }).expect(200);
      expect(await mine(place)).toMatchObject({
        name: 'UC17 Edited',
        description: 'Mới',
        price: 2000000,
        isLocked: true,
        isActive: false,
        lockReason: 'Ảnh sai',
        services: [{ serviceId: service, isFree: true }],
        media: [{ url: IMAGE_2 }, { url: VIDEO }],
      });
      await edit(place, { isActive: true }).expect(403);
    });

    it('can be saved back as it was read', async () => {
      const place = await seedLocked('UC17 Same');
      await seedMedia(place, [['IMAGE', IMAGE]]);
      const [on, off, retired] = await Promise.all(
        ['on', 'off', 'retired'].map((name) =>
          insert('INSERT INTO tb_service SET ?', [
            { name: `UC17 ${name}`, isActive: name === 'retired' ? 0 : 1 },
          ]),
        ),
      );
      for (const serviceId of [on, off, retired])
        await conn.query('INSERT INTO tb_location_service SET ?', [
          {
            locationId: place,
            serviceId,
            isFree: 0,
            price: 50000,
            priceUnit: 'lượt',
            isActive: serviceId === off ? 0 : 1,
          },
        ]);
      const links = () =>
        rows(
          'SELECT serviceId, isFree, price, priceUnit, isActive FROM tb_location_service WHERE locationId = ? ORDER BY serviceId',
          [place],
        );
      const before = { detail: await mine(place), links: await links() };
      expect(before.detail.services.map((s) => s.serviceId).sort()).toEqual(
        [on, off].sort(),
      );
      const { services, address, media } = before.detail;
      await edit(place, {
        services,
        address,
        media: media.map(({ type, url, displayOrder }) => ({
          type,
          url,
          displayOrder,
        })),
      }).expect(200);
      const after = await mine(place);
      expect(after).toEqual({
        ...before.detail,
        media: [{ ...media[0], id: expect.any(Number) as number }],
      });
      expect(await links()).toEqual(before.links);
    });

    it('keeps the first reason until the location is unlocked', async () => {
      const place = await seedLocked('UC17 Reason', 'Lý do đầu');
      const { lockedAt } = await mine(place);
      await setLocked(place, true, 'Lý do sau').expect(200);
      expect(await mine(place)).toMatchObject({
        lockReason: 'Lý do đầu',
        lockedAt,
      });
      await setLocked(place, false).expect(200);
      await setLocked(place, false).expect(200);
      expect(await mine(place)).toMatchObject({
        isLocked: false,
        isActive: false,
        lockReason: null,
        lockedAt: null,
      });
      const sentNotices = await lockNotices(place);
      expect(sentNotices).toHaveLength(2);
      expect(sentNotices[1].message).toContain('bật hoạt động');
      await edit(place, { isActive: true }).expect(200);
    });

    it('works for locations locked before reasons were kept', async () => {
      const place = await seedPlace('UC17 Old', { isLocked: 1, isActive: 0 });
      expect(await mine(place)).toMatchObject({
        lockReason: null,
        lockedAt: null,
        unlockRequest: null,
      });
      const { id } = await sent(place);
      expect((await mine(place)).unlockRequest?.id).toBe(id);
      await setLocked(place, true, 'Ghi bù').expect(200);
      expect((await mine(place)).lockReason).toBe('Ghi bù');
    });
  });

  describe('US2 asking to unlock', () => {
    it('keeps one waiting request and tells every active admin', async () => {
      const place = await seedLocked('UC17 Ask');
      const before = (await notices(adminId, 'LOCATION_UNLOCK_REQUESTED'))
        .length;
      const request = await sent(place, '  Tôi đã thay ảnh  ');
      expect(request).toEqual({
        id: expect.any(Number) as number,
        message: 'Tôi đã thay ảnh',
        status: 'PENDING',
        rejectReason: null,
        createdAt: expect.any(String) as string,
        decidedAt: null,
      });
      expect((await mine(place)).unlockRequest).toEqual(request);
      const told = await notices(adminId, 'LOCATION_UNLOCK_REQUESTED');
      expect(told).toHaveLength(before + 1);
      expect(told.at(-1)?.message).toContain('UC17 Ask');
      await send(place).expect(409);
      expect((await mine(place)).unlockRequest).toEqual(request);
    });

    it('takes exactly one of ten at once', async () => {
      const place = await seedLocked('UC17 Race');
      const answers = await Promise.all(
        Array.from({ length: 10 }, () => send(place)),
      );
      expect(answers.map(({ status }) => status).sort()).toEqual([
        201,
        ...Array<number>(9).fill(409),
      ]);
      expect(
        await rows(
          'SELECT id FROM tb_location_unlock_request WHERE locationId = ?',
          [place],
        ),
      ).toHaveLength(1);
    });

    it('refuses wrong places, people and messages', async () => {
      const open = await seedPlace('UC17 Open');
      await send(open).expect(409);
      const place = await seedLocked('UC17 Refuse');
      await send(999999).expect(404);
      await send(place, 'x', otherOwnerToken).expect(403);
      await send(place, 'x', customerToken).expect(403);
      await send(place, 'x', ownerClientToken).expect(403);
      await send(place, '   ').expect(400);
      await send(place, 'x'.repeat(1001)).expect(400);
      expect((await mine(place)).unlockRequest).toBeNull();
    });
  });

  describe('US3 the admin decides', () => {
    it('lists, filters and searches requests', async () => {
      const first = await seedLocked('UC17 Queue Một');
      const second = await seedLocked('UC17 Queue Hai');
      const done = await seedLocked('UC17 Queue Ba');
      const one = await sent(first);
      const two = await sent(second);
      const three = await sent(done);
      await reject(three.id, 'Chưa đạt').expect(200);

      const pending = await queue('?status=PENDING&search=uc17%20queue');
      expect(pending.data.map(({ id }) => id)).toEqual([one.id, two.id]);
      expect(pending.data[0]).toMatchObject({
        ...one,
        location: {
          id: first,
          name: 'UC17 Queue Một',
          isLocked: true,
          lockReason: 'Ảnh sai',
          lockedAt: expect.any(String) as string,
        },
        owner: {
          id: ownerId,
          fullName: 'E2E owner',
          email: `e2e-uc17-owner-${tag}@example.test`,
          phoneNumber: '0987000001',
        },
      });
      const all = await queue('?search=UC17%20Queue&limit=2');
      expect(all.data.map(({ id }) => id)).toEqual([three.id, two.id]);
      expect(all.meta).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });
      expect(
        (await queue('?search=UC17%20Queue&limit=2&page=2')).data,
      ).toHaveLength(1);
      expect((await queue('?status=REJECTED&search=queue')).data).toHaveLength(
        1,
      );
      expect((await queue('?search=e2e%20owner')).meta.total).toBeGreaterThan(
        2,
      );
      expect(
        (await queue(`?search=uc17-owner-${tag}`)).meta.total,
      ).toBeGreaterThan(2);
      const none = await queue('?search=khong-co');
      expect(none.data).toEqual([]);
      const [{ waiting }] = await rows(
        "SELECT COUNT(*) AS waiting FROM tb_location_unlock_request WHERE status = 'PENDING'",
      );
      expect(none.pendingCount).toBe(waiting);
      const path = '/admin/location-unlock-requests';
      await http('get', path, ownerToken).expect(403);
      await http('get', path).expect(401);
      await http('get', `${path}?status=x`, adminToken).expect(400);
      await http('get', `${path}?limit=51`, adminToken).expect(400);
    });

    it('rejects once, with a reason, and the owner may ask again', async () => {
      const place = await seedLocked('UC17 Reject');
      const { id } = await sent(place);
      await reject(id, '  ').expect(400);
      await reject(id).expect(400);
      await reject(id, 'x'.repeat(501)).expect(400);
      await reject(id, 'x', ownerToken).expect(403);
      await reject(999999, 'x').expect(404);
      const pushesBefore = pushed.length;
      const rejected = (await reject(id, ' Còn ảnh cũ ').expect(200))
        .body as UnlockRequest;
      expect(rejected).toMatchObject({
        id,
        status: 'REJECTED',
        rejectReason: 'Còn ảnh cũ',
        decidedAt: expect.any(String) as string,
      });
      expect(await mine(place)).toMatchObject({
        isLocked: true,
        unlockRequest: rejected,
      });
      await reject(id, 'Lần hai').expect(409);
      expect((await mine(place)).unlockRequest).toEqual(rejected);
      const told = (await notices(ownerId, 'LOCATION_UNLOCK_REJECTED')).filter(
        ({ message }) => String(message).includes('UC17 Reject'),
      );
      expect(told).toHaveLength(1);
      expect(told[0].message).toContain('Còn ảnh cũ');
      expect(pushed.slice(pushesBefore)).toEqual([ownerId]);
      const [row] = await rows(
        'SELECT decidedBy FROM tb_location_unlock_request WHERE id = ?',
        [id],
      );
      expect(row.decidedBy).toBe(adminId);
      const again = await sent(place, 'Đã sửa hết');
      expect((await mine(place)).unlockRequest?.id).toBe(again.id);
    });

    it('accepts the request by unlocking and forgets it on the next lock', async () => {
      const place = await seedLocked('UC17 Accept');
      const refused = await sent(place);
      await reject(refused.id, 'Chưa').expect(200);
      const { id } = await sent(place);
      await setLocked(place, false).expect(200);
      const saved = await rows(
        'SELECT status, decidedBy, decidedAt FROM tb_location_unlock_request WHERE locationId = ? ORDER BY id',
        [place],
      );
      expect(saved.map(({ status }) => status)).toEqual([
        'REJECTED',
        'APPROVED',
      ]);
      expect(saved[1].decidedBy).toBe(adminId);
      expect(saved[1].decidedAt).not.toBeNull();
      expect((await mine(place)).unlockRequest).toBeNull();
      expect(await lockNotices(place)).toHaveLength(2);
      await reject(id, 'Muộn').expect(409);
      await setLocked(place, true, 'Lần hai').expect(200);
      expect(await mine(place)).toMatchObject({
        lockReason: 'Lần hai',
        unlockRequest: null,
      });
    });

    it('never leaves a request waiting at an unlocked location', async () => {
      for (let round = 0; round < 5; round++) {
        const place = await seedLocked(`UC17 Unlock Race ${round}`);
        const [asking, unlocking] = await Promise.all([
          send(place),
          setLocked(place, false),
        ]);
        expect(unlocking.status).toBe(200);
        expect([201, 409]).toContain(asking.status);
        expect(
          await rows(
            "SELECT id FROM tb_location_unlock_request WHERE locationId = ? AND status = 'PENDING'",
            [place],
          ),
        ).toEqual([]);
      }
    });

    it('makes every writer wait for the location', async () => {
      const asked = await seedLocked('UC17 Held Ask');
      const refused = await seedLocked('UC17 Held Reject');
      const opened = await seedLocked('UC17 Held Unlock');
      const { id } = await sent(refused);
      await conn.query('START TRANSACTION');
      let writers: Promise<number>[] = [];
      const finished: number[] = [];
      try {
        await conn.query(
          'SELECT id FROM tb_location WHERE id IN (?) FOR UPDATE',
          [[asked, refused, opened]],
        );
        writers = [
          send(asked),
          reject(id, 'Chưa'),
          setLocked(opened, false),
        ].map(async (pending) => {
          const { status } = await pending;
          finished.push(status);
          return status;
        });
        await new Promise((resolve) => setTimeout(resolve, 700));
        expect(finished).toEqual([]);
      } finally {
        await conn.query('COMMIT');
      }
      expect(await Promise.all(writers)).toEqual([201, 200, 200]);
    });

    it('records one decision when two admins disagree', async () => {
      for (let round = 0; round < 5; round++) {
        const place = await seedLocked(`UC17 Two Admins ${round}`);
        const { id } = await sent(place);
        const [refusing, unlocking] = await Promise.all([
          reject(id, 'Chưa đạt'),
          setLocked(place, false),
        ]);
        expect(unlocking.status).toBe(200);
        const [{ status }] = await rows(
          'SELECT status FROM tb_location_unlock_request WHERE id = ?',
          [id],
        );
        expect([refusing.status, status]).toEqual(
          refusing.status === 200 ? [200, 'REJECTED'] : [409, 'APPROVED'],
        );
      }
    });
  });

  describe('US4 one video beside the images', () => {
    it('refuses media without an image or with two videos', async () => {
      const place = await seedPlace('UC17 Media');
      const image = { type: 'image', url: IMAGE };
      const video = { type: 'video', url: VIDEO };
      await edit(place, { media: [video] }).expect(400);
      await edit(place, { media: [image, video, video] }).expect(400);
      await edit(place, { media: [video, image] }).expect(200);
      expect((await mine(place)).media.map(({ type }) => type)).toEqual([
        'video',
        'image',
      ]);
    });

    it('never uses a video as the cover', async () => {
      const place = await seedPlace('UC17 Cover');
      const near = await seedPlace('UC17 Cover Near');
      const old = await seedPlace('UC17 Cover Old');
      await seedMedia(place, [
        ['VIDEO', VIDEO],
        ['video', VIDEO],
        ['IMAGE', IMAGE],
      ]);
      await seedMedia(old, [['VIDEO', VIDEO]]);
      type List = {
        data: { id: number; thumbnailMedia: { url: string } | null }[];
      };
      const cover = (list: List, id: number) =>
        list.data.find((row) => row.id === id)?.thumbnailMedia;
      const keyword = '?page=1&limit=50&keyword=UC17%20Cover';
      for (const list of [
        await get<List>('/locations?page=1&limit=50'),
        await get<List>(`/owner/location${keyword}`, ownerToken),
        await get<List>(`/admin/locations${keyword}`, adminToken),
      ]) {
        expect(cover(list, place)?.url).toBe(IMAGE);
        expect(cover(list, old)).toBeNull();
      }
      const related = await get<List>(`/locations/${near}/related`);
      const shown = related.data.find(({ id }) => id === place);
      expect(shown?.thumbnailMedia?.url).toBe(IMAGE);

      const start = new Date(Date.now() + 86_400_000);
      const end = new Date(start.getTime() + 10_800_000);
      await insert('INSERT INTO tb_booking SET ?', [
        {
          userId: customerId,
          locationId: place,
          bookingCode: 'UC17-COVER',
          bookingType: 'HOURLY',
          startDate: start,
          endDate: end,
          startTime: start,
          endTime: end,
          roomNumber: 1,
          status: 2,
          totalAmount: 600000,
          currency: 'vnd',
        },
      ]);
      const bookings = await http('get', '/booking/me', customerToken).expect(
        200,
      );
      expect(JSON.stringify(bookings.body)).toContain(IMAGE);
      expect(JSON.stringify(bookings.body)).not.toContain(VIDEO);

      // Old rows that break the rule only matter once media is sent again.
      await edit(place, { price: 900000 }).expect(200);
      expect((await mine(place)).media).toHaveLength(3);
    });
  });

  // Last on purpose: the app runs without the table for a moment.
  it('migrates down and up, also after stopping halfway', async () => {
    const locked = () =>
      rows('SELECT id FROM tb_location WHERE isLocked = 1 ORDER BY id');
    const before = await locked();
    await undoDownTo(ds, 'LocationUnlockRequest');
    await ds.undoLastMigration();
    expect(await rows("SHOW TABLES LIKE 'tb_location_unlock_request'")).toEqual(
      [],
    );
    expect(await rows("SHOW COLUMNS FROM tb_location LIKE 'lock%'")).toEqual(
      [],
    );
    await conn.query(
      'ALTER TABLE tb_location ADD COLUMN lockReason varchar(500) NULL',
    );
    await ds.runMigrations();
    expect(
      await rows("SHOW COLUMNS FROM tb_location LIKE 'lock%'"),
    ).toHaveLength(2);
    expect(await rows('SELECT * FROM tb_location_unlock_request')).toEqual([]);
    expect(await locked()).toEqual(before);
  });
});
