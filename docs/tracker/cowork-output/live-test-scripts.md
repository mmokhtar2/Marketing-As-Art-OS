# Live-test script pack (CW03)

Written 11 October 2026. Sources: `MAA_CLAUDE_CODE_TASKS.md`, `docs/proof/T01` to `T12`, `T38`, `docs/screen-inventory.md`, and the connect screen and backend routes on `main` (`Frontend/app/ecosystem-connect/page.tsx`, `Backend/main.py`, `Backend/app/services/publisher.py`, `Backend/app/services/plans.py`).

Nothing here has been run. Expected results are what the proof files and the code say should happen. Where the code does not settle the expected result, the step says [CONFIRM].

## Rules for every script

- Test accounts only. Never open, edit or message a real customer's account.
- The founder types every password, token, 2FA code and card number. Cowork never sees, copies or stores one.
- Cowork presses pay, send, publish, approve, delete or submit only where the step says so and the founder confirms in the session at that moment.
- One defect = one file in `docs/tracker/founder-inputs/defects/D-<short-name>.md`, in T37 format: what was done, what was expected, what happened, exact error text, screenshot file name.
- Screenshots go in `docs/tracker/cowork-output/screenshots/`, named `<script>-<step>-<pass|fail>.png`, for example `G2-07-fail.png`. No screenshot may show a password, token, card number or a real customer's data.
- Results go in `docs/tracker/cowork-output/test-log.md` (the empty log is already there).

## Test data to prepare before the session (founder)

| # | Item | Notes |
|---|---|---|
| 1 | A new email address that has never signed up, readable on a phone | For G2. A plus-alias of a real mailbox works if the provider supports it [CONFIRM: Supabase treats the alias as a new address] |
| 2 | A second new address | For A2 (Dodo) so G2's account stays clean |
| 3 | A phone with the mail app and a browser | G2 must be done on the phone, not the laptop |
| 4 | Admin sign-in | The address must be in `MAA_ADMIN_EMAILS` (Step 0 item 4, G4) |
| 5 | Telegram open on the founder chat | To see the founder alerts and to use `/pending`, `/approve` |
| 6 | Dodo dashboard in test mode, and the test payment details from `https://docs.dodopayments.com/miscellaneous/testing-process` | The founder types the test card. Confirm on Render that `DODO_PAYMENTS_ENVIRONMENT` is `test_mode` before any purchase (A3) |
| 7 | HubSpot test or developer account, Salesforce Developer Edition org, Zoho CRM account, each with 2 or 3 fake contacts and 1 fake deal | CRM connect. No real customer records |
| 8 | A Facebook Page and linked Instagram professional account used only for testing; a LinkedIn test profile; an X test account; a Pinterest test account with one board | For D-tests that publish. Posts will be public on those accounts: use throwaway accounts |
| 9 | A Google account with one GA4 property and one Search Console site | Read-only tests |
| 10 | A Shopify development store and/or a WooCommerce test site with 2 or 3 test orders | Commerce tests |
| 11 | Step 0 items 1 to 7 done (G3, G8, G11, G4, G1, G9, G10) | Without G1 the founder alerts in G2 cannot arrive; without G3, G9, G10 the CRM connects fail or use exposed secrets |

---

## G2 — Real sign-up on a phone, through to approval

Run on current `main` in production (`https://www.biaaai.com`), before T39 is merged. Covers the open rows of T01, T02, T03 and T04 in `not-verified-register.xlsx`.

Screen order from the code: `/login` (sign-up form) > check-inbox screen > email link to `/auth/confirm` > `/plan-selection` > `/brand-dna` > `/audience` > `/swot-workspace` > `/ecosystem-connect` > `/pending-review`.

