// Load test on a throwaway database and its own server. Needs MySQL, k6 and a build:
//   node load-test/run.cjs                     300 people, one room, three rounds, explained
//   node load-test/run.cjs book|browse [dir]   the full runs, saved as JSON in dir
// Set K6 or ENV_FILE when k6 is not on the PATH or .env is somewhere else.
const { spawn, spawnSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const bcrypt = require('bcrypt');
const dotenv = require('dotenv');
const mysql = require('mysql2/promise');

const [mode = 'demo', outDir] = process.argv.slice(2);
const root = path.resolve(__dirname, '..');
const k6 = process.env.K6 ?? 'k6';
const envFile = process.env.ENV_FILE ?? path.join(root, '.env');
const stop = (reason) => {
  console.error(reason);
  process.exit(1);
};
if (!['demo', 'book', 'browse'].includes(mode))
  stop(`Không có kiểu đo "${mode}". Dùng: demo, book, browse`);
if (spawnSync(k6, ['version']).error)
  stop('Không tìm thấy k6. Cài: winget install k6 --source winget');
if (!fs.existsSync(path.join(root, 'dist', 'main.js')))
  stop('Chưa có bản build. Chạy: npm run build');
const login = dotenv.parse(fs.readFileSync(envFile));
const tag = randomUUID().slice(0, 8);
const schema = `load_test_${tag}`;
const USERS = 300;
const PLACES = 500;
const HOUR = 3_600_000;
const servers = [];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'load-test-'));

const env = {
  ...process.env,
  NODE_ENV: 'production',
  DB_HOST: '127.0.0.1',
  DB_PORT: '3306',
  DB_USERNAME: login.DB_USERNAME,
  DB_PASSWORD: login.DB_PASSWORD,
  DB_DATABASE: schema,
  DB_CA: '',
  DB_SSL: 'false',
  TYPEORM_SYNC: 'false',
  TYPEORM_LOGGING: 'false',
  JWT_ACCESS_SECRET: randomUUID(),
  JWT_REFRESH_SECRET: randomUUID(),
  QR_TICKET_SECRET: randomUUID(),
  // Dummy keys: nothing here may reach payOS, mail, Firebase or Cloudinary.
  PAYOS_CLIENT_ID: 'load-test',
  PAYOS_API_KEY: 'load-test',
  PAYOS_CHECKSUM_KEY: 'load-test',
  PAYOS_PAYOUT_CLIENT_ID: '',
  PAYOS_PAYOUT_API_KEY: '',
  PAYOS_PAYOUT_CHECKSUM_KEY: '',
  NODEMAILER_USER: '',
  NODEMAILER_PASS: '',
  CLOUDINARY_CLOUD_NAME: 'load-test',
  CLOUDINARY_API_KEY: 'load-test',
  CLOUDINARY_API_SECRET: 'load-test',
  UC02_FCM_ENABLED: 'false',
};

async function serve(port) {
  const log = fs.openSync(path.join(tmp, `server-${port}.log`), 'w');
  const child = spawn(process.execPath, ['dist/main'], {
    cwd: root,
    env: { ...env, PORT: String(port) },
    stdio: ['ignore', log, log],
  });
  servers.push(child);
  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) break;
    if (
      await fetch(`${url}/auth/health`).then(
        (r) => r.ok,
        () => false,
      )
    )
      return url;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(
    fs.readFileSync(path.join(tmp, `server-${port}.log`), 'utf8').slice(-2000),
  );
}

function runK6(script, vus, data) {
  const file = path.join(tmp, 'data.json');
  const out = path.join(tmp, 'out.json');
  fs.writeFileSync(file, JSON.stringify(data));
  const run = spawnSync(
    k6,
    ['run', '--quiet', '--no-usage-report', path.join(__dirname, script)],
    {
      env: { ...process.env, DATA: file, OUT: out, VUS: String(vus) },
      encoding: 'utf8',
    },
  );
  if (run.status !== 0 && run.status !== 99)
    throw new Error(run.stderr || run.stdout);
  const errors = run.stderr
    .split('\n')
    .filter((l) => l.includes('level=error'));
  if (errors.length) console.error(errors.slice(0, 5).join('\n'));
  return JSON.parse(fs.readFileSync(out, 'utf8'));
}

const round = (n) => Math.round(n * 10) / 10;
const times = (m) => ({
  avg: round(m.values.avg),
  p50: round(m.values.med),
  p95: round(m.values['p(95)']),
  p99: round(m.values['p(99)']),
  max: round(m.values.max),
});

const isRight = (r) => !r.overbooked && !r.unexpected && r.stored === r.booked;

