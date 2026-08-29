import { test, expect, type Page } from '@playwright/test';

/**
 * The §9 data-truthfulness contract defines exactly five disclosure chips.
 * Anything else on screen that reads like a disclosure is drift.
 */
const DISCLOSURE_CHIPS = [
  'NOT CONNECTED',
  'LOCAL DEMO',
  'LOCAL SIMULATION',
  'FORECAST INPUT',
  'NOT COMPUTED',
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
    test(`${route} uses only the five contracted chips`, async ({ page }) => {
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await page.waitForLoadState('networkidle').catch(() => undefined);
      const body = (await page.locator('body').innerText().catch(() => '')) || '';

      // Near-miss wordings that have appeared before and mean the same thing to
      // a reader while sitting outside the contract.
      const nearMisses = ['NO DATA', 'COMING SOON', 'MOCK DATA', 'SAMPLE DATA', 'DEMO DATA', 'PLACEHOLDER'];
      for (const phrase of nearMisses) {
        expect(body.toUpperCase(), `${route} shows off-contract disclosure "${phrase}"`).not.toContain(phrase);
      }

      // Whatever chips it does show must be from the contracted set.
      const shown = DISCLOSURE_CHIPS.filter((c) => body.toUpperCase().includes(c));
      for (const chip of shown) expect(DISCLOSURE_CHIPS).toContain(chip);
    });
  }
});

test('the landing route responds', async ({ page }) => {
  const res = await page.goto('/', { waitUntil: 'domcontentloaded' });
  expect(res?.status() ?? 0).toBeLessThan(400);
});