| Step | Do | Expected | Source |
|---|---|---|---|
| 1 | On the phone open `https://www.biaaai.com`, choose sign up, enter test address 1. Founder types the password | "Check your inbox" screen | T01 |
| 2 | Watch Telegram and the founder inbox | "Account created" alert on each configured channel within seconds, once per channel | T02 check 1 |
| 3 | Open the confirmation email in the phone's mail app. Note the sender | Sender is an `@biaaai.com` address (Supabase SMTP sender is `Onboarding@biaaai.com`). Link starts `https://www.biaaai.com/auth/confirm?token_hash=` | Spec status 9 Oct; T01 section 9 |
| 4 | Tap the link | Confirm page with a "Confirm my email" button. Nothing is consumed by opening the page | T01 Do 2 |
| 5 | Tap "Confirm my email" | Signed in, lands on `/plan-selection` | T01 section 9 step 3 |
| 6 | Watch Telegram and inbox | "Email confirmed" alert, once | T02 |
| 7 | Go back to the email and tap the same link again, tap the button | A clear message. Most likely the "expired" wording, not "already used" (Supabase returns the same code for both). A "Send a new link" action is offered. Record which wording appears | T01 section 8 |
| 8 | Continue: choose the no-card early access option on `/plan-selection` | Goes to `/brand-dna`. [CONFIRM: exact label of the early-access choice on the screen] | plan-selection page |
| 9 | Fill Brand DNA with fake brand data, continue | Analysis runs; goes to `/audience`. Any figure that cannot be computed shows "not available", never zero | Rule 8; screen inventory |
| 10 | Audience, continue | Goes to `/swot-workspace` | code |
| 11 | SWOT, continue | Goes to `/ecosystem-connect` | code |
| 12 | Skip connecting (or connect one test platform), finish | Waiting screen `/pending-review`: "We are building your workspace. You will receive an email within 24 hours." | T03 Do 1 |
| 13 | Watch Telegram and inbox | "Onboarding finished" alert with name (or "Name: not available" for an email-form sign-up), email, brand, website, connected platforms, plan, and an Admin link | T02 Do 4; T02 section 8 |
| 14 | On the phone, type `https://www.biaaai.com/war-room` in the address bar | The account stays held: it is sent back to the waiting screen or refused. It must not see the product | T03 Do 2 |
| 15 | During steps 8 to 12, note any red error or "403" | None. A 403 `account_in_review` on an onboarding screen means a route is missing from the allow-list: write a defect with the screen and the action | T03 section 8 |
| 16 | Founder, on the laptop: open the Admin link from the alert | `/admin` opens on that account's row in the waiting list: customer, time waited, onboarding answers, connected platforms | T03 Do 3 |
| 17 | In `/admin` choose "Ask for more information", type a harmless question, send (founder confirms the send) | The test address receives the question by email; the waiting screen on the phone shows the question with a reply box | T03 Do 4 |
| 18 | On the phone, type a reply and send | Founder gets one notification of the reply | T03 check 5 |
| 19 | In Telegram send `/pending` | The test account is listed with hours waited | T38 |
| 20 | In `/admin` press Approve (founder confirms). Do not also approve from Telegram | Account becomes active; one "workspace is ready" email arrives at the test address with a plain-text version | T03 check 2; T04 |
| 21 | On the phone refresh the waiting screen | "Open my workspace" appears; the dashboard opens | pending-review page |
| 22 | Check the early-access clock | The 3-day early access window starts at approval, not at sign-up. [CONFIRM: where the remaining time is shown to the customer] | T03 Do 5; plans.py |
| 23 | Supabase > Database > Webhooks > Logs (founder) | HTTP 200 entries for the inserts and updates made during this test | T02 section 9 step 3 |
| 24 | Password reset: sign out, `/forgot-password`, enter test address 1, open the email on the phone, tap the link, tap the button | Lands on `/reset-password`; a new password (typed by the founder) works | T01 section 9 step 3 |

Read-only confirmation afterwards (founder, Supabase SQL editor): `select email_confirmed_at from auth.users where email = '<test address>';` is not null.

### G2b — Approval half only, after T39 is deployed

Use test address 2 or a third new address. Do steps 1, 5, 8 to 14, then 20 and 21. Expected: identical to the first run. Step 14 is the point of the re-run: a held account still cannot reach a product route. T39's own failure cases (profile read failing, access control switched off) cannot be produced from a browser and are covered by its tests, not by this script.

