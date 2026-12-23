import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import * as dotenv from 'dotenv';
import {
  createConnection,
  type Connection,
  type RowDataPacket,
} from 'mysql2/promise';
import { DataSource } from 'typeorm';

const describeLive = process.env.LIVE_E2E === '1' ? describe : describe.skip;

describeLive('notification seed on live MySQL', () => {
  const schema = `noti_seed_e2e_${randomUUID().replaceAll('-', '')}`;
  let conn: Connection;
  let env: NodeJS.ProcessEnv;

  const run = (file: string, ...args: string[]) =>
    execFileSync(
      process.execPath,
      [
        '-r',
        'ts-node/register/transpile-only',
        '-r',
        'tsconfig-paths/register',
        `src/seed/${file}.ts`,
        ...args,
      ],
      { env, encoding: 'utf8' },
    );
  const rows = async (sql: string) =>
    (await conn.query<RowDataPacket[]>(sql))[0];
  const count = async (from: string) =>
    Number((await rows(`SELECT COUNT(*) AS n FROM ${from}`))[0].n);
  const booked = async () =>
    Number(
      (
        await rows('SELECT SUM(bookedCount) AS n FROM tb_location_availability')
      )[0].n,
    );

  beforeAll(async () => {
    dotenv.config({ quiet: true });
    const account = {
      host: '127.0.0.1',
      port: 3306,
      password: process.env.DB_PASSWORD ?? '',
    };
    const username = process.env.DB_USERNAME || 'root';
    conn = await createConnection({ ...account, user: username });
    await conn.query(`CREATE DATABASE ${schema}`);
    await conn.changeUser({ database: schema });
    env = {
      ...process.env,
      DB_HOST: account.host,
      DB_PORT: '3306',
      DB_USERNAME: username,
      DB_PASSWORD: account.password,
      DB_DATABASE: schema,
      DB_CA: '',
      DB_SSL: 'false',
      TYPEORM_SYNC: 'false',
    };
    const ds = await new DataSource({
      type: 'mysql',
      ...account,
      username,
      database: schema,
      migrations: ['dist/migrations/*.js'],
    }).initialize();
    await ds.runMigrations();
    await ds.destroy();
    run('seed');
    await conn.query(
      "INSERT INTO tb_notification (userId, title, message) VALUES (1, 'old', 'old')",
    );
  }, 90_000);

  afterAll(async () => {
    await conn?.query(`DROP DATABASE IF EXISTS ${schema}`);
    await conn?.end();
  });

  it('replaces old notices, points at real rows, and can be repeated and undone', async () => {
    const before = await booked();
    run('notifications');
    const first = await count('tb_notification');
    const taken = await booked();

    expect(await count("tb_notification WHERE title = 'old'")).toBe(0);
    expect(await count('tb_notification WHERE audience IS NULL')).toBe(0);
    // Every booking notice opens a booking of the person who gets it.
    expect(
      await count(`tb_notification n
        LEFT JOIN tb_booking b
          ON b.bookingCode = n.bookingCode AND b.userId = n.userId
        WHERE n.bookingCode IS NOT NULL AND b.id IS NULL`),
    ).toBe(0);
    expect(
      await count(`tb_notification n
        LEFT JOIN tb_location l ON l.id = n.locationId
        WHERE n.locationId IS NOT NULL AND l.id IS NULL`),
    ).toBe(0);
    // Only the result of an application opens a page of its own.
    expect(
      await rows(`SELECT DISTINCT type FROM tb_notification
        WHERE audience = 'client' AND bookingCode IS NULL
          AND locationId IS NULL`),
    ).toEqual([{ type: 'OWNER_APPLICATION_DECIDED' }]);
    expect(
      await count(`tb_notification n JOIN tb_user_default u ON u.id = n.userId
        WHERE n.audience = 'cms' AND u.userRole = 2`),
    ).toBe(0);

    run('notifications');
    expect(await count('tb_notification')).toBe(first);
    expect(await booked()).toBe(taken);

    run('notifications', '--undo');
    expect(await booked()).toBe(before);
    for (const table of [
      'tb_notification',
      'tb_booking',
      'tb_payment',
      'tb_refund_request',
      'tb_owner_payout',
      'tb_location_review',
      'tb_review_report',
      'tb_location_question',
    ])
      expect([table, await count(table)]).toEqual([table, 0]);

    // The shared clean-up still serves the demo bookings.
    run('demo');
    run('demo', '--undo');
    expect(await count('tb_booking')).toBe(0);
    expect(await booked()).toBe(before);
  }, 90_000);
});