function explainRound(r) {
  const reached = r.vus - r.dropped;
  const average = Math.round((r.avg * r.vus) / reached); // k6 counts a dropped one as 0 ms
  console.log(`
  VÒNG ${r.round}
    Bấm đặt cùng lúc    ${r.vus} người, tranh nhau ${r.rooms} phòng
    Đặt được            ${r.booked} người
    Bị báo hết phòng    ${r.refused} người
    Không kết nối được  ${r.dropped} người (không tạo đơn)
    Đơn lưu trong MySQL ${r.stored} đơn
    Thời gian chờ       trung bình ${average} ms, lâu nhất ${Math.round(r.max)} ms
    => ${isRight(r) ? 'ĐÚNG: không bán vượt phòng' : 'SAI: cần xem lại vòng này'}`);
}

async function main() {
  if (mode === 'demo')
    console.log(`
  ĐO CHỐNG ĐẶT TRÙNG
  300 người cùng bấm đặt 1 phòng, cùng khung giờ. Lặp lại 3 vòng.

  Đang chuẩn bị database tạm và 300 tài khoản thử, chờ vài giây...`);
  const db = await mysql.createConnection({
    host: '127.0.0.1',
    user: login.DB_USERNAME,
    password: login.DB_PASSWORD,
    timezone: 'Z',
  });
  const result = { mode, at: new Date().toISOString() };
  try {
    await db.query(
      `CREATE DATABASE ${schema} CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
    );
    await db.changeUser({ database: schema });
    const migrated = spawnSync(process.execPath, ['docker/migrate.cjs'], {
      cwd: root,
      env,
      encoding: 'utf8',
    });
    if (migrated.status !== 0) throw new Error(migrated.stderr);

    const insert = async (table, row) =>
      (await db.query(`INSERT INTO ${table} SET ?`, [row]))[0].insertId;
    const password = randomUUID();
    const hash = await bcrypt.hash(password, 4);
    const user = async (label, userRole) => {
      const userProfileId = await insert('tb_user_profile', {
        fullName: label,
        phoneNumber: '0900000000',
      });
      const email = `e2e-load-${label}-${tag}@example.test`;
      const id = await insert('tb_user_default', {
        email,
        password: hash,
        userRole,
        status: 0,
        isEmailVerified: 1,
        userProfileId,
      });
      return { id, email };
    };
    const ownerId = (await user('owner', 1)).id;
    const locationTypeId = await insert('tb_location_type', {
      name: 'Phòng',
      typeUnit: 'phòng',
      code: 'ROOM',
    });
    let n = 0;
    const place = async (quantity) =>
      insert('tb_location', {
        name: `Địa điểm ${++n}`,
        price: 1000000,
        priceUnit: 'đêm',
        hourlyPrice: 200000,
        nightlyPrice: 1000000,
        minHours: 1,
        bufferMinutes: 30,
        area: 40,
        maxGuestCount: 4,
        quantity,
        isActive: 1,
        isLocked: 0,
        ownerId,
        locationTypeId,
        locationAddressId: await insert('tb_location_address', {
          fullAddress: `${n} Test`,
          normalFullAddress: `${n} test`,
          province: 'Hà Nội',
          district: 'Tây Hồ',
          country: 'Việt Nam',
          lat: 21 + n / 10000,
          lng: 105.8,
        }),
      });
    const day = (offset) =>
      new Date(Date.now() + offset * 24 * HOUR).toISOString().slice(0, 10);

    if (mode === 'browse') {
      const places = [];
      for (let i = 0; i < PLACES; i++) places.push(await place(3));
      const urls = [await serve(8098)];
      const data = { urls, places, day: day(10), nextDay: day(11) };
      runK6('browse.js', 10, data); // warm-up, not recorded
      result.levels = [];
      for (const vus of (process.env.LEVELS ?? '10,50,100,200')
        .split(',')
        .map(Number)) {
        const m = runK6('browse.js', vus, data);
        const row = {
          vus,
          requests: m.http_reqs.values.count,
          rps: round(m.http_reqs.values.rate),
          errorRate: m.http_req_failed.values.rate,
          all: times(m.http_req_duration),
          list: times(m['http_req_duration{name:list}']),
          detail: times(m['http_req_duration{name:detail}']),
          rooms: times(m['http_req_duration{name:rooms}']),
        };
        result.levels.push(row);
        console.log(JSON.stringify(row));
      }
    } else {
      const people = [];
      for (let i = 0; i < USERS; i++) people.push(await user(`guest${i}`, 2));
      const urls = [await serve(8098)];
      if (mode === 'book') urls.push(await serve(8099));
      const tokens = [];
      for (let i = 0; i < USERS; i += 20)
        tokens.push(
          ...(await Promise.all(
            people.slice(i, i + 20).map(async ({ email }, j) => {
              const res = await fetch(`${urls[0]}/auth/sign-in`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'X-Forwarded-For': `10.2.${i >> 8}.${(i + j) & 255}`,
                },
                body: JSON.stringify({ email, password, audience: 'client' }),
              });
              if (!res.ok)
                throw new Error(`sign-in ${res.status} ${await res.text()}`);
              return (await res.json()).accessToken;
            }),
          )),
        );
      const night = {
        bookingType: 'NIGHTLY',
        startDate: day(10),
        endDate: day(11),
      };
      const at = (h, hours) => {
        const start = Date.parse(`${day(10)}T00:00:00+07:00`) + h * HOUR;
        return {
          bookingType: 'HOURLY',
          startTime: new Date(start).toISOString(),
          endTime: new Date(start + hours * HOUR).toISOString(),
        };
      };
      // [name, rooms, users, bookings asked for, servers]
      const cases = [
        ['last-room', 1, 100, [at(9, 2)], 1],
        ['last-room', 1, 200, [at(9, 2)], 1],
        ['last-room', 1, 300, [at(9, 2)], 1],
        ['five-rooms-night', 5, 300, [night], 1],
        ['hour-and-night', 3, 300, [night, at(15, 3), at(20, 2), at(9, 2)], 1],
        ['last-room-two-servers', 1, 300, [at(9, 2)], 2],
      ];
      if (mode === 'demo') cases.splice(0, cases.length, cases[2]);
      const ROUNDS = 3;
      result.rounds = [];
      for (const [name, rooms, vus, asked, count] of cases)
        for (let r = 1; r <= ROUNDS; r++) {
          const locationId = await place(rooms);
          const m = runK6('book.js', vus, {
            urls: urls.slice(0, count),
            tokens,
            bodies: asked.map((b) => ({ ...b, locationId, roomNumber: 1 })),
          });
          const [stored] = await db.query(
            'SELECT bookingType, startTime, endTime, startDate, endDate, roomNumber FROM tb_booking WHERE locationId = ?',
            [locationId],
          );
          // Counted here from the stored rows, not with the server's own code.
          const span = (b) =>
            b.bookingType === 'HOURLY'
              ? [+new Date(b.startTime), +new Date(b.endTime) + HOUR / 2]
              : [
                  Date.parse(`${day(10)}T14:00:00+07:00`),
                  Date.parse(`${day(11)}T12:00:00+07:00`) + HOUR / 2,
                ];
          const spans = stored.map(span);
          const peak = Math.max(
            0,
            ...spans.map(
              ([s]) => spans.filter(([a, b]) => a <= s && s < b).length,
            ),
          );
          const row = {
            name,
            rooms,
            vus,
            servers: count,
            round: r,
            booked: m.booked?.values.count ?? 0,
            refused: m.refused?.values.count ?? 0,
            dropped: m.dropped?.values.count ?? 0,
            unexpected: m.unexpected?.values.count ?? 0,
            stored: stored.length,
            peak,
            overbooked: peak > rooms,
            ...times(m.http_req_duration),
          };
          result.rounds.push(row);
          if (mode === 'demo') explainRound(row);
          else console.log(JSON.stringify(row));
          // Everyone may hold three unpaid bookings, so end these holds.
          await db.query(
            'UPDATE tb_booking SET status = 3 WHERE locationId = ?',
            [locationId],
          );
        }
      const right = result.rounds.filter(isRight).length;
      if (mode === 'demo')
        console.log(`
  KẾT LUẬN: ${right}/${ROUNDS} vòng đúng. ${
    right === ROUNDS
      ? 'Vòng nào cũng không có phòng bị đặt trùng.'
      : 'CÓ VÒNG SAI, xem lại ở trên.'
  }
`);
      if (right < result.rounds.length) process.exitCode = 1;
    }
    result.machine = {
      cpu: os.cpus()[0].model,
      threads: os.cpus().length,
      ramGb: Math.round(os.totalmem() / 2 ** 30),
      node: process.version,
    };
    result.mysql = (await db.query('SELECT VERSION() v'))[0][0].v;
    if (outDir) {
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(
        path.join(outDir, `${mode}.json`),
        JSON.stringify(result, null, 2),
      );
    }
  } finally {
    await Promise.all(
      servers.map(
        (s) =>
          s.exitCode !== null ||
          new Promise((r) => (s.once('exit', r), s.kill())),
      ),
    );
    await db.query(`DROP DATABASE IF EXISTS ${schema}`);
    if (mode === 'demo')
      console.log('  Đã xóa database tạm. Dữ liệu thật không bị đụng tới.\n');
    await db.end();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