---

## CRM connect — HubSpot, Salesforce, Zoho

Run after G3 (Salesforce secret replaced), G9 and G10. Plan note: `crm_sync` is a Pro and Enterprise capability in `plans.py`; an early-access or Growth test account may be refused. [CONFIRM: which test account has Pro, or whether the admin account bypasses the gate]

Registered redirects that must match Render exactly:

| Provider | Redirect that must be registered at the provider |
|---|---|
| HubSpot | `https://www.biaaai.com/api/zone/crm/connect/callback` |
| Salesforce | `https://www.biaaai.com/api/zone/crm/connect/callback` |
| Zoho | `https://marketing-as-art-backend.onrender.com/api/oauth/zoho/callback` |

For each provider, same steps:

| Step | Do | Expected |
|---|---|---|
| 1 | Signed in as the test account, open `/crm` (or the provider tile on `/ecosystem-connect`), choose Connect | Browser goes to the provider's consent screen. The address bar shows the provider's own domain |
| 2 | Read the permissions requested | HubSpot: contacts and deals, read and write. Zoho: contacts, deals, leads, read. Salesforce: `api`, `refresh_token`, `offline_access`. Anything else is a defect |
| 3 | Founder signs in at the provider and approves | Returns to the app with a connected state, no error text in the address bar |
| 4 | A "redirect_uri mismatch" or similar error at step 1 or 3 | Means the registered redirect differs from Render: stop, screenshot the exact text, fix G9 or G10, do not write a code defect |
| 5 | Open `/crm` | Contacts and the fake deal from the test CRM appear, or "not available" where a figure cannot be computed. No zeros standing in for missing data |
| 6 | Open `/settings/integrations` | The provider shows as connected |
| 7 | HubSpot only: check that the deal shown belongs to the right contact | Suspected defect (T20): the deal lookup may use a contact-id column. If the deal list is empty while the CRM has a deal, record it as an observation for T20, not as a new defect |
| 8 | Disconnect the provider | Tile returns to "connect". The provider's own "connected apps" page no longer needs checking unless you want to revoke there too |
| 9 | Reconnect once more | Works a second time (this run is the baseline before T13 token encryption and T20 are merged) |

---

## A2 — Dodo test mode: purchase, trial, upgrade, downgrade, cancel

Run after A3 (Render shows `DODO_PAYMENTS_ENVIRONMENT` = `test_mode`, and the product ids, API key and webhook secret are the test ones). The founder types the test payment details. Use test address 2. Prices and trial length come from `plans.py`: Growth $799 per month, Pro $1,899 per month, 7-day trial with card required.

