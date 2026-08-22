// perf/campaign-creation.js
// Target: /api/campaigns/create batch generation (1/3/5/10 pieces)
// AI layer: GLM-4.7 / Nemotron-70B Quality Gate

import http from 'k6/http';
import { check } from 'k6';

const BACKEND_URL = __ENV.BACKEND_URL;
const TEST_TOKEN = __ENV.TEST_TOKEN;
const BRAND_ID = __ENV.BRAND_ID;

export const options = {
  vus: 10,
  duration: '3m',
};

export default function () {
  if (!BACKEND_URL || !TEST_TOKEN || !BRAND_ID) {
    throw new Error('Missing required env vars: BACKEND_URL, TEST_TOKEN, BRAND_ID.');
  }

  // Trim trailing slashes from backend URL
  const baseUrl = BACKEND_URL.replace(/\/+$/, '');

  for (const qty of [1, 3, 5, 10]) {
    const payload = JSON.stringify({
      title: 'Perf Test Campaign',
      platform: 'Instagram',
      goal: 'Brand Awareness',
      brief: 'k6 perf test brief',
      quantity: qty,
      brand_id: BRAND_ID,
      brandId: BRAND_ID,
    });

    const res = http.post(
      `${baseUrl}/api/campaigns/create`,
      payload,
      {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${TEST_TOKEN}`,
        },
        timeout: '60s',
      }
    );

    check(res, {
      [`qty=${qty} status 200 or 201`]: (r) => r.status === 200 || r.status === 201,
      [`qty=${qty} every variant has a Nemotron score`]: (r) => {
        try {
          const body = JSON.parse(r.body);
          const variants = Array.isArray(body) ? body : body.variants || [];
          return (
            variants.length > 0 &&
            variants.every((v) => {
              const score = v.nemotron_score ?? v.nemotronScore;
              return typeof score === 'number';
            })
          );
        } catch {
          return false;
        }
      },
      [`qty=${qty} no variant below 0.35 without regeneration flag (T-006)`]: (r) => {
        try {
          const body = JSON.parse(r.body);
          const variants = Array.isArray(body) ? body : body.variants || [];
          return variants.every((v) => {
            const score = v.nemotron_score ?? v.nemotronScore;
            return score >= 0.35 || v.regenerated === true;
          });
        } catch {
          return false;
        }
      },
    });
  }
}