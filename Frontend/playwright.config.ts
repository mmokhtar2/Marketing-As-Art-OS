import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end smoke coverage for the critical screens.
 *
 * The unit suite covers the governance boundaries; this covers the thing unit
 * tests cannot: that each critical screen actually renders for a real browser
 * against a real build, and that nothing on it shows a number the data-
 * truthfulness contract says it may not.
 *
 * T12: with no PLAYWRIGHT_BASE_URL the suite starts the production build
 * itself (`next start`), so `npm run build && npm run test:e2e` is the whole
 * recipe locally and in CI. The build uses placeholder Supabase/backend URLs;
 * no test signs in to a real project and none needs a secret. The confirm page
 * test answers Supabase's verify call inside the browser (page.route).
 */
const PORT = Number(process.env.E2E_PORT || 3100);
const external = process.env.PLAYWRIGHT_BASE_URL;

export default defineConfig({
  testDir: './e2e',
  // A cold `next start` renders the first dashboard pages slowly; 60s per
  // test leaves room for that without hiding a page that never loads.
  timeout: 60_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['json', { outputFile: 'audit/artifacts/playwright.json' }]],
  use: {
    baseURL: external || `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    // Allow a pre-installed Chromium to be used where the sandbox provides one
    // instead of Playwright's own download.
    ...(process.env.PLAYWRIGHT_CHROMIUM_PATH
      ? { launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH, args: ['--no-sandbox'] } }
      : {}),
  },
  ...(external
    ? {}
    : {
        // The build must be made with NEXT_PUBLIC_SUPABASE_URL and
        // NEXT_PUBLIC_BACKEND_URL = http://localhost:4010 (see the e2e job in
        // .github/workflows/ci.yml), which is the mock below.
        webServer: [
          {
            command: 'node e2e/support/mock-services.mjs',
            url: 'http://localhost:4010/health',
            reuseExistingServer: !process.env.CI,
            timeout: 30_000,
          },
          {
            command: `npx next start -p ${PORT}`,
            url: `http://localhost:${PORT}/login`,
            reuseExistingServer: !process.env.CI,
            timeout: 120_000,
          },
        ],
      }),
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