| Step | Do | Expected | Source |
|---|---|---|---|
| 1 | Sign up with test address 2; on `/plan-selection` choose Growth | Dodo-hosted checkout opens. The page shows it is a test checkout [CONFIRM how Dodo marks test mode on the page]. Amount and "7-day free trial" match the plan card | plans.py |
| 2 | Founder enters the Dodo test card and submits (founder confirms) | Returns to `https://www.biaaai.com/payment-confirm`, which verifies and continues to `/brand-dna` | Render `DODO_PAYMENTS_RETURN_URL`; payment-confirm page |
| 3 | Check the plan in the app (`/upgrade` or account screen) | Plan is Growth, in trial. The plan changes only because the signed webhook arrived, never from the redirect alone | RUNBOOK "Payments" |
| 4 | Telegram | "Payment succeeded" (or trial started) alert, once. `/payments` lists the event | T38 Do 6 |
| 5 | `/admin` > Unattributed payments | Empty for this payment. If the payment sits there, record the reason shown: that is a defect | RUNBOOK |
| 6 | Dodo dashboard (test mode) > the subscription | Trial end date. Compare with what the app stores as the period end [CONFIRM where the app shows it] | T04 section 8 |
| 7 | Upgrade: `/upgrade`, choose Pro (founder confirms) | Upgrade is immediate; a prorated charge is computed and collected on the Dodo page. Plan shows Pro | payments.py change-plan |
| 8 | Check a Pro-only feature, for example `/forecast` | Usable. On Growth the same feature is refused with an upgrade prompt | plans.py (`forecast` Growth 0, Pro 10) |
| 9 | Downgrade: choose Growth | Scheduled at the end of the current period, with a resource-selection dialog if the account exceeds Growth limits. Access stays Pro until then | payments.py change-plan |
| 10 | Cancel the subscription | [CONFIRM: where the customer cancels. No cancel control was found in the frontend code; it may be the Dodo customer portal or the Dodo dashboard]. Expected after cancel: access continues to the period end; one "cancellation confirmed" email; one Telegram "subscription cancelled" alert | T04 Do 3; T38 Do 6; live terms |
| 11 | Failed payment: in Dodo test mode trigger a failed renewal using the failing test card from the Dodo testing page | One "payment failed" email to the test address, one Telegram alert. Not sent twice for the same event | T04 Do 4 |
| 12 | Founder, SQL: `select kind, status, count(*) from public.customer_emails group by 1, 2;` | One row per email kind sent in this test | T04 section 9 |
| 13 | Trial-ending email | Sent 2 days before trial end by a 6-hourly job. Cannot be seen in one session: check again 5 days after step 2, or accept NOT VERIFIED | T04 |
| 14 | Clean up: cancel every test subscription in the Dodo test dashboard | Test subscriptions keep renewing and sending webhooks until cancelled | Dodo docs, test mode vs live mode |

---

## A5 — Click-through as a user and as an admin

Use the approved test account from G2 (user) and the founder's admin sign-in. For every screen record: loads without error, no figure shown as zero where data is missing, Roadmap sections carry the Roadmap label, and the phone width is usable.

### As a user (sidebar screens, from `docs/screen-inventory.md`)

| Screen | Check | Expected state |
|---|---|---|
| `/war-room` | Loads; KPI tiles | Partial: "not available" where no analytics source is connected. "Anomaly detection" and "Approval workflow" carry the Roadmap label. No forecast band |
| `/chat` | Send one message | Live: a reply arrives. Early access allows 10 messages over the whole early-access period (`plans.py`) |
| `/intelligence`, `/strategy-engine` | Run one generation each | Live. Early access: one generation per output type, the second is refused with a clear limit message |
| `/market-opportunity`, `/what-changed`, `/customer-intelligence`, `/voice-of-customer`, `/competitor-radar` | Load | Partial: "not available" where data is missing |
| `/vision-lab` | Generate one image | Live. "Send to campaigns" carries the Roadmap label |
| `/campaigns` | Create one campaign with fake data | Live. Budget allocation, traceability and A/B results carry the Roadmap label |
| `/content-calendar` | Schedule one post on a test platform, do not publish yet | Live. On the connect page, Post and Schedule appear only for Facebook, Instagram, LinkedIn, X, Pinterest; none for TikTok or YouTube (T07) |
| `/landing-pages`, `/leads`, `/crm`, `/whatsapp-inbox`, `/kpi-matrix`, `/forecast`, `/evolution` | Load | Partial. Forecast, evolution, CRM sync and WhatsApp depend on the plan |
| `/automation` | Open the rule type selector | Lists only "Budget optimisation" and "Content distribution" |
| `/archive` | Search a word used in a generated output | Live. The label is "Search", not "Semantic search" |
| `/live-stream`, `/logs` | Load | Live. Only this account's rows. If rows from another account or system rows appear, record it (known open decision on `logs` rows with no user id) |
| `/settings` and sub-screens | Account, activity, API health, brand DNA, integrations, notifications, security | Live. `/settings/automation` and `/settings/audience` are Roadmap and not in the navigation |
| `/upgrade` | Plan cards | Growth $799, Pro $1,899, Enterprise $5,000 to $15,000+; trial 7 days, card required |
| Navigation | Screens whose data source is not connected | Hidden from the sidebar (T04 Do 2). An approved workspace has no empty pages |
| Brand switcher | On a Pro account with two brands | Not expected to work on every screen yet (T23 not started). Record what happens, do not file a defect |

