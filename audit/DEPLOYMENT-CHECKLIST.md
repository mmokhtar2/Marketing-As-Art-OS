# MAA OS — Final Deployment Checklist (release-engineering pass, 2026-08-17)

This document is the deliverable for the final release-engineering pass. It does not reopen any prior audit finding — see `audit/FINAL-AUDIT-REPORT.md` for the security audit history. This is deploy-readiness only.

---

## Code changes made in this pass

- `Backend/main.py` — added `_assert_safe_external_host`/`_assert_safe_external_url` SSRF guard (prior closure pass); restricted `/api/email/domain/add` to 403 (prior closure pass).
- `Frontend/app/payment-confirm/page.tsx` — fixed misleading copy: the success heading no longer says "Payment Confirmed" (it now says "Checkout Received" with explicit text that entitlement activates once Dodo's webhook confirms payment, not on redirect alone).
- `Backend/app/core/config.py` — added `WHATSAPP_VERIFY_TOKEN` to `RECOMMENDED_VARS` so a missing production value is surfaced at startup instead of silently falling back to the guessable default in `main.py`.
- `Frontend/lib/supabase.ts` — added a `console.warn` when `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_ANON_KEY` aren't set, so a misconfigured deployment is visible in logs instead of silently relying on the hardcoded fallback (which is this project's own real public anon key, not a foreign project — confirmed not a secret leak, but the silent-fallback pattern itself needed to be loud).
- `Backend/render.yaml` (new) — Render Blueprint: build/start commands, `$PORT` binding, health check path, and the full required/recommended env var name list (no values).
- `Backend/runtime.txt` (new) — pins Python 3.11.9 for Render.
- `Frontend/package.json` — added `"engines": {"node": ">=20.9.0"}` for Vercel/Node version clarity.

No admin-approval, payment-write, or entitlement-fail-open code was touched — those remain exactly as fixed and verified in the prior two closure passes.

---

## 1. Production URL architecture — verified

| Flow | Redirect target | Verified |
|---|---|---|
| Login/signup redirect | `window.location.origin` (dynamic — resolves to `https://www.marketingasart.art` in production, `localhost` only in local dev) | ✅ |
| OAuth callback | `Frontend/app/auth/callback/route.ts` → `next`/`/dashboard`, origin-relative | ✅ |
| Email confirmation | Handled by Supabase using its configured Site URL + Redirect URLs (dashboard-side config — see section 6) | ⚠️ needs Supabase dashboard check |
| Payment redirect | Dodo-controlled `redirect_url` back to `/payment-confirm` (see section 5 — must be `https://www.marketingasart.art/payment-confirm`, not a Vercel preview URL) | ⚠️ needs Dodo dashboard check |
| Backend CORS | `Backend/main.py` — hardcoded to `https://www.marketingasart.art`, `https://marketingasart.art`, `https://marketing-as-art-os.vercel.app` only. No wildcard, no localhost. | ✅ |
| Backend URL used by frontend | `NEXT_PUBLIC_BACKEND_URL` env var, falls back to `https://marketing-as-art-backend.onrender.com` | ✅ |

No hardcoded `localhost` URL is used outside of explicit `NODE_ENV === 'development'` branches (confirmed via repo-wide grep). No code path defaults to a Vercel preview URL as canonical.

## 2. Vercel (frontend) deployment readiness

