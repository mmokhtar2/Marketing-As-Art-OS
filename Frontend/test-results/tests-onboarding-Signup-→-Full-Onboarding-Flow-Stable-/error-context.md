# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: tests\onboarding.spec.ts >> Signup → Full Onboarding Flow (Stable)
- Location: tests\onboarding.spec.ts:3:5

# Error details

```
TimeoutError: page.waitForURL: Timeout 15000ms exceeded.
=========================== logs ===========================
waiting for navigation to "**/plan-selection" until "load"
============================================================
```

# Page snapshot

```yaml
- generic [ref=e1]:
  - generic [ref=e8]:
    - generic [ref=e9]:
      - generic [ref=e10]:
        - img "Logo" [ref=e11]
        - heading "Marketing As Art" [level=1] [ref=e12]
      - paragraph [ref=e13]: The Art of Marketing, Mastered by Intelligence and Measured by Results.
    - generic [ref=e14]:
      - generic [ref=e17]:
        - heading "Enter Your War Room" [level=2] [ref=e18]
        - generic [ref=e19]:
          - generic [ref=e20]:
            - textbox "commander@marketingasart.com" [ref=e21]: new@mail.com
            - img [ref=e22]
          - generic [ref=e25]:
            - textbox "••••••••" [ref=e26]: "123456"
            - img [ref=e27]
        - button "Login" [ref=e30] [cursor=pointer]
        - generic [ref=e33]: SECURE ACCESS
        - generic [ref=e34]:
          - button "Google" [ref=e35] [cursor=pointer]:
            - img "Google" [ref=e36]
          - button "LinkedIn" [ref=e37] [cursor=pointer]:
            - img "LinkedIn" [ref=e38]
          - button "Slack" [ref=e39] [cursor=pointer]:
            - img "Slack" [ref=e40]
          - button "Azure" [ref=e41] [cursor=pointer]:
            - img "Azure" [ref=e42]
      - generic [ref=e45]:
        - heading "Start The Art" [level=2] [ref=e46]
        - generic [ref=e47]:
          - textbox "you@company.com" [active] [ref=e48]
          - textbox "Create Password" [ref=e49]
        - button "Sign Up" [ref=e50] [cursor=pointer]
        - generic [ref=e53]: NEW COMMANDER
        - generic [ref=e54]:
          - button "Google" [ref=e55] [cursor=pointer]:
            - img "Google" [ref=e56]
          - button "LinkedIn" [ref=e57] [cursor=pointer]:
            - img "LinkedIn" [ref=e58]
          - button "Slack" [ref=e59] [cursor=pointer]:
            - img "Slack" [ref=e60]
          - button "Azure" [ref=e61] [cursor=pointer]:
            - img "Azure" [ref=e62]
  - button "Open Next.js Dev Tools" [ref=e68] [cursor=pointer]:
    - img [ref=e69]
  - alert [ref=e72]
```

# Test source

```ts
  1  | import { test, expect } from '@playwright/test';
  2  | 
  3  | test('Signup → Full Onboarding Flow (Stable)', async ({ page }) => {
  4  | 
  5  |   // STEP 1 — LOGIN PAGE
  6  |   await page.goto('http://localhost:3000/login');
  7  | 
  8  |   // switch to signup mode (ONLY ONCE)
  9  |   const signupToggle = page.getByRole('button', { name: /sign up|create account/i });
  10 |   await expect(signupToggle).toBeVisible();
  11 |   await signupToggle.click();
  12 | 
  13 |   // STEP 2 — FILL SIGNUP
  14 |   await page.getByRole('textbox').nth(0).fill('new@mail.com');
  15 |   await page.getByRole('textbox').nth(1).fill('123456');
  16 | 
  17 |   // STEP 3 — SUBMIT SIGNUP
  18 |   await page.getByRole('button', { name: /create|sign up/i }).click();
  19 | 
  20 |   // WAIT FOR NAVIGATION PROPERLY
> 21 |   await page.waitForURL('**/plan-selection', { timeout: 15000 });
     |              ^ TimeoutError: page.waitForURL: Timeout 15000ms exceeded.
  22 |   await expect(page).toHaveURL(/plan-selection/);
  23 | 
  24 |   // STEP 4 — PLAN SELECTION (DO NOT USE "first button")
  25 |   const planButton = page.getByRole('button', { name: /pro|plan|select/i }).first();
  26 |   await expect(planButton).toBeVisible();
  27 |   await planButton.click();
  28 | 
  29 |   // STEP 5 — PAYMENT
  30 |   await page.waitForURL('**/payment-confirm', { timeout: 15000 });
  31 | 
  32 |   // STEP 6 — BRAND DNA
  33 |   await page.waitForURL('**/brand-dna', { timeout: 15000 });
  34 | 
  35 |   await page.getByRole('textbox').first().fill('Test Brand');
  36 | 
  37 |   await page.getByRole('button', { name: /next/i }).click();
  38 | 
  39 |   // STEP 7 — AUDIENCE
  40 |   await page.waitForURL('**/audience');
  41 |   await page.getByRole('button', { name: /generate/i }).click();
  42 | 
  43 |   // STEP 8 — STRATEGY
  44 |   await page.waitForURL('**/strategy-engine');
  45 |   await page.getByRole('button', { name: /generate/i }).click();
  46 | 
  47 |   // STEP 9 — WAR ROOM
  48 |   await page.waitForURL('**/war-room');
  49 | 
  50 |   await expect(page.locator('text=/war room|dashboard/i')).toBeVisible();
  51 | });
```