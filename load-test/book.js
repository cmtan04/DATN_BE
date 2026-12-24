// k6: every virtual user sends one booking for the same place at the same moment.
import http from 'k6/http';
import { sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';

const data = JSON.parse(open(__ENV.DATA));
const vus = Number(__ENV.VUS);
const booked = new Counter('booked');
const refused = new Counter('refused');
const dropped = new Counter('dropped'); // never reached the server
const unexpected = new Counter('unexpected');
const wait = new Trend('wait'); // k6 counts a dropped request as 0 ms, so leave those out

http.setResponseCallback(http.expectedStatuses(201, 400));

export const options = {
  scenarios: {
    rush: {
      executor: 'per-vu-iterations',
      vus,
      iterations: 1,
      maxDuration: '50s',
    },
  },
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
};

export function setup() {
  return { at: Date.now() + 1500 };
}

export default function ({ at }) {
  const i = __VU - 1;
  sleep(Math.max(0, at - Date.now()) / 1000);
  const res = http.post(
    `${data.urls[i % data.urls.length]}/booking`,
    JSON.stringify(data.bodies[i % data.bodies.length]),
    {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${data.tokens[i]}`,
        'X-Forwarded-For': `10.1.${i >> 8}.${i & 255}`, // one client IP per user
      },
    },
  );
  if (res.status !== 0) wait.add(res.timings.duration);
  if (res.status === 201) booked.add(1);
  else if (res.status === 400 && res.body.includes('Phòng đã hết'))
    refused.add(1);
  else if (res.status === 0) dropped.add(1);
  else {
    unexpected.add(1);
    console.error(`${res.status} ${String(res.body).slice(0, 200)}`);
  }
}

export function handleSummary(summary) {
  return { [__ENV.OUT]: JSON.stringify(summary.metrics) };
}
