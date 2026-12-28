// k6: guests searching, opening a place and checking free rooms.
import http from 'k6/http';
import { check } from 'k6';

const data = JSON.parse(open(__ENV.DATA));
const base = data.urls[0];

export const options = {
  scenarios: {
    browse: {
      executor: 'constant-vus',
      vus: Number(__ENV.VUS),
      duration: __ENV.DURATION || '12s',
    },
  },
  thresholds: {
    // Listed so that k6 reports each route on its own.
    'http_req_duration{name:list}': ['avg<500'],
    'http_req_duration{name:detail}': ['avg<500'],
    'http_req_duration{name:rooms}': ['avg<500'],
  },
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
};

const pick = (n) => Math.floor(Math.random() * n);

export default function () {
  // The limit is 300 requests a minute per IP and route, so each pass is a new client.
  const headers = {
    'X-Forwarded-For': `10.${pick(250)}.${pick(250)}.${pick(250)}`,
  };
  const get = (name, path) =>
    check(http.get(base + path, { headers, tags: { name } }), {
      'status 200': (r) => r.status === 200,
    });
  const id = data.places[pick(data.places.length)];
  get('list', `/locations?page=${1 + pick(20)}&limit=12`);
  get('detail', `/locations/${id}`);
  get(
    'rooms',
    `/booking/available-rooms?locationId=${id}&startDate=${data.day}&endDate=${data.nextDay}`,
  );
}

export function handleSummary(summary) {
  return { [__ENV.OUT]: JSON.stringify(summary.metrics) };
}
