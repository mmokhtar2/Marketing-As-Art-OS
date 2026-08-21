import http from 'k6/http';
import { sleep, check } from 'k6';

const FRONTEND_URL = 'https://www.marketingasart.art';
const BACKEND_URL = 'https://marketing-as-art-backend.onrender.com';
const SUPABASE_URL = 'https://ftqbsvzwcwnvonyobgmn.supabase.co';

export const options = {
  stages: [
    { duration: '20s', target: 3 }, // Gentle warm-up
    { duration: '40s', target: 5 }, // Stable VUs
    { duration: '20s', target: 0 }, // Cool down
  ],
  thresholds: {
    // Separate threshold for API health vs static frontend execution
    'http_req_duration{type:api}': ['p(95)<1500'],
    'http_req_duration{type:frontend}': ['p(95)<5000'],
    http_req_failed: ['rate<0.05'],
  },
};

export default function () {
  // 1. Frontend Route Test (Tagged)
  const siteRes = http.get(FRONTEND_URL, {
    tags: { type: 'frontend' },
    timeout: '15s',
    headers: {
      'Accept-Encoding': 'gzip, deflate, br',
    },
  });

  check(siteRes, {
    'Frontend returns 200': (r) => r.status === 200,
  });

  // 2. FastAPI Health Check Test (Tagged)
  const backendRes = http.get(`${BACKEND_URL}/health`, {
    tags: { type: 'api' },
    timeout: '5s',
  });

  check(backendRes, {
    'Render Backend returns 200': (r) => r.status === 200,
  });

  // 3. Supabase Ping (Tagged)
  const supabaseRes = http.get(`${SUPABASE_URL}/rest/v1/`, {
    tags: { type: 'api' },
    timeout: '5s',
  });

  check(supabaseRes, {
    'Supabase REST accessible': (r) => r.status === 200 || r.status === 401,
  });

  // Pacing delay to mimic realistic user browsing intervals
  sleep(3);
}