### As an admin

| Step | Do | Expected |
|---|---|---|
| 1 | Open `/admin` | Metrics, users, errors (last 50), unattributed payments, waiting list |
| 2 | Open `/admin` signed in as the normal test user (type the address) | Refused |
| 3 | Press the notification test | Per-channel result; email and Telegram arrive |
| 4 | On the test account press "Build workspace" (founder confirms) | Five steps in order: Brand DNA, competitor scan, SWOT, strategy draft, pull from each connected source. Each shows done, failed with reason, or skipped. A failed step does not stop the rest. Pinterest, TikTok, LinkedIn, X, SHOPLINE and commerce stores show as skipped |
| 5 | Do not restart or redeploy Render during the build | The report is held in server memory and is lost on restart |
| 6 | Telegram: `/help`, `/status`, `/signups`, `/pending`, `/account <test address>`, `/payments`, `/errors`, `/usage`, `/test` | Each answers. A missing source says "not available", never zero |
| 7 | Telegram: `/mute 1`, then trigger a test sign-up alert, then `/unmute` | Telegram stays quiet for the sign-up alert while muted; founder email still arrives (mute covers Telegram only) |
| 8 | Telegram: ask it to delete an account or change a price | Refused with a clear message |

---

## D1 to D12 — Integration live tests

The original checklist "MAA OS — Completion Checklist (A to Z)" is not in the repository, so the D numbers below are derived. Two are anchored by the spec: D1 is the CRM area (T20 "section D1") and D11 is the sign-up confirmation email (T01 "Covers: A1, D11"). [CONFIRM: the original D1 to D12 list, so the numbering can be aligned.]

Common steps for every integration: (1) open `/ecosystem-connect`, record the tile state (connect, connected, roadmap); (2) connect with the test account, reading the consent screen; (3) confirm the tile turns connected and `/settings/integrations` agrees; (4) open the screen that uses the data; (5) do the write action if one exists; (6) disconnect and confirm the tile returns to connect.

