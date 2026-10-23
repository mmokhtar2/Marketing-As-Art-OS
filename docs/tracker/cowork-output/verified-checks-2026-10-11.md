# Verified checks — 11 October 2026 (Cowork, second pass)

The founder asked that everything checkable be checked directly. Each line below was read today from the named system. Variable NAMES were read on Render; no secret value was viewed. Two non-secret flags were read (`DODO_PAYMENTS_ENVIRONMENT`, `META_ENABLE_PAGE_PUBLISHING`) plus `PYTHON_VERSION`. All SQL was read-only and returned counts and metadata, no personal data.

## 1. GitHub Actions on `main` (commit `26b5ed0`)

| Workflow / job | Result |
|---|---|
| CI > Backend tests (pytest) | success |
| CI > Frontend (typecheck, lint, unit tests, build): every step including Lint and Build | success |
| CI > Frontend end-to-end (Playwright, mocked services) | success |
| "Playwright Tests" (`playwright.yml`) | failure on every run since at least 29 September. This is the dead workflow T40 removes |

Note: CI's Build step passes on `main`, while Claude Code's local build failed on `/brand-dna`. The T37 fix is still correct (the page should not depend on build-time variables), but `main` is not red on CI because of it.

## 2. Render, service `marketing-as-art-backend` (83 variables)

