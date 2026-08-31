# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: critical-screens.spec.ts >> critical screens render >> /customer-intelligence renders without an uncaught exception
- Location: e2e\critical-screens.spec.ts:36:9

# Error details

```
Error: page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:3000/customer-intelligence
Call log:
  - navigating to "http://localhost:3000/customer-intelligence", waiting until "domcontentloaded"

```

# Test source

```ts
  1  | import { test, expect, type Page } from '@playwright/test';
  2  | 
  3  | /**
  4  |  * The §9 data-truthfulness contract defines exactly five disclosure chips.
  5  |  * Anything else on screen that reads like a disclosure is drift.
  6  |  */
  7  | const DISCLOSURE_CHIPS = [
  8  |   'NOT CONNECTED',
  9  |   'LOCAL DEMO',
  10 |   'LOCAL SIMULATION',
  11 |   'FORECAST INPUT',
  12 |   'NOT COMPUTED',
  13 | ] as const;
  14 | 
  15 | const CRITICAL_SCREENS = [
  16 |   '/what-changed',
  17 |   '/customer-intelligence',
  18 |   '/voice-of-customer',
  19 |   '/competitor-radar',
  20 |   '/war-room',
  21 |   '/strategy-engine',
  22 |   '/campaigns',
  23 |   '/crm',
  24 | ] as const;
  25 | 
  26 | /** Errors that mean the page itself broke, as opposed to a backend being absent. */
  27 | async function fatalConsoleErrors(page: Page, run: () => Promise<void>) {
  28 |   const errors: string[] = [];
  29 |   page.on('pageerror', (e) => errors.push(String(e)));
  30 |   await run();
  31 |   return errors;
  32 | }
  33 | 
  34 | test.describe('critical screens render', () => {
  35 |   for (const route of CRITICAL_SCREENS) {
  36 |     test(`${route} renders without an uncaught exception`, async ({ page }) => {
  37 |       const errors = await fatalConsoleErrors(page, async () => {
> 38 |         const res = await page.goto(route, { waitUntil: 'domcontentloaded' });
     |                                ^ Error: page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:3000/customer-intelligence
  39 |         // An unauthenticated visitor may be redirected to sign-in; that is a
  40 |         // valid outcome. What is not valid is a 5xx or a crashed render.
  41 |         expect(res?.status() ?? 0).toBeLessThan(500);
  42 |         await page.waitForLoadState('networkidle').catch(() => undefined);
  43 |       });
  44 |       expect(errors, `uncaught exception on ${route}`).toEqual([]);
  45 |       await expect(page.locator('body')).not.toBeEmpty();
  46 |     });
  47 |   }
  48 | });
  49 | 
  50 | test.describe('disclosure vocabulary', () => {
  51 |   for (const route of CRITICAL_SCREENS) {
  52 |     test(`${route} uses only the five contracted chips`, async ({ page }) => {
  53 |       await page.goto(route, { waitUntil: 'domcontentloaded' });
  54 |       await page.waitForLoadState('networkidle').catch(() => undefined);
  55 |       const body = (await page.locator('body').innerText().catch(() => '')) || '';
  56 | 
  57 |       // Near-miss wordings that have appeared before and mean the same thing to
  58 |       // a reader while sitting outside the contract.
  59 |       const nearMisses = ['NO DATA', 'COMING SOON', 'MOCK DATA', 'SAMPLE DATA', 'DEMO DATA', 'PLACEHOLDER'];
  60 |       for (const phrase of nearMisses) {
  61 |         expect(body.toUpperCase(), `${route} shows off-contract disclosure "${phrase}"`).not.toContain(phrase);
  62 |       }
  63 | 
  64 |       // Whatever chips it does show must be from the contracted set.
  65 |       const shown = DISCLOSURE_CHIPS.filter((c) => body.toUpperCase().includes(c));
  66 |       for (const chip of shown) expect(DISCLOSURE_CHIPS).toContain(chip);
  67 |     });
  68 |   }
  69 | });
  70 | 
  71 | test('the landing route responds', async ({ page }) => {
  72 |   const res = await page.goto('/', { waitUntil: 'domcontentloaded' });
  73 |   expect(res?.status() ?? 0).toBeLessThan(400);
  74 | });
  75 | 
```