import { test, expect } from '@playwright/test';

test('Signup → Full Onboarding Flow (Stable)', async ({ page }) => {

  // STEP 1 — LOGIN PAGE
  await page.goto('http://localhost:3000/login');

  // switch to signup mode (ONLY ONCE)
  const signupToggle = page.getByRole('button', { name: /sign up|create account/i });
  await expect(signupToggle).toBeVisible();
  await signupToggle.click();

  // STEP 2 — FILL SIGNUP
  await page.getByRole('textbox').nth(0).fill('new@mail.com');
  await page.getByRole('textbox').nth(1).fill('123456');

  // STEP 3 — SUBMIT SIGNUP
  await page.getByRole('button', { name: /create|sign up/i }).click();

  // WAIT FOR NAVIGATION PROPERLY
  await page.waitForURL('**/plan-selection', { timeout: 15000 });
  await expect(page).toHaveURL(/plan-selection/);

  // STEP 4 — PLAN SELECTION (DO NOT USE "first button")
  const planButton = page.getByRole('button', { name: /pro|plan|select/i }).first();
  await expect(planButton).toBeVisible();
  await planButton.click();

  // STEP 5 — PAYMENT
  await page.waitForURL('**/payment-confirm', { timeout: 15000 });

  // STEP 6 — BRAND DNA
  await page.waitForURL('**/brand-dna', { timeout: 15000 });

  await page.getByRole('textbox').first().fill('Test Brand');

  await page.getByRole('button', { name: /next/i }).click();

  // STEP 7 — AUDIENCE
  await page.waitForURL('**/audience');
  await page.getByRole('button', { name: /generate/i }).click();

  // STEP 8 — STRATEGY
  await page.waitForURL('**/strategy-engine');
  await page.getByRole('button', { name: /generate/i }).click();

  // STEP 9 — WAR ROOM
  await page.waitForURL('**/war-room');

  await expect(page.locator('text=/war room|dashboard/i')).toBeVisible();
});