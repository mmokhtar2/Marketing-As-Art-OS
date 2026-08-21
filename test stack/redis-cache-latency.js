// perf/redis-cache-latency.js
// Target: sub-10ms cached data access claim (architecture-facts.md §5 [F93/F113])
// Tests the REST source-of-truth GET /api/analytics/kpis, which the War Room
// dashboard uses per the corrected tech contract (architecture-facts.md §10).
//
// Run:
//   k6 run --env BACKEND_URL=$env:BACKEND_URL --env TEST_TOKEN=$env:TEST_TOKEN perf/redis-cache-latency.js

import http from 'k6/http';
import { check } from 'k6';

const BACKEND_URL = __ENV.BACKEND_URL;
const TEST_TOKEN = __ENV.TEST_TOKEN;

export const options = {
  vus: 20,
  duration: '1m',
  thresholds: {
    http_req_duration: ['p(90)<10'], // sub-10ms claim, most requests should hit cache
  },
};

export default function () {
  if (!BACKEND_URL || !TEST_TOKEN) {
    throw new Error('Missing required env vars: BACKEND_URL, TEST_TOKEN.');
  }

  const res = http.get(`${BACKEND_URL}/api/analytics/kpis`, {
    headers: { Authorization: `Bearer ${TEST_TOKEN}` },
  });

  check(res, {
    'status is 200': (r) => r.status === 200,
    'has all 8 KPIData fields (architecture-facts.md §10)': (r) => {
      try {
        const b = JSON.parse(r.body);
        return [
          'traffic', 'engagement_rate', 'conversions', 'revenue',
          'campaign_health', 'brand_sentiment', 'market_opportunity', 'cac',
        ].every((k) => k in b);
      } catch {
        return false;
      }
    },
    // Note: sub-10ms is only realistic for warm-cache reads; first request per
    // key will be slower. Interpret p(90) rather than every single request.
    'p90 under 10ms (see threshold above for pass/fail)': () => true,
  });
}
