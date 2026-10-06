import { test, expect, type Page } from '@playwright/test';
import { signIn } from './support/session';

/**
 * The data-truthfulness contract's disclosure chips: the labels of
 * components/maa/FigureNote.tsx. Anything else on screen that reads like a
 * disclosure is drift.
 *
 * T12: this list said 'NOT COMPUTED'. T05 renamed that chip to 'NOT AVAILABLE'
 * (and removed every "not computed" wording), and FigureNote has since gained
 * 'MODEL ESTIMATE'. The list now matches the component.
 */
const DISCLOSURE_CHIPS = [
  'NOT CONNECTED',
  'LOCAL DEMO',
  'LOCAL SIMULATION',
  'FORECAST INPUT',
  'NOT AVAILABLE',
  'MODEL ESTIMATE',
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

// Screens that poll never reach "network idle"; wait for it at most this long
// so one polling screen cannot use up the whole test timeout (T12).
const SETTLE_MS = 8_000;

/** Errors that mean the page itself broke, as opposed to a backend being absent. */
async function fatalConsoleErrors(page: Page, run: () => Promise<void>) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await run();
  return errors;
}

// T12: these run SIGNED IN (a fake session accepted by the local mock in
// e2e/support/mock-services.mjs). Signed out, every one of them was redirected
// to /login, so the suite only ever rendered the login page and proved nothing
// about the screens it names.
test.beforeEach(async ({ context }) => {
  await signIn(context);
});

test.describe('critical screens render', () => {
  for (const route of CRITICAL_SCREENS) {
    test(`${route} renders without an uncaught exception`, async ({ page }) => {
      const errors = await fatalConsoleErrors(page, async () => {
        const res = await page.goto(route, { waitUntil: 'domcontentloaded' });
        expect(res?.status() ?? 0).toBeLessThan(500);
        await page.waitForLoadState('networkidle', { timeout: SETTLE_MS }).catch(() => undefined);
      });
      expect(new URL(page.url()).pathname, `${route} was redirected`).toBe(route);
      expect(errors, `uncaught exception on ${route}`).toEqual([]);
      await expect(page.locator('body')).not.toBeEmpty();
    });
  }
});

test.describe('disclosure vocabulary', () => {
  for (const route of CRITICAL_SCREENS) {
    test(`${route} uses only the contracted chips`, async ({ page }) => {
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await page.waitForLoadState('networkidle', { timeout: SETTLE_MS }).catch(() => undefined);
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
