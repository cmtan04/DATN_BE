let codes = 0;
jest.mock('nanoid', () => ({
  customAlphabet: () => () => `UC15${String(++codes).padStart(6, '0')}`,
}));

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
import { BookingStatus } from '@/assets/enum/payment.enum';
import { MailService } from '@/services/mail.service';
import { NOTIFICATION_PUSH_REQUESTED } from '@/services/notification-writer.service';
import { undoDownTo } from './undo-down-to';

const OWNER_PHONE = '0987000001';
const GUEST_PHONE = '0987000002';

const describeLive = process.env.LIVE_E2E === '1' ? describe : describe.skip;

interface Question {
  id: number;
  content: string;
  answer: string | null;
  answeredAt: string | null;
  isMine?: boolean;
  isHidden?: boolean;
  locationName?: string;
  asker: Record<string, unknown>;
}
interface Page<T> {
  data: T[];
  meta: { total: number };
  unansweredCount?: number;
}
interface Guest {
  email: string | null;
  phoneNumber: string | null;
}

describeLive('015 host questions and gated contacts (live MySQL)', () => {
  const tag = randomUUID().replaceAll('-', '');
  const schema = `uc15_be_e2e_${tag}`;
  const password = `E2e-${randomUUID()}`;
  let conn: Connection;
  let ds: DataSource;
  let app: INestApplication;
  let adminToken = '';
  let ownerToken = '';
  let otherOwnerToken = '';
  let customerToken = '';
  let secondToken = '';
  let ownerId = 0;
  let otherOwnerId = 0;
  let customerId = 0;
  let secondId = 0;
  let customerEmail = '';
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
  /** A 3-hour stay that begins `hours` from now. */
  const seedBooking = (
    locationId: number,
    userId: number,
    status: BookingStatus,
    hours: number,
  ) => {
    const start = Date.now() + hours * 3_600_000;
    const code = `UC15-${String(++codes).padStart(6, '0')}`;
    return insert('INSERT INTO tb_booking SET ?', [
      {
        userId,
        locationId,
        bookingCode: code,
        bookingType: 'HOURLY',
        startDate: new Date(start),
        endDate: new Date(start + 3 * 3_600_000),
        startTime: new Date(start),
        endTime: new Date(start + 3 * 3_600_000),
        roomNumber: 1,
        status,
        totalAmount: 600000,
        currency: 'vnd',
      },
    ]).then((id) => ({ id, code }));
  };
  const ask = (locationId: number, content: string, token = customerToken) =>
    http('post', '/location-questions', token, { locationId, content });
  const asked = async (locationId: number, content: string, token?: string) =>
    (await ask(locationId, content, token).expect(201)).body as Question;
  const answer = (id: number, text: string, token = ownerToken) =>
    http('patch', `/owner/questions/${id}/answer`, token, { answer: text });
  const publicPage = (locationId: number, token?: string) =>
    get<Page<Question>>(`/location-questions/location/${locationId}`, token);
  const notices = (userId: number, type: string) =>
    rows('SELECT * FROM tb_notification WHERE userId = ? AND type = ?', [
      userId,
      type,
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
      const email = `e2e-uc15-${label}-${tag}@example.test`;
      const id = await insert(
        'INSERT INTO tb_user_default (email, password, userRole, status, isEmailVerified, userProfileId) VALUES (?, ?, ?, 0, 1, ?)',
        [email, hash, role, profile],
      );
      return { id, email };
    };
    const admin = await seedUser('admin', 0, '0987000000');
    const owner = await seedUser('owner', 1, OWNER_PHONE);
    const other = await seedUser('other', 1, '0987000003');
    const customer = await seedUser('customer', 2, GUEST_PHONE);
    const second = await seedUser('second', 2, '0987000004');
    ownerId = owner.id;
    otherOwnerId = other.id;
    customerId = customer.id;
    customerEmail = customer.email;
    secondId = second.id;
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
    customerToken = await signIn(customer.email, 'client');
    secondToken = await signIn(second.email, 'client');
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

  describe('US1 public questions', () => {
    it('shows a question to everyone once the owner has answered', async () => {
      const place = await seedPlace('UC15 Ask');
      const question = await asked(place, '  Có bếp không ạ?  ');
      expect(question).toEqual({
        id: question.id,
        content: 'Có bếp không ạ?',
        answer: null,
        answeredAt: null,
        createdAt: expect.any(String) as string,
        isMine: true,
        asker: { fullName: 'E2E customer', avatarUrl: null },
      });
      expect(await notices(ownerId, 'QUESTION_CREATED')).toHaveLength(1);
      expect((await publicPage(place)).data).toEqual([]);
      expect((await publicPage(place, secondToken)).data).toEqual([]);
      expect((await publicPage(place, customerToken)).data).toEqual([question]);

      const replied = (await answer(question.id, 'Có, đủ nồi.').expect(200))
        .body as Question;
      expect(replied).toMatchObject({
        id: question.id,
        answer: 'Có, đủ nồi.',
        locationName: 'UC15 Ask',
        isHidden: false,
      });
      const page = await publicPage(place);
      expect(page.meta).toEqual({
        page: 1,
        limit: 10,
        total: 1,
        totalPages: 1,
      });
      expect(page.data).toEqual([
        {
          ...question,
          answer: 'Có, đủ nồi.',
          answeredAt: replied.answeredAt,
          isMine: false,
        },
      ]);

      await answer(question.id, 'Có, đủ nồi và chảo.').expect(200);
      const edited = (await publicPage(place)).data[0];
      expect(edited.answer).toBe('Có, đủ nồi và chảo.');
      expect(edited.answeredAt).toBe(replied.answeredAt);
      expect(await notices(customerId, 'QUESTION_ANSWERED')).toHaveLength(1);
      expect(pushed.filter((id) => id === customerId)).toHaveLength(1);
      expect(pushed).not.toContain(ownerId);
    });

    it('refuses contact details, wrong lengths and wrong callers', async () => {
      const place = await seedPlace('UC15 Refuse');
      for (const [text, reason] of [
        ['Gọi em 0912 345 678', /số điện thoại/],
        ['Viết cho a@b.com', /email/],
        ['Xem zalo.me/091', /liên kết/],
      ] as const) {
        const res = await ask(place, text).expect(400);
        expect((res.body as { message: string }).message).toMatch(reason);
      }
      for (const content of ['', '   ', 'x'.repeat(501)])
        await ask(place, content).expect(400);
      const { id } = await asked(place, 'x'.repeat(500));
      await answer(id, 'Gọi 0912345678').expect(400);
      for (const text of [' ', 'x'.repeat(1001)])
        await answer(id, text).expect(400);
      await answer(id, 'Của người khác', otherOwnerToken).expect(403);
      await answer(id, 'Khách', customerToken).expect(403);
      await answer(999999, 'Không có').expect(404);
      await answer(id, 'y'.repeat(1000)).expect(200);

      await http('post', '/location-questions', undefined, {
        locationId: place,
        content: 'Chưa đăng nhập',
      }).expect(401);
      await ask(place, 'Tự hỏi', ownerToken).expect(403);
      await ask(place, 'Chủ cơ sở khác', otherOwnerToken).expect(201);
      await ask(999999, 'Không có').expect(404);
    });

    it('allows three waiting questions per place, also at once', async () => {
      const place = await seedPlace('UC15 Limit');
      const sent = await Promise.all(
        [1, 2, 3, 4, 5].map((n) => ask(place, `Câu ${n}?`)),
      );
      expect(sent.map((r) => r.status).sort()).toEqual([
        201, 201, 201, 409, 409,
      ]);
      await ask(place, 'Người khác hỏi', secondToken).expect(201);
      await ask(await seedPlace('UC15 Limit 2'), 'Nơi khác').expect(201);
      const first = sent.find((r) => r.status === 201)?.body as Question;
      await answer(first.id, 'Đã trả lời').expect(200);
      await ask(place, 'Giờ thì được').expect(201);
      await ask(place, 'Lại đủ ba').expect(409);
    });

    it('notifies once when two first answers arrive together', async () => {
      const place = await seedPlace('UC15 Twice');
      const { id } = await asked(place, 'Có wifi không?', secondToken);
      const before = pushed.filter((user) => user === secondId).length;
      const both = await Promise.all([answer(id, 'Có'), answer(id, 'Có nhé')]);
      expect(both.map((r) => r.status)).toEqual([200, 200]);
      expect(await notices(secondId, 'QUESTION_ANSWERED')).toHaveLength(1);
      expect(pushed.filter((user) => user === secondId)).toHaveLength(
        before + 1,
      );
    });

    it('closes with the place, but the owner can still answer', async () => {
      const place = await seedPlace('UC15 Closed');
      const { id } = await asked(place, 'Còn phòng không?', secondToken);
      for (const change of [
        { isActive: 0 },
        { isActive: 0, isLocked: 1 },
      ] as const) {
        await conn.query('UPDATE tb_location SET ? WHERE id = ?', [
          change,
          place,
        ]);
        await ask(place, 'Hỏi thêm').expect(404);
        await http('get', `/location-questions/location/${place}`).expect(404);
        await answer(id, 'Tạm nghỉ').expect(200);
      }
      await conn.query(
        'UPDATE tb_location SET isActive = 1, isLocked = 0, deletedAt = NOW() WHERE id = ?',
        [place],
      );
      await http('get', `/location-questions/location/${place}`).expect(404);
      await ask(place, 'Đã xóa').expect(404);
    });

    it('keeps answered questions of a deleted account', async () => {
      const place = await seedPlace('UC15 Gone');
      const profile = await insert(
        "INSERT INTO tb_user_profile (fullName, phoneNumber) VALUES ('E2E gone', '')",
      );
      const gone = await insert(
        'INSERT INTO tb_user_default (email, password, userRole, status, isEmailVerified, userProfileId, deletedAt) VALUES (?, ?, 2, 0, 1, ?, NOW())',
        [`e2e-uc15-gone-${tag}@example.test`, 'x', profile],
      );
      await insert(
        "INSERT INTO tb_location_question (locationId, userId, content, answer, answeredAt) VALUES (?, ?, 'Có sân không?', 'Có', NOW())",
        [place, gone],
      );
      expect((await publicPage(place)).data).toMatchObject([
        { content: 'Có sân không?', answer: 'Có', isMine: false },
      ]);
    });

    it('gives the owner a list of own questions with filters', async () => {
      const place = await seedPlace('UC15 Mine', { ownerId: otherOwnerId });
      const place2 = await seedPlace('UC15 Mine 2', { ownerId: otherOwnerId });
      const a = await asked(place, 'Câu A?');
      const b = await asked(place, 'Câu B?', secondToken);
      const c = await asked(place2, 'Câu C?');
      await answer(b.id, 'Trả lời B', otherOwnerToken).expect(200);
      const list = async (query: string) => {
        const page = await get<Page<Question>>(
          `/owner/questions?${query}`,
          otherOwnerToken,
        );
        expect(page.unansweredCount).toBe(2);
        return page.data.map((q) => q.id);
      };
      expect(await list('')).toEqual([c.id, b.id, a.id]);
      expect(await list('page=2&limit=2')).toEqual([a.id]);
      expect(await list('answered=true')).toEqual([b.id]);
      expect(await list('answered=false')).toEqual([c.id, a.id]);
      expect(await list(`locationId=${place}&answered=false`)).toEqual([a.id]);
      await http(
        'get',
        '/owner/questions?answered=maybe',
        otherOwnerToken,
      ).expect(400);
      await http('get', '/owner/questions', customerToken).expect(403);
    });
  });

  describe('US2 contacts', () => {
    const states: [string, BookingStatus, number, boolean][] = [
      ['paid, 73 hours left', BookingStatus.CONFIRMED, 73, false],
      ['paid, 71 hours left', BookingStatus.CONFIRMED, 71, true],
      ['paid, stay is over', BookingStatus.CONFIRMED, -5, false],
      ['checked in', BookingStatus.CHECKED_IN, -1, true],
      ['not paid', BookingStatus.PENDING_PAYMENT, 10, false],
      ['held', BookingStatus.CREATED, 10, false],
      ['cancelled', BookingStatus.CANCELLED, 10, false],
      ['completed', BookingStatus.COMPLETED, -5, false],
      ['no show', BookingStatus.NO_SHOW, -5, false],
    ];

    it.each(states)('booking that is %s', async (_, status, hours, open) => {
      const place = await seedPlace('UC15 Contact');
      const { code } = await seedBooking(place, customerId, status, hours);
      const seen = open
        ? { email: customerEmail, phoneNumber: GUEST_PHONE }
        : { email: null, phoneNumber: null };

      const list = await get<
        Page<{ guest: Guest; contactOpensAt: string | null }>
      >(`/owner/bookings?search=${code}`, ownerToken);
      expect(list.data).toHaveLength(1);
      const detail = await get<(typeof list.data)[0]>(
        `/owner/bookings/${code}`,
        ownerToken,
      );
      for (const row of [list.data[0], detail]) {
        expect(row.guest).toMatchObject({ ...seen, fullName: 'E2E customer' });
        const canOpen =
          open || (status === BookingStatus.CONFIRMED && hours > 0);
        expect(typeof row.contactOpensAt).toBe(canOpen ? 'string' : 'object');
      }

      const ticket = await http(
        'get',
        `/booking/${code}/ticket`,
        customerToken,
      );
      const hasTicket =
        status === BookingStatus.CONFIRMED ||
        status === BookingStatus.CHECKED_IN;
      expect(ticket.status).toBe(hasTicket ? 200 : 400);
      if (!hasTicket) return;
      const body = ticket.body as {
        owner: object;
        contactOpensAt: string;
        startTime: string;
      };
      expect(body.owner).toEqual({
        fullName: 'E2E owner',
        phoneNumber: open ? OWNER_PHONE : null,
      });
      expect(
        new Date(body.startTime).getTime() -
          new Date(body.contactOpensAt).getTime(),
      ).toBe(72 * 3_600_000);
    });

    it.each([
      ['the last night check-in within 72 hours', 0, true],
      ['the night after that', 1, false],
    ])('nightly stay on %s', async (_, extra, open) => {
      const DAY = 86_400_000;
      const twoPm = (day: number) => {
        const date = new Date(Date.now() + 7 * 3_600_000 + day * DAY)
          .toISOString()
          .slice(0, 10);
        return { date, at: new Date(`${date}T14:00:00+07:00`) };
      };
      const last = [2, 3].findLast(
        (day) => twoPm(day).at.getTime() - Date.now() < 72 * 3_600_000,
      )!;
      const start = twoPm(last + extra);
      const place = await seedPlace('UC15 Nightly');
      const { id, code } = await seedBooking(
        place,
        customerId,
        BookingStatus.CONFIRMED,
        0,
      );
      // Old nightly rows hold a start time that means nothing.
      await conn.query('UPDATE tb_booking SET ? WHERE id = ?', [
        {
          bookingType: 'NIGHTLY',
          startDate: start.date,
          endDate: twoPm(last + extra + 1).date,
          startTime: twoPm(open ? 9 : 0).at,
          endTime: null,
        },
        id,
      ]);
      const opensAt = new Date(start.at.getTime() - 3 * DAY).toISOString();
      const phone = open ? GUEST_PHONE : null;
      type Row = { guest: Guest; contactOpensAt: string };
      const { data } = await get<Page<Row>>(
        `/owner/bookings?search=${code}`,
        ownerToken,
      );
      const detail = await get<Row>(`/owner/bookings/${code}`, ownerToken);
      for (const row of [data[0], detail])
        expect(row).toMatchObject({
          guest: { phoneNumber: phone },
          contactOpensAt: opensAt,
        });
      expect(await get(`/booking/${code}/ticket`, customerToken)).toMatchObject(
        {
          owner: { phoneNumber: open ? OWNER_PHONE : null },
          contactOpensAt: opensAt,
        },
      );
    });

    it('never puts the phone of the owner on the public page', async () => {
      const place = await seedPlace('UC15 Page');
      for (const token of [undefined, customerToken, ownerToken]) {
        const res = await http('get', `/locations/${place}`, token).expect(200);
        expect(res.text).not.toContain(OWNER_PHONE);
        expect((res.body as { owner: object }).owner).toEqual({
          id: ownerId,
          fullName: 'E2E owner',
          avatarUrl: null,
        });
      }
    });

    it('says when a profile has no phone number', async () => {
      const place = await seedPlace('UC15 No phone', { ownerId: otherOwnerId });
      const { code } = await seedBooking(
        place,
        customerId,
        BookingStatus.CONFIRMED,
        5,
      );
      const phone = (value: string) =>
        conn.query(
          'UPDATE tb_user_profile SET phoneNumber = ? WHERE id = (SELECT userProfileId FROM tb_user_default WHERE id = ?)',
          [value, otherOwnerId],
        );
      await phone('');
      const ticket = await get<{ owner: object }>(
        `/booking/${code}/ticket`,
        customerToken,
      );
      expect(ticket.owner).toEqual({
        fullName: 'E2E other',
        phoneNumber: null,
      });
      await phone('0987000003');
    });

    it('opens customer lists only by an open booking with that owner', async () => {
      await conn.query('DELETE FROM tb_booking');
      const mine = await seedPlace('UC15 List mine');
      const theirs = await seedPlace('UC15 List theirs', {
        ownerId: otherOwnerId,
      });
      // Open for the other owner only.
      await seedBooking(theirs, customerId, BookingStatus.CONFIRMED, 10);
      await seedBooking(mine, customerId, BookingStatus.COMPLETED, -50);
      await seedBooking(mine, secondId, BookingStatus.CONFIRMED, 100);
      const contacts = async (token: string) => {
        const customers = await get<Page<Guest & { id: number }>>(
          '/owner/customers',
          token,
        );
        const report = await get<{
          recentCustomers: (Guest & { id: number })[];
        }>('/owner/reports/revenue', token);
        const pick = (list: (Guest & { id: number })[]) =>
          Object.fromEntries(list.map((c) => [c.id, [c.email, c.phoneNumber]]));
        expect(pick(report.recentCustomers)).toEqual(pick(customers.data));
        return pick(customers.data);
      };
      const closed = [null, null];
      const seen = [customerEmail, GUEST_PHONE];
      expect(await contacts(ownerToken)).toEqual({
        [customerId]: closed,
        [secondId]: closed,
      });
      expect(await contacts(otherOwnerToken)).toEqual({ [customerId]: seen });

      const { id } = await seedBooking(
        mine,
        customerId,
        BookingStatus.CONFIRMED,
        20,
      );
      expect(await contacts(ownerToken)).toEqual({
        [customerId]: seen,
        [secondId]: closed,
      });
      await conn.query('UPDATE tb_booking SET status = 3 WHERE id = ?', [id]);
      expect((await contacts(ownerToken))[customerId]).toEqual(closed);
      const csv = await http('get', '/owner/reports/export', ownerToken);
      expect(csv.status).toBe(200);
      expect(csv.text).not.toContain(GUEST_PHONE);
      expect(csv.text).not.toContain(customerEmail);

      // Searching must not tell whether a hidden contact matches.
      for (const search of [customerEmail, GUEST_PHONE, tag, '0987'])
        for (const path of ['/owner/bookings', '/owner/customers'])
          expect(
            (await get<Page<object>>(`${path}?search=${search}`, ownerToken))
              .data,
          ).toEqual([]);
      const byName = await get<Page<object>>(
        '/owner/customers?search=e2e customer',
        ownerToken,
      );
      expect(byName.data).toHaveLength(1);
      const admin = await http(
        'get',
        `/admin/bookings?search=${customerEmail}`,
        adminToken,
      ).expect(200);
      expect(admin.text).toContain(customerEmail);
    });
  });

  it('US3 lets the admin hide and show questions', async () => {
    const place = await seedPlace('UC15 Vi phạm');
    const { id } = await asked(place, 'Nội dung đáng ngờ 100%', secondToken);
    const waiting = await asked(place, 'Chưa ai trả lời', secondToken);
    await answer(id, 'Câu trả lời lạ').expect(200);
    const hide = (isHidden: unknown, token = adminToken, target = id) =>
      http('patch', `/admin/location-questions/${target}/visibility`, token, {
        isHidden,
      });
    const search = async (query: string) =>
      (
        await get<Page<Question>>(
          `/admin/location-questions?${query}`,
          adminToken,
        )
      ).data.map((q) => q.id);

    const { body } = await hide(true).expect(200);
    expect(body).toMatchObject({
      id,
      isHidden: true,
      answer: 'Câu trả lời lạ',
    });
    expect((await publicPage(place)).data).toEqual([]);
    expect(
      (await publicPage(place, secondToken)).data.map((q) => q.id),
    ).toEqual([waiting.id]);
    await answer(id, 'Sửa lại').expect(409);
    const owned = await get<Page<Question>>(
      `/owner/questions?locationId=${place}`,
      ownerToken,
    );
    expect(owned.data.find((q) => q.id === id)?.isHidden).toBe(true);

    for (const text of ['đang ngo', 'trả lời lạ', '100%'])
      expect(await search(`search=${encodeURIComponent(text)}`)).toEqual([id]);
    const name = `search=${encodeURIComponent('vi phạm')}`;
    expect(await search(name)).toEqual([waiting.id, id]);
    expect(await search(`${name}&isHidden=true`)).toEqual([id]);
    expect(await search(`${name}&isHidden=false`)).toEqual([waiting.id]);

    await hide(false).expect(200);
    expect((await publicPage(place)).data.map((q) => q.id)).toEqual([id]);
    await hide('no').expect(400);
    await hide(true, adminToken, 999999).expect(404);
    await hide(true, ownerToken).expect(403);
    await http('get', '/admin/location-questions', ownerToken).expect(403);

    // Hidden ones do not count towards the limit of three.
    await asked(place, 'Hai', secondToken);
    await asked(place, 'Ba', secondToken);
    await ask(place, 'Bốn', secondToken).expect(409);
    await hide(true, adminToken, waiting.id).expect(200);
    await ask(place, 'Bốn', secondToken).expect(201);
  });

  it('US3 loses neither an answer nor a hide that arrive together', async () => {
    const place = await seedPlace('UC15 Race');
    for (let round = 0; round < 5; round++) {
      const { id } = await asked(place, `Đua ${round}`);
      const [replied, hidden] = await Promise.all([
        answer(id, 'Kịp trả lời'),
        http(
          'patch',
          `/admin/location-questions/${id}/visibility`,
          adminToken,
          {
            isHidden: true,
          },
        ),
      ]);
      expect(hidden.status).toBe(200);
      const [row] = await rows(
        'SELECT answer, isHidden FROM tb_location_question WHERE id = ?',
        [id],
      );
      expect(row).toEqual({
        answer: replied.status === 200 ? 'Kịp trả lời' : null,
        isHidden: 1,
      });
      expect([200, 409]).toContain(replied.status);
    }
  });

  // Last on purpose: the app runs without the table for a moment.
  it('migrates down and up', async () => {
    await undoDownTo(ds, 'LocationQuestion');
    await ds.undoLastMigration();
    expect(await rows("SHOW TABLES LIKE 'tb_location_question'")).toEqual([]);
    await ds.runMigrations();
    expect(await rows('SELECT * FROM tb_location_question')).toEqual([]);
  });
});
