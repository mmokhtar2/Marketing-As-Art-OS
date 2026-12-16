import { test, expect, type Page } from '@playwright/test';

/**
 * Disclosure contract (16 Dec 2026): no "NOT ..." tags anywhere. A missing figure
 * is a friendly empty state; sample or simulated data carries "Sample data".
 */
const BANNED = [
  'NOT COMPUTED',
  'NOT CONNECTED',
  'NOT REPORTED',
  'LOCAL DEMO',
  'LOCAL SIMULATION',
  'COMING SOON',
  'MOCK DATA',
  'PLACEHOLDER',
] as const;

const CRITICAL_SCREENS = [
  '/what-changed',
  '/customer-intelligence',
  '/voice-of-customer',
  '/competitor-radar',
  '/war-room',
  '/strategy-engine',
  '/campaigns',
  '/crm',
] as const;

/** Errors that mean the page itself broke, as opposed to a backend being absent. */
async function fatalConsoleErrors(page: Page, run: () => Promise<void>) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await run();
  return errors;
}

test.describe('critical screens render', () => {
  for (const route of CRITICAL_SCREENS) {
    test(`${route} renders without an uncaught exception`, async ({ page }) => {
      const errors = await fatalConsoleErrors(page, async () => {
        const res = await page.goto(route, { waitUntil: 'domcontentloaded' });
        // An unauthenticated visitor may be redirected to sign-in; that is a
        // valid outcome. What is not valid is a 5xx or a crashed render.
        expect(res?.status() ?? 0).toBeLessThan(500);
        await page.waitForLoadState('networkidle').catch(() => undefined);
      });
      expect(errors, `uncaught exception on ${route}`).toEqual([]);
      await expect(page.locator('body')).not.toBeEmpty();
    });
  }
});

test.describe('disclosure vocabulary', () => {
  for (const route of CRITICAL_SCREENS) {
    test(`${route} shows no retired or off-contract labels`, async ({ page }) => {
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await page.waitForLoadState('networkidle').catch(() => undefined);
      const body = ((await page.locator('body').innerText().catch(() => '')) || '').toUpperCase();
      for (const phrase of BANNED) {
        expect(body, `${route} shows "${phrase}"`).not.toContain(phrase);
      }
    });
  }
});

test('the landing route responds', async ({ page }) => {
  const res = await page.goto('/', { waitUntil: 'domcontentloaded' });
  expect(res?.status() ?? 0).toBeLessThan(400);
});