| Question | Answer |
|---|---|
| `ALERT_WEBHOOK_URL` | **Not set.** Optional: critical alerts already go to Telegram (`alerts.py` calls `telegram_bot.notify_critical`). Only needed if you want Slack or Discord alerts too; the value would be an incoming-webhook URL you create in Slack or Discord |
| `OPENROUTER_API_KEY` | Set (also `OPENROUTER_MODEL`). So the unfunded third provider is still in the chain (decision G6) |
| `META_ENABLE_PAGE_PUBLISHING` | Set, value `true` |
| `PYTHON_VERSION` | `3.11.9` (closes T11's Render question at the variable level) |
| `ANTHROPIC_API_KEY`, `CLAUDE_API_KEY`, `SENDGRID_API_KEY`, `HUGGINGFACE_TOKEN`, `DATAFORSEO_LOGIN`, `DATAFORSEO_PASSWORD`, `REDIS_URL` (beyond config) | Set on Render, but **no backend code reads them**. Unused keys. Anthropic and SendGrid are therefore not processors: the privacy policy should drop them. Safe to delete from Render |
| `UPSTASH_REDIS_REST_URL` / `_TOKEN` | Set and read by `cache.py`: Upstash is live |
| `APIFY_API_TOKEN`, `SERPAPI_KEY`, `GEMINI_API_KEY`, `GOOGLE_CLOUD_API_KEY` | Set and read by code: live |
| `TWILIO_*`, `MAA_NOTIFY_SMS`, `MAA_NOTIFY_WHATSAPP` | Not set: SMS and WhatsApp founder alerts are off |
| `MAA_CONNECTOR_SECRET` | Not set: the connector route is public, rate-limited only (decision E3) |
| `BACKEND_URL`, `MAA_CUSTOMER_EMAIL_REPLY_TO`, `GOOGLE_OAUTH_REDIRECT_URI`, `TIKTOK_REDIRECT_URI` | Not set: code defaults apply |
| `DODO_PRODUCT_IDS`, `DODO_PRODUCT_TIER_MAP`, `DODO_CHECKOUT_BASE` | **Not set.** See section 4 |
| `DODO_PAYMENTS_ENVIRONMENT` | `Test_mode` (capital T). See section 4 |

Processors confirmed from Render plus code: Supabase, Render, Vercel, NVIDIA, Groq, OpenRouter (configured, unfunded), Google (Gemini, Cloud APIs, Analytics), Dodo Payments, Resend, Upstash, Apify, SerpApi, Telegram, Meta (WhatsApp Cloud API). Not processors: Anthropic, SendGrid, Twilio, DataForSEO (no code reads its key).

## 3. Supabase project `ftqbsvzwcwnvonyobgmn`

| Question | Answer |
|---|---|
| Plan | **Free.** No automatic backups, project pauses after 1 week of inactivity, no SAML. `T34-saml-plan.txt` answer is `no` |
| Site URL | `https://www.biaaai.com` |
| Old redirect entries | **Still present:** `https://www.marketingasart.art/**` and `https://www.marketingasart.art/auth/callback`. Also `http://localhost:3000/**` and four `vercel.app` patterns. New ones present: `https://www.biaaai.com/**`, `https://biaaai.com/**` |
| T03: accounts held | None. 14 rows in `user_profiles`, all `active` |
| T38: `webhook_events.created_at` | Exists |
| Migrations 018 to 021 | Their tables exist: `founder_notifications`, `review_questions`, `customer_emails`, `telegram_updates`, `telegram_actions`, `telegram_audit`, `telegram_settings` |
| G1: database webhook on `user_profiles` | **Does not exist.** The only trigger on the table is `guard_profile_billing_columns`. `founder_notifications` has 0 rows: no sign-up alert has ever been recorded in production |
| `guard_profile_billing_columns` | Its source references `account_status`, `approved_at`, `plan_tier`, `access_expires_at`, so a customer cannot approve or upgrade themselves through the browser despite the broad row policy |
| T07: saved rules that can never run | 0 |
| T05: `logs` rows with no user id | 302 rows exist, but the live policy is now `user_id = auth.uid()::text` with no "OR user_id IS NULL", so they are not visible to customers. The screen-inventory note is out of date for `logs`. `mission_logs` and `model_performance` still have "OR user_id IS NULL" (0 null rows in `mission_logs`) |
| `customer_emails` | 0 rows: no customer email has been sent by the app |
| `oauth_tokens` / `crm_integrations` | 1 row / 0 rows. T13's backfill will touch 1 row |
| RLS | On for all 97 public tables. 71 policies. 30 tables have no policy (service role only), including `brands`, `oauth_tokens`, `webhook_events`, `payment_orphans` |
| T31 | `daily_kpi_snapshots` does not exist; the table is `kpi_snapshots`. 4 accounts, at most 5 days each, latest 2 October. **T31 is BLOCKED** |
| T17 | The usage table is `usage_events` |

The six REQUEST.sql outputs are saved in `docs/tracker/founder-inputs/` (repository root): `T14-rls-tables.txt`, `T14-policies.txt`, `T18-columns-user_profiles.txt`, `T18-columns-brands.txt`, `T17-columns-usage.txt`, `T31-snapshot-count.txt`. The founder no longer needs to run them.

## 4. Dodo: production is NOT in test mode (corrects G5 and A3)

| Fact | Source |
|---|---|
| Dodo dashboard: "Live payments are active. Verification is complete." Product Information, Personal Information and Bank Verification all Approved. Verified as an individual | Dodo dashboard, Verification page |
| One webhook endpoint exists, in Live Mode: `https://marketing-as-art-backend.onrender.com/api/webhooks/dodo`, enabled, created 10 August | Dodo dashboard, Developer > Webhooks |
| `billing.py`: with `DODO_CHECKOUT_BASE` unset, checkout goes to `https://checkout.dodopayments.com` (the LIVE host) using built-in LIVE product ids, and plan changes call `https://live.dodopayments.com` | Code on `main` |
| `DODO_PAYMENTS_ENVIRONMENT` is read only by the webhook module for a log message. It does not switch checkout or the API host | Code on `main` |

Consequence: a customer who picks Growth or Pro today is sent to a **live** checkout and can be charged. The task file's statement "Dodo is in test mode in production" is wrong in effect. The A2 test script must not be run against production as written: it would take real money. To test safely, set `DODO_CHECKOUT_BASE=https://test.checkout.dodopayments.com` and `DODO_PRODUCT_IDS` to test-mode product ids on a non-production service, or accept a real charge and refund it.

Not checkable without viewing a secret: whether `DODO_PAYMENTS_API_KEY` and `DODO_PAYMENTS_WEBHOOK_SECRET` on Render are the live-mode ones. If the secret is the test one, a live payment is taken and the plan is never granted (it lands in Unattributed payments). `webhook_events` holds 1 row in total.

## 5. Corrections to earlier Cowork outputs

- `decision-briefs/G5-dodo-live.md`, `ops-checklists.md` section 4, `live-test-scripts.md` A2 and `legal-drafts/README-for-lawyer.md` item 1 to 3 were written before these checks. Where they say production is in test mode or that Dodo verification is pending, this file is right.
- `not-verified-register.xlsx`: T03 held accounts, T38 column check, T07 rules, T10 and T12 CI rows are now verified as above.
- `founder-input-guide.md`: the six queries are done.

## 6. Follow-up, 11 October 15:30 (Dubai)

**Supabase redirect list: done.** Removed, with the founder's yes: `http://localhost:3000/**`, `https://www.marketingasart.art/**`, `https://www.marketingasart.art/auth/callback`. Checked after a reload: 7 entries remain (five `vercel.app` patterns, `https://www.biaaai.com/**`, `https://biaaai.com/**`).

**Dodo dashboard, both modes (read only; no secret viewed, nothing changed):**

| Fact | Live Mode | Test Mode |
|---|---|---|
| Webhook endpoint to `/api/webhooks/dodo` | Exists, created 10 August | Exists, created 23 August |
| Messages ever sent | None ("No messages yet") | One: `payment.succeeded`, 23 August |
| Delivery of that message | n/a | Failed several times on 24 and 25 August, then **Succeeded** on 25 August at 6:13 and 6:14 |
| Volume, last 30 days | $0.00, no data | not read |

The database has exactly one `webhook_events` row, created 25 August 06:14 UTC. The minute matches the successful test-mode delivery; the dashboard's time zone was not confirmed. The backend only stores an event after its signature verifies.

**Conclusion (inference, not a reading of the secret):** on 25 August the `DODO_PAYMENTS_WEBHOOK_SECRET` on Render was the TEST-mode endpoint's secret. Nothing shows it was changed since. The checkout, however, points at LIVE (section 4). If that is still the state, a live payment would be charged, its webhook would fail signature verification, and the plan would not be granted. No live payment has happened yet: live volume is $0 and no live webhook message exists. All 14 accounts are on `free_trial`; `subscriptions` and `payment_orphans` are empty.

Not checked: whether the live products in Dodo carry the product ids built into `billing.py`.

## 7. Dodo test-mode products created, 11 October 15:40 (Dubai)

Test mode had no products. Created with the founder's yes, prices from `plans.py`, monthly, category SaaS:

| Key in `DODO_PRODUCT_IDS` | Product (test mode) | Price | Trial | Id |
|---|---|---|---|---|
| `growth` | GROWTH (Test) | $799 | none | `pdt_0NpVK6p32hJhddjtmmCpW` |
| `growth_trial` | GROWTH - Free Trial (Test) | $799 | 7 days, free | `pdt_0NpVLA94uJpaMdnZUrpzS` |
| `pro` | PRO (Test) | $1,899 | none | `pdt_0NpVKpgO342h4iRnyQbVd` |
| `pro_trial` | PRO - Free Trial (Test) | $1,899 | 7 days, free | `pdt_0NpVLL86AmP1jwV09rBUm` |

Live-mode products (not touched): ids match the defaults in `billing.py`. Prices differ from the site for the two trial products: "GROWTH - Free Trial" is $499 and "PRO / AGENCY - Free Trial" is $1,299, against $799 and $1,899 on the site and in `plans.py`. "CREATOR" ($399) and "CREATOR Free Trial" ($199) are still active although the tier is retired.

**Not done: Render.** Adding the two variables below was blocked for this session because it redeploys production. Until they are set, checkout still points at LIVE.

```
DODO_CHECKOUT_BASE=https://test.checkout.dodopayments.com
DODO_PRODUCT_IDS={"growth":"pdt_0NpVK6p32hJhddjtmmCpW","growth_trial":"pdt_0NpVLA94uJpaMdnZUrpzS","pro":"pdt_0NpVKpgO342h4iRnyQbVd","pro_trial":"pdt_0NpVLL86AmP1jwV09rBUm"}
```
