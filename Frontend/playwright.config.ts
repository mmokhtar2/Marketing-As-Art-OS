import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end smoke coverage for the critical screens.
 *
 * The unit suite covers the governance boundaries; this covers the thing unit
 * tests cannot: that each critical screen actually renders for a real browser
 * against a real build, and that nothing on it shows a number the data-
 * truthfulness contract says it may not.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['json', { outputFile: 'audit/artifacts/playwright.json' }]],
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000',
    trace: 'retain-on-failure',
    // Allow a pre-installed Chromium to be used where the sandbox provides one
    // instead of Playwright's own download.
    ...(process.env.PLAYWRIGHT_CHROMIUM_PATH
      ? { launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH, args: ['--no-sandbox'] } }
      : {}),
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // Fix (2026-11-09): with no webServer entry, this config assumed something
  // was already listening on localhost:3000 and never started it itself.
  // Combined with the CI workflow running from the wrong directory (fixed
  // separately in .github/workflows/playwright.yml), that meant this
  // suite had never actually run in CI -- every invocation either hit "no
  // tests found" (wrong testDir) or would have failed to connect once that
  // was fixed. Playwright starts/stops this server itself around the run.
  webServer: [
    {
      command: 'npm run start',
      url: 'http://localhost:3000',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    // Stand-in for Supabase so tests can present a signed-in user (the sign-in
    // middleware validates the session server-side). The build must be made with
    // NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54329 for this to be the one it asks.
    {
      command: 'node e2e/support/stub-supabase.mjs',
      url: 'http://127.0.0.1:54329/health',
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
  ],
});
