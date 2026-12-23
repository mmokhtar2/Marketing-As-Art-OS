import { test, expect, type Page } from '@playwright/test';

/**
 * A failed visual scan must say so, be sent once, and leave Brand DNA generation working.
 * Backend mocked; the session is accepted by e2e/support/stub-supabase.mjs.
 */
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:54329';
const BACKEND = (process.env.NEXT_PUBLIC_BACKEND_URL || 'https://example.invalid').replace(/\/$/, '');
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
};

async function signIn(page: Page, baseURL: string) {
  const session = {
    access_token: 'e2e.stub.token',
    refresh_token: 'e2e-refresh',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 365,
    user: { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated' },
  };
  await page.context().addCookies([{
    name: `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`,
    value: `base64-${Buffer.from(JSON.stringify(session)).toString('base64url')}`,
    url: baseURL,
  }]);
}

test('a failed visual scan is explained once and DNA still generates', async ({ page, baseURL }) => {
  const calls = { vision: 0, analyze: [] as Record<string, unknown>[] };
  await signIn(page, baseURL!);
  await page.route(`${BACKEND}/**`, (route) => {
    const req = route.request();
    const reply = (status: number, body: unknown) =>
      route.fulfill({ status, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const path = new URL(req.url()).pathname;
    if (path === '/api/workspace/brand') {
      return reply(200, { name: '', industry: '', slogan: '', product_service: '', markets: [], competitors: [] });
    }
    if (path === '/api/brand/upload-logo') return reply(200, { logo_url: '/favicon.ico' });
    if (path === '/api/brand/vision') {
      calls.vision += 1;
      return reply(502, { detail: { error: 'vision_unavailable', message: 'x', correlation_id: 'abc123' } });
    }
    if (path === '/api/brand/analyze') {
      calls.analyze.push(req.postDataJSON());
      return reply(200, { brand_dna: { positioning_statement: 'Acme leads.' } });
    }
    return reply(200, {});
  });

  await page.goto('/brand-dna', { waitUntil: 'networkidle' });
  const png = await page.screenshot({ clip: { x: 0, y: 0, width: 50, height: 50 } });
  await page.locator('#dna-file').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: png });

  await expect(page.getByText('Visual scan unavailable, DNA still works')).toBeVisible();
  await expect(page.getByText('The AI image readers did not answer this time.')).toBeVisible();

  await page.locator('[name="brand_name"]').fill('Acme');
  await page.locator('[name="product_service"]').fill('Running shoes');
  await page.getByRole('button', { name: 'Generate Brand DNA' }).click();

  await expect(page.getByText('Saved to system')).toBeVisible();
  expect(calls.vision).toBe(1);
  expect(calls.analyze).toHaveLength(1);
  expect(calls.analyze[0].visual_analysis).toBeUndefined();
});
