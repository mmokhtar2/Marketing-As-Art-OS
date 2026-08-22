import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  vus: 1,
  iterations: 1,
};

export default function () {
  const baseUrl = __ENV.BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';
  
  const payload = JSON.stringify({
    timeframe: '90d',
    brand_id: __ENV.TEST_BRAND_ID || 'd94d3e30-8142-457a-8ffe-9a39ec6b863d',
  });

  const params = {
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${__ENV.TEST_TOKEN}`,
    },
  };

  const res = http.post(`${baseUrl}/api/v1/strategy/execute`, payload, params);

  // Debug output
  console.log('--- K6 DEBUG START ---');
  console.log('STATUS:', res.status);
  console.log('HEADERS:', JSON.stringify(res.headers));
  console.log('BODY:', res.body);
  console.log('--- K6 DEBUG END ---');

  sleep(1);
}