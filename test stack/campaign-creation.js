// perf/campaign-creation.js
// Target: /campaigns batch generation (1/3/5/10 pieces), "launch-ready in seconds"
// AI layer: z-ai/glm4.7 (bilingual), nvidia/llama-3.1-nemotron-70b-reward (quality gate)
//
// Run:
//   k6 run --env BACKEND_URL=$env:BACKEND_URL --env TEST_TOKEN=$env:TEST_TOKEN --env BRAND_ID=$env:BRAND_ID perf/campaign-creation.js

import http from 'k6/http';
import { check } from 'k6';

const BACKEND_URL = __ENV.BACKEND_URL;
const TEST_TOKEN = __ENV.TEST_TOKEN;
const BRAND_ID = __ENV.BRAND_ID;

export const options = {
  vus: 10,
  duration: '3m',
  // No numeric ceiling defined by the architecture for this endpoint —
  // PERFORMANCE TARGET REQUIRED (see ops-quality-plans.md §1). Track p95
  // and bring the number back to the team as a proposed SLA rather than
  // asserting a ceiling that isn't confirmed.
};

export default function () {
  if (!BACKEND_URL || !TEST_TOKEN || !BRAND_ID) {
    throw new Error('Missing required env vars: BACKEND_URL, TEST_TOKEN, BRAND_ID.');
  }

  for (const qty of [1, 3, 5, 10]) {
    const res = http.post(
      `${BACKEND_URL}/api/v1/campaigns/generate`, // confirm exact route against your backend
      JSON.stringify({ quantity: qty, brief: 'k6 perf test brief', brandId: BRAND_ID }),
      {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${TEST_TOKEN}`,
        },
      }
    );

    check(res, {
      [`qty=${qty} status 200`]: (r) => r.status === 200,
      [`qty=${qty} every variant has a Nemotron score`]: (r) => {
        try {
          const body = JSON.parse(r.body);
          const variants = Array.isArray(body) ? body : body.variants || [];
          return variants.length > 0 && variants.every((v) => typeof v.nemotron_score === 'number');
        } catch {
          return false;
        }
      },
      [`qty=${qty} no variant below 0.35 without regeneration flag (T-006)`]: (r) => {
        try {
          const body = JSON.parse(r.body);
          const variants = Array.isArray(body) ? body : body.variants || [];
          return variants.every((v) => v.nemotron_score >= 0.35 || v.regenerated === true);
        } catch {
          return false;
        }
      },
    });
  }
}
