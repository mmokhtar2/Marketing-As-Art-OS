// perf/strategy-generation.js
// Target: /strategy-engine full 90-day plan generation, ≤60s (architecture-facts.md §3, §12)
// AI layer: NVIDIA-hosted models (openai/gpt-oss-120b, nvidia/nemotron-3-super-120b-a12b)
//
// SECRETS: never hardcode. Pass at run time via k6 environment variables, e.g.:
//   k6 run --env BACKEND_URL=$env:BACKEND_URL --env TEST_TOKEN=$env:TEST_TOKEN --env BRAND_ID=$env:BRAND_ID perf/strategy-generation.js
// PowerShell (Windows 11) — load your rotated .env first, e.g. with a dotenv loader or manually:
//   $env:BACKEND_URL="https://marketing-as-art-backend.onrender.com"
//   $env:TEST_TOKEN="<a short-lived test-user session token, NOT a service-role key>"
//   $env:BRAND_ID="<a test brand id, not production BRAND_ID>"
//   k6 run perf/strategy-generation.js

import http from 'k6/http';
import { check } from 'k6';

const BACKEND_URL = __ENV.BACKEND_URL; // e.g. https://marketing-as-art-backend.onrender.com
const TEST_TOKEN = __ENV.TEST_TOKEN;   // Supabase session JWT for a TEST user — never the service-role key
const BRAND_ID = __ENV.BRAND_ID;       // a disposable test brand, never your production BRAND_ID

export const options = {
  vus: 5,
  duration: '2m',
  thresholds: {
    http_req_duration: ['p(95)<60000'], // T-004: full strategy must complete in ≤60s
  },
};

export default function () {
  if (!BACKEND_URL || !TEST_TOKEN || !BRAND_ID) {
    throw new Error('Missing required env vars: BACKEND_URL, TEST_TOKEN, BRAND_ID. See header comment.');
  }

  const res = http.post(
    `${BACKEND_URL}/api//v1/strategy/execute`, // confirm exact route against your backend — placeholder pending route confirmation
    JSON.stringify({ timeframe: '90d', brandId: BRAND_ID }),
    {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${TEST_TOKEN}`,
      },
      timeout: '65s',
    }
  );

  check(res, {
    'status is 200': (r) => r.status === 200,
    'completed under 60s (T-004)': (r) => r.timings.duration < 60000,
    'response has nemotron_score field (§07 quality gate)': (r) => {
      try {
        return JSON.parse(r.body).nemotron_score !== undefined;
      } catch {
        return false;
      }
    },
    'nemotron_score is 0-1 range': (r) => {
      try {
        const s = JSON.parse(r.body).nemotron_score;
        return s >= 0 && s <= 1;
      } catch {
        return false;
      }
    },
  });
}
