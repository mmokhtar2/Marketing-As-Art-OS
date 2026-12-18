import { test, expect, type Page } from '@playwright/test';

/**
 * #123: archiving or deleting a landing page used to do nothing visible when the
 * backend refused. The failure must be shown to the user.
 *
 * The app is built against e2e/support/stub-supabase.mjs (see playwright.config.ts),
 * so a session cookie is enough to get past the sign-in middleware. The backend is
 * mocked per test; nothing here talks to a real service.
 */
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:54329';
const BACKEND = (process.env.NEXT_PUBLIC_BACKEND_URL || 'https://example.invalid').replace(/\/$/, '');

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
};

const PAGE_ROW = {
  id: 'lp-1',
  brand_name: 'Acme',
  campaign_name: 'Spring Launch',
  language: 'en',
  page_type: 'lead_capture',
  status: 'draft',
  leads_count: 0,
  conversion_rate: 0,
  created_at: '2026-12-01T00:00:00Z',
};

async function signIn(page: Page, baseURL: string) {
  const ref = new URL(SUPABASE_URL).hostname.split('.')[0];
  const session = {
    access_token: 'e2e.stub.token',
    refresh_token: 'e2e-refresh',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 365,
    user: { id: '00000000-0000-4000-8000-000000000001', email: 'e2e@example.test', aud: 'authenticated' },
  };
  await page.context().addCookies([
    {
      name: `sb-${ref}-auth-token`,
      value: `base64-${Buffer.from(JSON.stringify(session)).toString('base64url')}`,
      url: baseURL,
    },
  ]);
}

/** Mock the backend: one draft page; DELETE answers with `deleteStatus`. */
async function mockBackend(page: Page, deleteStatus: number) {
  const calls = { deletes: [] as string[] };
  let deleted = false;
  const json = (status: number, body: unknown) => ({ status, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(body) });

  // Catch-all first (later routes win): anything the layout fires that this test does not care about.
  await page.route(`${BACKEND}/**`, (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    return route.fulfill(json(200, {}));
  });
  await page.route(`${BACKEND}/api/brands*`, (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: CORS })
      : route.fulfill(json(200, { brands: [{ id: 'brand-1', name: 'Acme' }] })),
  );
  await page.route(`${BACKEND}/api/zone/landing-pages**`, (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (req.method() === 'DELETE') {
      calls.deletes.push(req.url());
      if (deleteStatus >= 200 && deleteStatus < 300) deleted = true;
      return route.fulfill(json(deleteStatus, deleteStatus < 300 ? { ok: true } : { detail: 'internal error' }));
    }
    return route.fulfill(json(200, { pages: deleted ? [] : [PAGE_ROW] }));
  });
  return calls;
}

test.describe('landing pages: archive failures are visible (#123)', () => {
  test('a failing DELETE shows an error message and does not claim success', async ({ page, baseURL }) => {
    page.on('dialog', (d) => void d.accept()); // the confirm() guard
    await signIn(page, baseURL!);
    const calls = await mockBackend(page, 500);

    await page.goto('/landing-pages', { waitUntil: 'domcontentloaded' });
    const archive = page.getByRole('button', { name: 'Archive landing page Spring Launch' });
    await expect(archive).toBeVisible();
    await archive.click();

    // (Next's route announcer is also role=alert, so match the error by its text.)
    const alert = page.getByRole('alert').filter({ hasText: 'That page could not be archived. Please try again.' });
    await expect(alert).toBeVisible();
    // The raw status text never reaches the user.
    await expect(page.locator('body')).not.toContainText('delete failed: 500');
    expect(calls.deletes).toHaveLength(1);
    expect(calls.deletes[0]).toContain('/api/zone/landing-pages/lp-1');
  });

  test('control: a successful DELETE shows no error', async ({ page, baseURL }) => {
    page.on('dialog', (d) => void d.accept());
    await signIn(page, baseURL!);
    const calls = await mockBackend(page, 200);

    await page.goto('/landing-pages', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Archive landing page Spring Launch' }).click();

    await expect(page.getByText('No landing pages yet.')).toBeVisible();
    await expect(page.getByText('could not be archived')).toHaveCount(0);
    expect(calls.deletes).toHaveLength(1);
  });
});
