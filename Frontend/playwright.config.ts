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
});