| ID | Integration | Evidence in code | Test | Expected and limits |
|---|---|---|---|---|
| D1 | CRM: HubSpot, Salesforce, Zoho | `/api/oauth/hubspot`, `/zoho`, `/salesforce`; `crm_adapters.py` | The CRM connect script above | Pro and Enterprise only. T20 suspected defect on HubSpot deal lookup |
| D2 | Meta: Facebook Page and Instagram publishing | `publisher.py` (facebook, instagram); `META_SCOPES_*` | Connect, select one test Page and its Instagram account, schedule then publish one post to each (founder confirms publish) | Facebook needs a selected Page; Page publishing requests `pages_manage_posts` only when `META_ENABLE_PAGE_PUBLISHING` is on in Render [CONFIRM it is on]. Instagram requires an image. The post is published once, not twice |
| D3 | Meta Ads | `/api/meta/*`, scopes `ads_management`, `ads_read` | Connect with a test ad account, open the ad screens | Read of campaigns and delivery. Budget output is a recommendation only; nothing changes a budget |
| D4 | Google: GA4 and Search Console | `GOOGLE_OAUTH_SCOPES`; `/api/analytics/ga4/report` | Connect, open `/kpi-matrix` and `/war-room` | Read-only. Known limit: the screen uses the first GA4 property (T24 not started). If the backend has no GA4 access it returns a status marked MOCK: the screen must not present that as real data |
| D5 | Google: YouTube (read), Sheets, Calendar | Scopes `youtube.readonly`, `spreadsheets`, `calendar.events` | Connect; check the YouTube tile and any reporting that uses it | Read-only for YouTube. No Post or Schedule for YouTube. [CONFIRM: which screen shows YouTube data, and whether Sheets export and Calendar events have a button to test] |
| D6 | TikTok (Login Kit) and TikTok Ads | `/api/oauth/tiktok`, `/tiktok_ads`; scopes `user.info.basic`, `user.info.profile`, `user.info.stats`, `video.list` | Connect each; check profile and ads data screens | Read-only. No Post or Schedule for TikTok. TikTok redirects stay on the Render backend address |
| D7 | LinkedIn | `publisher.py` (linkedin); scope `w_member_social` | Connect, publish one text post to the test profile (founder confirms) | Published once; 3,000 character limit. "LinkedIn Ads" tile state: record it [CONFIRM] |
| D8 | X / Twitter | `publisher.py` (twitter); scopes `tweet.read tweet.write users.read offline.access` | Connect, publish one post (founder confirms) | Published once; 280 character limit |
| D9 | Pinterest | `publisher.py` (pinterest); scopes boards, pins, ads read | Connect, publish one pin to the test board (founder confirms) | Needs a board and an image; 500 character limit |
| D10 | WhatsApp Business | `/api/whatsapp/*`; tile shows "connected" for everyone | Open `/whatsapp-inbox` and `/voice-of-customer` | Growth and above. The platform appears to use one phone id for all accounts (T30 will report). Do NOT send a message from the inbox: it would go from the shared business number to a real person. Read-only check. If the test account can see conversations that are not its own, stop and write a defect marked security |
| D11 | Email: sign-up confirmation, reset, customer emails | Supabase SMTP through Resend; `customer_emails.py` | Covered by G2 steps 3 to 7, 17, 20, 24 and A2 steps 10 to 13 | Sender `@biaaai.com`; each customer email has a plain-text version and no unresolved placeholder |
| D12 | Commerce: Shopify, WooCommerce, SHOPLINE | `commerce.py`; `/api/oauth/shopline` | Shopify: enter the dev store's `myshopify.com` address and the access token (founder types it). WooCommerce: founder types the keys. Open `/revenue` | Order summary for the last 30 days; voided and refunded Shopify orders excluded. A wrong store address is refused with a clear message. SHOPLINE scopes are `read_products`, `read_orders` |

### Gaps found while deriving the list

| Gap | Detail |
|---|---|
| Payments (Dodo) and the Telegram founder channel are integrations but have no D number here | Covered by A2 and A5 |
| Google Ads | A tile exists (`google_ads`, OAuth) and `GOOGLE_ADS_CUSTOMER_ID` exists in the environment list, but the Google consent scopes in the code contain no Google Ads scope. T27 says Google Ads delivery data is still to be added. Expect the tile to connect a Google account without ads data. [CONFIRM what the tile should promise] |
| SEMrush, Mailchimp, Klaviyo, Meta Pixel, Hotjar | Tiles of type "API key". Each name appears in one backend file only. Depth of the integration is unknown: test by entering a test key (founder types it) and record whether any screen shows data from it |
| Snapchat Ads, X Ads, Amazon, Noon, SMS, Telegram | Tiles marked roadmap. Expect a roadmap state and no connect action |
| Landing page says "10 LIVE AT LAUNCH · 4 ON ROADMAP" | The connect screen has more than 14 tiles and 6 roadmap tiles. The landing figure does not match the screen. See defect `D-landing-unverified-numbers.md` |
| TikTok and YouTube publishing | Not built (T28). Both need platform app review before real uploads. Packs: `cowork-output/app-review-packs/` |
| Privacy policy lists Mailchimp, Klaviyo, SEMrush, Shopify, WooCommerce as connectable | Consistent with the tiles; depth unverified as above |

---

## What Cowork can do alone and what needs the founder

| Script | Founder must be present for |
|---|---|
| G2, G2b | Typing the password, reading the phone, approving in `/admin`, Supabase webhook log |
| CRM connect | Signing in at each CRM |
| A2 | Typing the test card, Dodo dashboard |
| A5 | Admin sign-in, Telegram |
| D2 to D12 | Signing in at each platform, confirming each publish |

Cowork prepares the browser tab, reads the screens, takes screenshots, compares with the expected column and writes the log and the defect files.