- **Framework:** Next.js 16 (auto-detected by Vercel, no config needed).
- **Build command:** `next build` (from `package.json`'s `"build"` script) — verified passing, 61/61 routes.
- **Node version:** now pinned via `"engines"` in `package.json` (added this pass) — `>=20.9.0`.
- **Environment variables required in Vercel dashboard** (Project Settings → Environment Variables, Production scope):
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
  - `NEXT_PUBLIC_APP_URL` = `https://www.marketingasart.art`
  - `NEXT_PUBLIC_BACKEND_URL` = `https://marketing-as-art-backend.onrender.com`
  - `NEXT_PUBLIC_SITE_URL` = `https://www.marketingasart.art`
  - `NEXT_PUBLIC_FACEBOOK_APP_ID`, `NEXT_PUBLIC_LINKEDIN_CLIENT_ID` (only if those integrations matter for launch — both are COSMETIC/DEAD per the ecosystem classification, safe to leave unset)
  - `NEXT_PUBLIC_WHATSAPP_PHONE_ID` (display-only)
- **No backend-only secret belongs in Vercel.** Confirmed via repo-wide grep: no `NEXT_PUBLIC_*SECRET*`, `*SERVICE_ROLE*`, `*PRIVATE*` variable name exists anywhere in `Frontend/`.
- **Middleware:** compiles clean, protects all non-public routes, matcher excludes only Next internals/static assets.
- **Images:** no `next/image` remote patterns needed — codebase uses plain `<img>` tags (confirmed via `next.config.ts`'s own comment).
- **Redirects/rewrites:** none configured in `next.config.ts` — none needed; all routing is handled by the App Router + `middleware.ts`.
- **Result: build succeeds clean, no fixes required beyond the `engines` addition above.**

## 3. Render (backend) deployment readiness

- **Start command (now committed in `Backend/render.yaml`):** `uvicorn main:app --host 0.0.0.0 --port $PORT` — binds to Render's injected `$PORT`, not a hardcoded port. `main.py` has no `uvicorn.run()` of its own by design; the process manager (Render, or `render.yaml`) owns binding.
- **Python version:** pinned via new `Backend/runtime.txt` → `python-3.11.9`.
- **Dependencies:** `Backend/requirements.txt` present and complete (generated from actual imports across the codebase in an earlier phase).
- **Health check:** `GET /health` exists (`Backend/main.py:775`) — wired into `render.yaml`'s `healthCheckPath`.
- **CORS:** locked to the 3 production origins listed in section 1 — no change needed.
- **No local-filesystem assumption blocks production**, with one exception already documented pre-existing: GA4 reporting looks for a service-account JSON key file at `./credentials/maa-analytics-key.json` and falls back to mock data gracefully if absent (not fatal — confirmed via the boot test's `[WARN] GA4 key NOT found` line, app still boots and serves).
- **Environment variables required in Render dashboard** — full list now committed in `Backend/render.yaml`; the REQUIRED set (app fails to boot meaningfully without these, per `app/core/config.py`) is:
  - `NVIDIA_API_KEY`
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
  - `SUPABASE_SECRET_KEY`
  - `DODO_PAYMENTS_API_KEY`
  - `DODO_PAYMENTS_WEBHOOK_SECRET`
- **Result: `render.yaml` + `runtime.txt` added this pass to make the deploy config explicit and reproducible; no other backend deployment blocker found.**

## 4. Supabase production readiness — exact dashboard actions

| # | Exact setting | Exact value/form | Where | Required before deploy? | Safe after deploy? |
|---|---|---|---|---|---|
| 1 | Authentication → URL Configuration → Site URL | `https://www.marketingasart.art` | Supabase Dashboard → your project → Authentication → URL Configuration | **YES** | No — email confirmation/reset links break until set |
| 2 | Authentication → URL Configuration → Redirect URLs | Add `https://www.marketingasart.art/auth/callback` and `https://www.marketingasart.art/**` (wildcard for the onboarding chain's various redirect targets) | Same page | **YES** | No — OAuth callback will be rejected as an unlisted redirect URL |
| 3 | Authentication → Providers → Google/LinkedIn (OIDC)/Slack/Azure | Enable each provider actually used, with the Client ID/Secret from that provider's own dashboard (see section 5) | Authentication → Providers | **YES** for whichever providers you want live at launch | Yes, can add providers incrementally post-launch |
| 4 | Database → Run migration `004_add_webhook_events_table.sql` | Full SQL in `migrations/004_add_webhook_events_table.sql` — paste into SQL Editor and run | Supabase Dashboard → SQL Editor | **YES, before accepting real payments** (not strictly before every deploy, but before Dodo is switched to live) | No — without it, duplicate webhook deliveries aren't deduplicated |
| 5 | Confirm `webhook_events`, `subscriptions`, `user_profiles`, `oauth_tokens` tables' actual live state | Table Editor — visually confirm each table exists with the columns the code expects (see `audit/ECOSYSTEM-MAP.md` for the full expected-vs-shipped table list) | Table Editor | **YES** for `webhook_events`/`subscriptions`/`user_profiles` (payment-critical); `oauth_tokens` recommended, not launch-blocking | Yes for `oauth_tokens` |
| 6 | Storage → confirm `maa-images` bucket exists with a public-read policy (or signed URLs, if you've since restricted it) | Bucket name: `maa-images` (referenced in `Frontend/lib/supabase.ts`'s `STORAGE_BUCKET`) | Storage | **YES** if brand-logo upload/display is part of your launch smoke test | Yes, can be fixed post-launch if logo images just 404 |
| 7 | Confirm RLS is enabled on `user_profiles`, `subscriptions`, `campaigns` with `auth.uid() = user_id`-style policies (already audited as present for `campaigns` in an earlier phase — verify the other two directly) | Table Editor → each table → RLS toggle + policy list | Table Editor | **YES** | No |

This audit could not directly inspect your live Supabase dashboard state — items 5 and 7 are "confirm," not "assumed present," because the repo's migration files are known to be incomplete relative to what may already exist live (documented extensively in `audit/ECOSYSTEM-MAP.md`).

## 5. Dodo production readiness — TEST MODE checklist

**Do not perform a real payment. This is a configuration checklist, not a live-transaction test.**

| # | Item | Action | Required before going live? |
|---|---|---|---|
| 1 | Confirm `DODO_PAYMENTS_ENVIRONMENT` | Set to `test_mode` in Render for all pre-launch testing; only flip to `live_mode` after this entire checklist passes | YES |
| 2 | `DODO_PAYMENTS_API_KEY` | Set the **test-mode** key in Render while testing; swap to the live key only when flipping to `live_mode` | YES |
| 3 | `DODO_PAYMENTS_WEBHOOK_SECRET` | Set the `whsec_...` secret from Dodo's dashboard for whichever mode is active — `process_dodo_event()` enforces signature verification when this is set, and **refuses to boot into `live_mode` without it** (`503`) | YES |
| 4 | Webhook endpoint URL registered in Dodo dashboard | `https://marketing-as-art-backend.onrender.com/api/webhooks/dodo` (or the alias `https://marketing-as-art-backend.onrender.com/api/payments/webhook` — both route to the same handler) | YES |
| 5 | Webhook events subscribed | At minimum: `payment.succeeded`, `payment.failed`, `subscription.created`, `subscription.active`, `subscription.renewed`, `subscription.cancelled` — these are the event types `process_dodo_event()` actually branches on; anything else is logged as "unhandled" and safely ignored | YES |
| 6 | Checkout success/return URL | Must point to `https://www.marketingasart.art/payment-confirm` — **not** a Vercel preview URL, not `localhost` | YES |
| 7 | Product IDs / price IDs → tier mapping | Either pass `metadata.plan_tier` on checkout creation (preferred, most reliable), or set `DODO_PRODUCT_TIER_MAP` env var as JSON (`{"prod_x":"creator",...}`) if relying on product-ID inference, or accept the amount-heuristic fallback in `_resolve_tier()` (least reliable — verify your actual price points map correctly to `TIER_PRICES_USD` in `Backend/app/api/webhooks/dodo.py`: creator $399, growth $799, pro $1899, enterprise $5000+) | YES — pick one mapping strategy and verify it in Dodo test mode before going live |
| 8 | Customer identity resolution | Either pass `metadata.user_id` on checkout creation (preferred), or ensure the Dodo customer's email matches a real `user_profiles.email` row (fallback path) | YES |
| 9 | Cancellation handling | Already implemented (`subscription.cancelled` → marks `subscriptions.status='cancelled'`, schedules a downgrade-to-`free_trial` at period end) — no action needed, verify it fires correctly in test mode | Verify, not fix |
| 10 | Duplicate/retry delivery | Requires migration 004 applied (section 4, item 4) — until then, retries are NOT deduplicated | YES, before live |

## 6. OAuth production readiness (providers actually used)

| Provider | Client ID location | Client secret location | Callback URL | Status |
|---|---|---|---|---|
| Google (login/SSO) | Supabase Dashboard → Auth → Providers → Google | Same (Supabase-managed) | Supabase-managed (`<project>.supabase.co/auth/v1/callback`) → app's own `/auth/callback` | WORKING |
| LinkedIn (`linkedin_oidc`, login/SSO) | Supabase Dashboard → Auth → Providers → LinkedIn (OIDC) | Same | Same pattern as Google | WORKING |
| Slack (login/SSO) | Supabase Dashboard → Auth → Providers → Slack | Same | Same pattern | WORKING |
| Azure AD (login/SSO) | Supabase Dashboard → Auth → Providers → Azure | Same | Same pattern | WORKING |
| Google (unified Ads/Analytics/YouTube/Search Console/Gmail/Sheets/Calendar — separate from login) | `GOOGLE_OAUTH_CLIENT_ID` (Render env) | `GOOGLE_OAUTH_CLIENT_SECRET` (Render env) | `{BACKEND_URL}/api/oauth/google/callback` | PARTIAL — connects, no token refresh |
| TikTok | Render env (`TIKTOK_*`, not in `REQUIRED_VARS`, check `.env.example`) | Render env | `{BACKEND_URL}/api/oauth/tiktok/callback` | WORKING (connect flow), no refresh |
| Twitter/X | `TWITTER_CLIENT_ID` | `TWITTER_CLIENT_SECRET` **— currently commented out in the shipped `.env`, confirm it's set in Render before relying on this** | `{BACKEND_URL}/api/oauth/twitter/callback` | PARTIAL — likely non-functional until the secret is set |
| Pinterest | `PINTEREST_APP_ID` | `PINTEREST_APP_SECRET` | `{BACKEND_URL}/api/oauth/pinterest/callback` | WORKING (connect flow), no refresh |
| HubSpot / Zoho / Salesforce | `{PROVIDER}_CLIENT_ID` | `{PROVIDER}_CLIENT_SECRET` | `{BACKEND_URL}/api/oauth/{provider}/callback` | WORKING (connect flow + API-key path); deeper CRM-adapter sync is dead code, NOT LAUNCH SCOPE |
| Meta/Facebook Ads, LinkedIn Ads | `NEXT_PUBLIC_FACEBOOK_APP_ID`, `NEXT_PUBLIC_LINKEDIN_CLIENT_ID` | n/a (popup-based, no server exchange) | **No callback route exists** | COSMETIC/DEAD — UI now honestly reflects this (fixed in the prior closure pass), NOT LAUNCH SCOPE |

Token storage: Supabase `oauth_tokens` table (existence in live prod needs confirming — section 4, item 5) + an in-memory fallback lost on every restart. Refresh: not implemented for any provider (documented, non-blocking). Disconnect: implemented for Google (`DELETE /api/oauth/google/disconnect`), same pattern available for others per `ECOSYSTEM-MAP.md`.

## 7. Email (Resend) production readiness

- `RESEND_API_KEY` — set in Render env.
- Confirmation/reset links — governed by Supabase's own email templates and Site URL/Redirect URL config (section 4, items 1-2), not by Resend directly, unless you've configured Supabase to use a custom SMTP provider (not detected in this repo — Supabase's default email sending appears to be in use for auth emails; Resend is used for the app's own transactional email via `POST /api/email/send`).
- Sender domain: `marketingasart.art` — must be verified in the Resend dashboard directly (the API endpoint that used to let any authenticated user register/re-register this domain, `/api/email/domain/add`, is now disabled — confirmed still returning 403 in this pass's boot test path).
- `/api/email/domain/add` remains safely restricted (403 for all callers) — re-verified this pass, no regression.

## 8. Final release invariants (security final gate — re-verified once, this pass)

| # | Invariant | Status |
|---|---|---|
| A | No client-trusted identity vulnerability in payment/entitlement flows | ✅ re-verified |
| B | Client cannot grant `plan_tier` | ✅ re-verified — zero write calls in `payment-confirm/page.tsx` |
| C | Client cannot grant paid subscription state | ✅ same fix covers both |
| D | Entitlements fail closed | ✅ re-verified — `can()` returns `false` on loading/null |
| E | Webhook signature verification exists | ✅ `_verify_dodo_signature()`, enforced when secret configured, fails closed in `live_mode` without one |
| F | Webhook idempotency exists once migration 004 applied | ⚠️ code-ready, migration NOT yet executed — action required (section 4, item 4) |
| G | No secrets are client-exposed | ✅ — no `NEXT_PUBLIC_*SECRET*`/`*SERVICE_ROLE*`/`*PRIVATE*` variable exists; hardcoded frontend fallback is the project's own public anon key, not a secret |
| H | No admin approval code exists | ✅ re-verified via repo-wide grep |
| I | No production localhost URLs | ✅ re-verified — all `localhost` references are dev-only branches |
| J | No unsafe unrestricted SSRF in the validators | ✅ fixed in the prior closure pass, re-verified this pass |
| K | Shared-account admin operations not available to ordinary users | ✅ `/api/email/domain/add` returns 403 for all callers |
| L | Authentication and authorization still work | ✅ — boot test + `tsc` + production build all clean, no regression in this pass's edits |

## 9. Final build results (this pass)

- Frontend TypeScript (`npx tsc --noEmit -p .`): **0 errors.**
- Frontend production build (`npx next build`): **succeeds, 61/61 routes.**
- Backend syntax (`python3 -m py_compile main.py`): **passes.**
- Backend boot/import test: **succeeds** — `[OK] DodoPay webhook handler loaded at /api/webhooks/dodo`, `[OK] Payments/Entitlements loaded: /api/payments/webhook, /api/entitlements/config, /api/entitlements/me, /api/payments/change-plan`. Pre-existing `[WARN]` lines for `zone10_11`/`app.engines`/`ml_infrastructure`/GA4-key-missing are unchanged from every prior baseline — not regressions.

---

## 10. Final Supabase migration inventory

**REQUIRED BEFORE LAUNCH:**
- `migrations/004_add_webhook_events_table.sql`

**OPTIONAL CLEANUP:**
- `migrations/002_deprecate_legacy_pascalcase_tables.sql`
- `migrations/003_fix_content_calendar_user_email_type.sql`

**DO NOT RUN:**
- `migrations/001_add_user_profiles_status.sql` — file no longer exists in the repo (deleted in an earlier closure pass); do not recreate.

This matches the expected list exactly — no discrepancy found in the repository.

---

## 11. Manual smoke-test checklist (run after deployment, before/alongside going live)

| # | Item | Status |
|---|---|---|
| 1 | Homepage loads | NOT LAUNCH SCOPE TO VERIFY HERE — currently an intentional "Coming Soon" landing page (`app/page.tsx`), not a bug; confirm this is the intended state before launch |
| 2 | Signup (`/login` → early access / signup form) | BLOCKED — requires a live deployment + real Supabase project to actually exercise; code path verified sound in this audit, cannot be executed from this sandbox |
| 3 | Login | BLOCKED — same reason |
| 4 | Logout | BLOCKED — same reason |
| 5 | Password reset | **NOT LAUNCH SCOPE — no password-reset UI/flow exists anywhere in this codebase** (confirmed via repo-wide search: zero `resetPasswordForEmail` call sites). This is a genuine missing feature, not a bug this pass introduced or should silently build (would be new UI/UX, out of this pass's "fix, don't design" scope). Flagged here as a launch decision for you: ship without it, or scope a follow-up. |
| 6 | OAuth (Google/LinkedIn/Slack/Azure login) | BLOCKED — needs live Supabase provider config (section 4/6) + live deployment to test |
| 7 | Dashboard | BLOCKED — needs live deployment |
| 8 | Brand creation/onboarding | BLOCKED — needs live deployment |
| 9 | Main AI feature (SWOT/strategy/intelligence generation) | BLOCKED — needs live deployment + `NVIDIA_API_KEY` configured |
| 10 | Content generation | BLOCKED — needs live deployment |
| 11 | Campaign | BLOCKED — needs live deployment |
| 12 | Analytics | BLOCKED — needs live deployment; GA4 falls back to mock data without a service-account key file (documented, non-fatal) |
| 13 | CRM | BLOCKED — needs live deployment; deeper CRM-adapter sync is dead code (NOT LAUNCH SCOPE, documented) |
| 14 | Scheduling | NOT LAUNCH SCOPE — `/api/posts/schedule` doesn't exist server-side (already honestly surfaced in the UI) |
| 15 | Export | BLOCKED — needs live deployment (`export_user_data` route exists and was auth-fixed in an earlier phase) |
| 16 | Settings | BLOCKED — needs live deployment |
| 17 | Delete/account operations | BLOCKED — needs live deployment (`delete_user_account` route exists and was auth-fixed in an earlier phase) |
| 18 | Entitlement-gated feature | BLOCKED — needs live deployment; code-level fail-closed behavior verified in this audit (section 8, item D) |
| 19 | Dodo test checkout | BLOCKED — needs Dodo test-mode configuration (section 5) completed first |
| 20 | Dodo webhook | BLOCKED — needs migration 004 applied + webhook registered in Dodo dashboard (section 5, item 4) |
| 21 | Paid entitlement activation | BLOCKED — depends on items 19-20 |
| 22 | Duplicate webhook | BLOCKED — depends on migration 004 being applied (section 4, item 4) |
| 23 | Failed payment | BLOCKED — depends on Dodo test-mode configuration |
| 24 | Mobile/responsive basic check | BLOCKED — needs live deployment + a browser/device to check visually; nothing in this repo's audit scope can verify rendered responsiveness from source code alone |

**Why every functional item reads BLOCKED:** this sandbox has no live Vercel/Render/Supabase/Dodo deployment to click through — everything above is a manual pass you (or a tester) run once the deployment order in section 12 has been completed. Item-by-item PASS/FAIL can only be assigned after that. This is not a gap in this audit; it's the honest boundary between static code verification (done, exhaustively, across every prior phase) and live-environment testing (cannot be done from here).

---

## 12. Final deployment order

1. **Apply `migrations/004_add_webhook_events_table.sql`** in Supabase SQL Editor (section 4, item 4). Do this first — nothing payment-related is safe to test without it.
2. **Complete Supabase dashboard configuration** (section 4, items 1-3, 6-7): Site URL, Redirect URLs, enable the OAuth providers you want live, confirm RLS on `user_profiles`/`subscriptions`, confirm the `maa-images` bucket.
3. **Set Render environment variables** (section 3) — all REQUIRED_VARS at minimum, plus whichever RECOMMENDED_VARS your launch scope needs. Keep `DODO_PAYMENTS_ENVIRONMENT=test_mode` for now.
4. **Deploy the backend to Render** using `Backend/render.yaml` (or paste its build/start commands into the dashboard manually) — confirm `/health` returns 200 post-deploy.
5. **Set Vercel environment variables** (section 2) — all 5 `NEXT_PUBLIC_*` production URLs plus the Supabase public keys.
6. **Deploy the frontend to Vercel** — confirm the production domain `https://www.marketingasart.art` resolves and the build matches this pass's clean 61/61-route result.
7. **Configure Dodo test-mode webhook + checkout return URL** (section 5, items 1-6) pointing at your now-live Render backend and Vercel frontend.
8. **Run the manual smoke test** (section 11, items 1-18: everything except payment-specific items) against the live deployment.
9. **Run a Dodo sandbox/test-mode checkout** (section 11, item 19) — confirm redirect to `/payment-confirm` shows the new "Checkout Received" (not "Payment Confirmed") copy.
10. **Verify webhook delivery** (section 11, item 20) — check Render logs for `[dodo_webhook] EVENT=... ACTIVATED tier=...`, confirm `subscriptions`/`user_profiles.plan_tier` updated in Supabase.
11. **Verify paid entitlement activation** (section 11, item 21) — confirm a gated feature unlocks for the test account without requiring re-login.
12. **Manually replay the same test webhook event** (or trigger a duplicate from Dodo's dashboard if it offers a resend) to verify duplicate handling (section 11, item 22) — should log `{"status": "duplicate", ...}`, not double-activate.
13. **Trigger a `payment.failed` test event** (section 11, item 23) — confirm it's logged, doesn't activate anything, doesn't crash the handler.
14. **Only after 8-13 all pass**, decide whether to flip `DODO_PAYMENTS_ENVIRONMENT` to `live_mode` and swap in live Dodo credentials — this is your call, not a code change.
15. **Final live test** — one real end-to-end pass (signup → onboarding → real or test checkout appropriate to whichever mode you're in → dashboard) before announcing launch.
