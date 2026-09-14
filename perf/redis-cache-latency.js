import http from 'k6/http';
import { check } from 'k6';

export const options = {
  vus: 20,
  duration: '1m',
};

export default function () {
  const baseUrl = __ENV.BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

  // Target cached KPI matrix route under /api/v1
  const res = http.get(`${baseUrl}/api/v1/kpi-matrix/cached`, {
    headers: {
      Authorization: `Bearer ${__ENV.TEST_TOKEN}`,
    },
  });

  check(res, {
    'cache read under 10ms': (r) => r.timings.duration < 10,
  });
}