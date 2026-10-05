import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

/**
 * T12: the launch path, signed out — landing page, sign-up, the T01 confirm
 * page, and the redirect that protects every dashboard route.
 */

/** Paid prices from the one plan catalogue (Frontend/lib/plans.ts), read as text
 *  so this test follows the catalogue instead of repeating it. */
function cataloguePrices(): string[] {
  const src = readFileSync(path.join(__dirname, '..', 'lib', 'plans.ts'), 'utf8');
  const prices = [...src.matchAll(/price:\s*'(\d[\d,]*)'/g)].map((m) => m[1]);
  expect(prices.length, 'no prices found in lib/plans.ts').toBeGreaterThanOrEqual(2);
  return prices;
}

test('the landing page loads and shows the current prices', async ({ page }) => {
  const res = await page.goto('/', { waitUntil: 'load' });
  expect(res?.status() ?? 0).toBeLessThan(400);
  // Visible text, retried while the page finishes revealing its sections.
  for (const price of cataloguePrices()) {
    await expect(page.locator('body'), `landing page is missing $${price}`)
      .toContainText(`$${price}`, { useInnerText: true, timeout: 20_000 });
  }
});

test('the sign-up page loads', async ({ page }) => {
  const res = await page.goto('/login', { waitUntil: 'domcontentloaded' });
  expect(res?.status() ?? 0).toBeLessThan(400);
  await expect(page.getByRole('heading', { name: 'Start The Art' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign Up' })).toBeVisible();
});

test('the confirm page does nothing on load and confirms on click', async ({ page }) => {
  let verifyCalls = 0;
  await page.route('**/auth/v1/verify**', async (route) => {
    verifyCalls += 1;
    const exp = Math.floor(Date.now() / 1000) + 3600;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        access_token: 'e2e.e2e.e2e', refresh_token: 'e2e', expires_in: 3600, expires_at: exp,
        token_type: 'bearer', user: { id: 'e2e-user', email: 'e2e@example.com', aud: 'authenticated' },
      }),
    });
  });
  await page.goto('/auth/confirm?token_hash=e2e-token&type=signup&next=/plan-selection', {
    waitUntil: 'networkidle',
  });
  const button = page.getByRole('button', { name: 'Confirm my email' });
  await expect(button).toBeVisible();
  expect(verifyCalls, 'a page load must not use the token').toBe(0);
  await button.click();
  await expect(page.getByText('Email confirmed')).toBeVisible();
  expect(verifyCalls).toBe(1);
});

test('a signed-out visit to a dashboard route goes to login', async ({ page }) => {
  await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
  const url = new URL(page.url());
  expect(url.pathname).toBe('/login');
  expect(url.searchParams.get('redirectedFrom')).toBe('/dashboard');
});
