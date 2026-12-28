// Load test on a throwaway database and its own server. Needs MySQL, k6 and a build:
//   node load-test/run.cjs                     300 people, one room, three rounds, printed as a report
//   node load-test/run.cjs book|browse [dir]   the full runs, saved in dir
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

const TITLES = {
  'last-room': 'Tranh phòng cuối cùng, thuê theo giờ',
  'five-rooms-night': 'Tranh 5 phòng, thuê theo đêm',
  'hour-and-night': 'Tranh 3 phòng, thuê theo giờ xen theo đêm',
  'last-room-two-servers': 'Tranh phòng cuối cùng, chạy 2 Backend cùng lúc',
};
const ms = (n) => `${Math.round(n)} ms`;
const line = '='.repeat(78);
const table = (rows) => {
  const widths = rows[0].map((_, i) =>
    Math.max(...rows.map((r) => String(r[i]).length)),
  );
  const text = rows.map(
    (r) => '  ' + r.map((c, i) => String(c).padStart(widths[i])).join(' | '),
  );
  text.splice(1, 0, '  ' + widths.map((w) => '-'.repeat(w)).join('-+-'));
  return text.join('\n');
};

function report({ rounds, machine, mysql: version, at }) {
  const groups = Map.groupBy(rounds, (r) => `${r.name}-${r.vus}`);
  const sum = (key) => rounds.reduce((n, r) => n + r[key], 0);
  const over = rounds.filter((r) => r.overbooked).length;
  const wrong = rounds.filter((r) => !isRight(r)).length;
  const fast = rounds.filter((r) => r.avg < 500).length;
  const slowest = Math.max(...rounds.map((r) => r.avg));
  const details = [...groups.values()].map((group, i) => {
    const [{ name, vus, rooms }] = group;
    return `
  3.${i + 1}. ${TITLES[name]}: ${vus} người, ${rooms} phòng

${table([
  [
    'Vòng',
    'Đặt được',
    'Hết phòng',
    'Mất kết nối',
    'Đơn MySQL',
    'Phòng dùng',
    'Kết quả',
  ],
  ...group.map((r) => [
    r.round,
    r.booked,
    r.refused,
    r.dropped,
    r.stored,
    `${r.peak}/${rooms}`,
    isRight(r) ? 'ĐÚNG' : 'SAI',
  ]),
])}

  Thời gian chờ (ms)
${table([
  ['Vòng', 'Trung bình', 'Một nửa dưới', '95% dưới', '99% dưới', 'Lâu nhất'],
  ...group.map((r) => [
    r.round,
    ...[r.avg, r.p50, r.p95, r.p99, r.max].map(Math.round),
  ]),
])}

  Đơn đã lưu trong MySQL
${group
  .map(
    (r) =>
      `    Vòng ${r.round}: ` +
      r.orders.map((o) => `${o.code} (tài khoản ${o.account})`).join(', '),
  )
  .join('\n')}`;
  });
  return `
${line}
  BÁO CÁO THỬ NGHIỆM CHỐNG ĐẶT TRÙNG PHÒNG
  Thời điểm đo: ${new Date(at).toLocaleString('vi-VN')}
${line}

1. MỤC ĐÍCH
  Kiểm tra khi nhiều người đặt cùng một chỗ tại cùng một thời điểm, hệ thống
  có bán vượt số phòng hay không, và mỗi người phải chờ bao lâu.

2. MÔI TRƯỜNG VÀ CÁCH ĐO
  Máy đo     ${machine.cpu.trim()}, ${machine.threads} luồng, ${machine.ramGb} GB RAM
  Phần mềm   Node.js ${machine.node}, MySQL ${version}, k6
  Dữ liệu    Database tạm, ${USERS} tài khoản khách thử, không dùng dữ liệu thật

  Mỗi vòng gồm bốn bước:
    a. Tạo một địa điểm mới, chưa có ai đặt.
    b. k6 cho mọi người gửi yêu cầu đặt vào cùng một thời điểm.
    c. Đọc thẳng MySQL để đếm số đơn đã lưu.
    d. Tính số phòng bị chiếm nhiều nhất cùng lúc rồi so với số phòng thật có.

3. KẾT QUẢ TỪNG VÒNG
${details.join('\n')}

4. TỔNG HỢP
  Số vòng đo                 ${rounds.length}
  Tổng số yêu cầu đặt        ${sum('vus')}
  Đặt thành công             ${sum('booked')}
  Bị từ chối vì hết phòng    ${sum('refused')}
  Mất kết nối, không tạo đơn ${sum('dropped')}
  Lỗi ngoài dự kiến          ${sum('unexpected')}
  Số vòng bán vượt phòng     ${over}

5. ĐỐI CHIẾU VỚI YÊU CẦU
  NFR-01  Không đặt trùng khi có từ 100 yêu cầu cùng lúc
          ${wrong ? `KHÔNG ĐẠT: ${wrong}/${rounds.length} vòng có kết quả sai` : `ĐẠT: ${rounds.length}/${rounds.length} vòng không bán vượt phòng, số đơn khớp với MySQL`}
  NFR-02  Thời gian phản hồi trung bình dưới 500 ms
          ${fast === rounds.length ? 'ĐẠT trong lần đo này' : 'CHƯA ĐẠT Ở MỌI VÒNG'}: ${fast}/${rounds.length} vòng dưới 500 ms, vòng chậm nhất ${ms(slowest)}

6. KẾT LUẬN
  ${
    wrong
      ? 'Có vòng cho kết quả sai, cần xem lại các vòng ghi SAI ở mục 3.'
      : `Trong ${rounds.length} vòng với ${sum('vus')} yêu cầu, hệ thống không bán vượt phòng lần nào.`
  }
  Thời gian chờ phụ thuộc vào máy lúc đo nên mỗi lần chạy có thể khác nhau.
${line}
`;
}

async function main() {
  if (mode !== 'browse')
    console.log(`Đang tạo database tạm và ${USERS} tài khoản thử...`);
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
            'SELECT b.*, u.email FROM tb_booking b JOIN tb_user_default u ON u.id = b.userId WHERE b.locationId = ? ORDER BY b.id',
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
            ...times(m.wait),
            orders: stored.map((b) => ({
              code: b.bookingCode,
              account: b.email.split('-')[2].replace('guest', 'số '),
            })),
          };
          result.rounds.push(row);
          console.log(
            `Đo xong ${result.rounds.length}/${cases.length * ROUNDS}: ${TITLES[name]}, ${vus} người, vòng ${r}: ${isRight(row) ? 'ĐÚNG' : 'SAI'}`,
          );
          // Everyone may hold three unpaid bookings, so end these holds.
          await db.query(
            'UPDATE tb_booking SET status = 3 WHERE locationId = ?',
            [locationId],
          );
        }
      if (!result.rounds.every(isRight)) process.exitCode = 1;
    }
    result.machine = {
      cpu: os.cpus()[0].model,
      threads: os.cpus().length,
      ramGb: Math.round(os.totalmem() / 2 ** 30),
      node: process.version,
    };
    result.mysql = (await db.query('SELECT VERSION() v'))[0][0].v;
    const text = mode === 'browse' ? '' : report(result);
    if (text) console.log(text);
    if (outDir) {
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(
        path.join(outDir, `${mode}.json`),
        JSON.stringify(result, null, 2),
      );
      if (text) fs.writeFileSync(path.join(outDir, `${mode}.txt`), text);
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
    if (mode !== 'browse')
      console.log('  Đã xóa database tạm. Dữ liệu thật không bị đụng tới.\n');
    await db.end();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
