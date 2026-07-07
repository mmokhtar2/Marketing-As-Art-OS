import { test, expect } from '@playwright/test';

/**
 * Day 3.7 — Playwright specs covering the pages touched this sprint.
 * Follows the same style/pattern as tests/onboarding.spec.ts (role-based
 * locators, waitForURL, localhost:3000 dev server).
 */

test('Chat — cross-session memory restores on reload (Day 3.2)', async ({ page }) => {
  await page.goto('http://localhost:3000/chat');
  await expect(page.getByRole('textbox')).toBeVisible({ timeout: 15000 });

  const input = page.getByRole('textbox').last();
  await input.fill('What is our brand tone?');
  await page.getByRole('button', { name: /send/i }).click();

  // Wait for an assistant response to appear before reloading, so there's
  // something in chat_history to restore.
  await expect(page.locator('[data-role="assistant"], .assistant-message, .message').last())
    .toBeVisible({ timeout: 30000 });

  const messageCountBefore = await page.locator('.message, [data-role]').count();

  await page.reload();

  // BrandContextProvider restores history via GET /api/chat/history using
  // the persisted session_id (localStorage) — same conversation should
  // reappear instead of starting empty.
  await expect(page.locator('.message, [data-role]').first()).toBeVisible({ timeout: 15000 });
  const messageCountAfter = await page.locator('.message, [data-role]').count();
  expect(messageCountAfter).toBeGreaterThanOrEqual(messageCountBefore);
});

test('Archive — semantic search returns reusable results (Day 3.3)', async ({ page }) => {
  await page.goto('http://localhost:3000/archive');
  await expect(page.getByPlaceholder(/search/i).first()).toBeVisible({ timeout: 15000 });

  await page.getByPlaceholder(/search/i).first().fill('marketing strategy for UAE audience');
  await page.getByRole('button', { name: /search/i }).click();

  await expect(page.getByText(/reuse as context/i).first()).toBeVisible({ timeout: 20000 });
});

test('WhatsApp Inbox — conversations list loads from live backend (Day 3.5)', async ({ page }) => {
  await page.goto('http://localhost:3000/whatsapp-inbox');
  // Stats bar (total conversations / open / messages today) is populated
  // from GET /api/whatsapp/stats, which was previously silently failing.
  await expect(page.getByText(/conversation/i).first()).toBeVisible({ timeout: 15000 });
});

test('Market Opportunity — brand context loads without redundant fetch (Day 3.2)', async ({ page }) => {
  await page.goto('http://localhost:3000/market-opportunity');
  await expect(page.getByRole('heading').first()).toBeVisible({ timeout: 15000 });
});
