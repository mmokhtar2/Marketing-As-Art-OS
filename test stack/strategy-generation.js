// perf/strategy-generation.js
// Target: Strategy Engine full plan generation, ≤60s

import http from 'k6/http';
import { check } from 'k6';

const BACKEND_URL = __ENV.BACKEND_URL;
const TEST_TOKEN = __ENV.TEST_TOKEN;
const BRAND_ID = __ENV.BRAND_ID;

export const options = {
  vus: 5,
  duration: '2m',
  thresholds: {
    http_req_duration: ['p(95)<60000'], // T-004: full strategy must complete in ≤60s
  },
};

export default function () {
  if (!BACKEND_URL || !TEST_TOKEN || !BRAND_ID) {
    throw new Error('Missing required env vars: BACKEND_URL, TEST_TOKEN, BRAND_ID.');
  }

  // Route path matched directly from FastAPI OpenAPI schema
  const url = `${BACKEND_URL.replace(/\/+$/, '')}/api/strategy/generate`;

  const payload = JSON.stringify({
    brand_id: BRAND_ID,
    brandId: BRAND_ID,
    timeframe: '90d',
  });

  const params = {
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${TEST_TOKEN}`,
    },
    timeout: '65s',
  };

  const res = http.post(url, payload, params);

  check(res, {
    'status is 200': (r) => r.status === 200,
    'completed under 60s (T-004)': (r) => r.timings.duration < 60000,
    'response has nemotron_score field (§07 quality gate)': (r) => {
      try {
        const body = JSON.parse(r.body);
        return body.nemotron_score !== undefined || body.nemotronScore !== undefined;
      } catch {
        return false;
      }
    },
    'nemotron_score is 0-1 range': (r) => {
      try {
        const body = JSON.parse(r.body);
        const s = body.nemotron_score ?? body.nemotronScore;
        return typeof s === 'number' && s >= 0 && s <= 1;
      } catch {
        return false;
      }
    },
  });
}