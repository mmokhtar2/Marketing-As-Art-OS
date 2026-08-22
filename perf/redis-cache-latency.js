import http from 'k6/http';
import { check } from 'k6';

export const options = { vus: 20, duration: '1m' };

export default function () {
  const baseUrl = __ENV.BACKEND_URL || 'https://staging.marketingasart.art';
  const res = http.get(`${baseUrl}/api/kpi-matrix/cached`, {
    headers: { Authorization: `Bearer ${__ENV.TEST_TOKEN}` },
  });

  check(res, { 'cache read under 10ms': (r) => r.timings.duration < 10 });
}