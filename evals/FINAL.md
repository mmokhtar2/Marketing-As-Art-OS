# Final results

Branch `plan/maa-os-checks-and-fixes`, PR https://github.com/mmokhtar2/Marketing-As-Art-OS/pull/27 (draft, not merged).

**Status: in progress.** The 2026-11-13 version of this file (12 pass, 72 blocked, no live logins) is replaced. Every
result below comes from live runs listed in `evals/final_runs.txt`:

- backend: this branch, run locally on port 8830 (`MAA_BACKEND_URL=http://127.0.0.1:8830`);
- logins: the Gymshark pilot account and the second eval account (`second` in the harness, brand id
  `d19e52b0-4f38-4c12-a72e-8e4d29b1099f`; its saved profile is the synthetic legal-services brand "Harbour & Finch
  Legal", Canada), signed in through Supabase;
- judge: `mistralai/mistral-large-4-1t-a52b`;
- one test file at a time (`pytest evals/<file> --runs=N`), never the whole suite in one process.

A check is `PASS` only when every row (brand x run) passed. `BLOCKED` means it could not run and is **not** a pass.
The PLAN.md section 8 stop condition is not yet met: the stages below marked "not run yet" still have to run, and every
stage still needs `--runs=3`.

## Stage order and state

| Stage | State |
|---|---|
| test_strategy | run 1 green (16/16 rows); ST7 re-run with the render check (`20261116-200803`, 4/4): the server's PDF is Latin-only by design, so no page had Arabic and the judge was not called (the check proves nothing is broken, not that Arabic renders) |
| test_campaigns | run 1 green after three fixes (CA7, CA8 and the Arabic bug below); CA8 is also a [JUDGE] check and passed with the judge |
| test_auth_email | run 1 green (60/60 rows) |
| test_global | run 1 green (94/94 rows, G1-G10 for both brands) |
| test_resilience | in progress, split: RS2 green (2/2); RS1 one engine at a time, done so far: brand_dna, audience, swot, intelligence, strategy, market_opportunity, content (12/12 each); image 12/12 rows BLOCKED (feature disabled, blocker 1), so RS1 is BLOCKED, not PASS |
| test_swot | run 1 (`20261116-114449`) 8 of 14 failed on two real defects, both fixed (`4bb6a19`): the tenant-leak guard blocked ordinary "SME segment" language (second brand, HTTP 502) and the SWOT listed an already-true opportunity (SW4, Gymshark). Re-run (`20261116-120829`): 13/14 pass; SW4 Gymshark BLOCKED, judge service ReadTimeout on both attempts (not a result). SW4 failed once more for Gymshark (`20261116-123614`, a different already-true opportunity: the engine was never told what the brand offers and the judge answered from memory), fixed in `14c2275` (the SWOT prompt lists the brand's own profile as "already true"; the SW4 judge rules against that same profile and quotes the sentence). SW4 re-run on `14c2275` (`20261116-172959`): **2/2 pass, both brands, judge `mistralai/mistral-large-4-1t-a52b`** |
| test_intelligence | run 1 green (6/6 rows: IN1-IN3, both brands; run `20261116-175018`; 24 reads, 16 rows written, all 2xx) |
| test_market_opportunity | run 1 green (10/10 rows: MO1-MO5, both brands; run `20261116-181238`; 140 reads, 2 rows written, all 2xx) |
| test_competitor_radar | run 1 green (16/16 rows: CR1-CR7, both brands; run `20261116-183427`; CR6 is now a real check for Gymshark) |
| test_brand_dna | run 1 green (10/10 rows: BD1-BD5, both brands; run `20261116-185422`) |
| test_audience | run 1 (`20261116-191152`) 4 of 8 failed, then 2 of 8 (`20261116-193028`), both on real defects fixed in `e08ceff` and `241a4f0`: every provider's reply was cut off at the token cap and the repair left `personas: []`, which the route returned as SUCCESS (now an honest 502 with retry; bigger budget, shorter fields); a brand with none of the 10 structured inputs left the model nothing to cite, so `inputs_used` was empty (its core inputs are now citable). Re-run (`20261116-194917`): **8/8 pass** |
| test_visual_lab | run 1 green (15/15 rows: VL1-VL6, AF1-AF3 for both brands; AF3 in a real browser) |
| test_visual_generation | run 1: 24/24 rows BLOCKED, "feature disabled because no image provider is available" with the provider errors (blocker 1); never a pass |
| [JUDGE] checks (SW4, CA8, VG7, VG8, ST7 render) | SW4 and CA8 passed with the judge (both brands); VG7 and VG8 BLOCKED (feature disabled, blocker 1); ST7 render: on the server PDF there is no Arabic to judge (above), so the Arabic render of the report the Export button builds in the browser is judged in the browser flow (`strategy_pdf` step, English and Arabic/RTL): **PASS**, the Arabic export has 6 pages, all with Arabic, and the vision judge ruled every page correct (see the real-browser section) |
| Real-browser flow (`python -m evals.browser_flow`) and `evals/final/` | all four steps passed once each (signup, pages, campaigns, strategy_pdf; details below). A final-code run of the whole flow with its log is still to do in the last pass |

## Real-browser flow (Chromium, logged in through the real login form as the Gymshark pilot)

Frontend `next dev` with a capped heap (`--max-old-space-size=1536`) against the local backend; both stopped afterwards.
Image generation off in both. Screenshots are in `evals/final/`; the page table is `evals/final/pages.md`.

| Step | Result | Evidence |
|---|---|---|
| `signup` | PASS: a personal address is rejected in the form (message shown) and by the server (HTTP 4xx); a business address is accepted by the form. No account was created | `signup-personal-email-rejected.png`, `signup-business-email-accepted-by-form.png` |
| `pages` (every engine page) | PASS: 10 of 10 pages load with **0 console errors and 0 4xx/5xx calls**: dashboard, brand-dna, audience, swot, intelligence, strategy-engine, market-opportunity, campaigns, competitor-radar, vision-lab | `evals/final/page-<name>.png`, `evals/final/pages.md` |
| `campaigns` (Content Generator, Instagram and Facebook) | PASS: posts generated through the UI for both platforms; no visual slot, no Generate visual / Regenerate / Download control, no failed-asset message; no console error, no 4xx/5xx call | `page-campaigns-instagram-no-visual.png`, `page-campaigns-facebook-no-visual.png` |
| `strategy_pdf` (the Export PDF button, English and Arabic/RTL) | PASS after a fix: English 6 pages (no Arabic); Arabic 6 pages, 6 with Arabic, text clean, vision judge `nvidia/nemotron-3.5-super-vl-120b-a12b` ruled Arabic correct on every page | `strategy-browser-pdf-en-p1..6.png`, `strategy-browser-pdf-ar-p1..6.png` |

Findings in this flow, both fixed: (1) the Arabic (RTL) report put the full stop of English sentences on the wrong side
(".90-day effort ...", ".SCIENCE LEADS ..."), the same class of bug as the bracket mismatch; every block that carries
text now takes its direction from its own first strong character (`unicode-bidi:plaintext`), with a unit test; (2) the
vision judge returned no JSON on the first Arabic page with a 600-token budget (BLOCKED, not a result), so it now gets
4000 tokens, low reasoning effort and three attempts. The first run of the flow was stopped by the system for low
memory after the first three steps had run; its log was lost to buffering, so only its screenshots and `pages.md`
remain and the final-code pass runs the whole flow again with unbuffered output.

## Remaining blockers

Only these. Each is outside the code in this branch.

### 1. Image generation (VG1-VG11 and the image rows of RS1): feature disabled because no image provider is available

Probe of 2026-11-16 10:49 (`python -m evals.image_probe`, full table in `evals/final/image_providers.md`):

| Provider | Evidence |
|---|---|
| NVIDIA `black-forest-labs/flux.1-dev`, key 1 (configured) | ReadTimeout after 46.3 s, and again after 83.4 s at the product's own 75 s per-attempt timeout (the 2026-11-15 probe: HTTP 500 after 63 s) |
| NVIDIA `black-forest-labs/flux.1-dev`, key 2 (configured) | ReadTimeout after 49.1 s |
| NVIDIA `black-forest-labs/flux.1-schnell` (not configured) | ReadTimeout after 45.9 s |
| Hugging Face (configured; token valid, whoami HTTP 200) | `api-inference.huggingface.co` does not resolve (`getaddrinfo failed`): the host the code calls no longer exists |
| Google Gemini key (not an image provider here) | HTTP 400 `API_KEY_INVALID` |
| OpenRouter key (not an image provider here) | key valid (free tier, 99.99 of 100 left) but it is not wired as an image provider |

No provider returned an image, so the feature is switched off rather than left broken:

- **Backend** `IMAGE_GENERATION_ENABLED` (default OFF): posts get no asset, no background job, no provider call and no
  `visuals` key; `/api/image/generate` and `/api/visuals/{id}/retry` answer 503 "switched off"; `GET /api/system/features`
  reports it. **Frontend** `NEXT_PUBLIC_IMAGE_GENERATION_ENABLED` (default OFF) hides the visual slot and its
  Generate/Regenerate/Download/failed-asset controls. The pipeline code, routes and W5 unit tests are kept; turning both
  flags on is the only change needed. Neither is set in any committed Render or Vercel config.
- **VG1-VG11 and the image rows of RS1 are BLOCKED, not passed**, each with the probe's provider errors and the line
  "feature disabled because no image provider is available". Removing the option does not make them pass.
- **Licensing, if a provider is restored:** `flux.1-dev` on NVIDIA is trial-only (not production-ready); `flux.1-schnell`
  is Apache-2.0. Hugging Face's old serverless host is gone; its replacement (Inference Providers) is billed per
  request, so switching the code to it is a spend decision for the owner, not something to do silently.

Alternative: pick and fund a provider (NVIDIA production licence, Hugging Face Inference Providers, or Gemini/OpenRouter
image credit), set `IMAGE_GENERATION_ENABLED=1` and `NEXT_PUBLIC_IMAGE_GENERATION_ENABLED=true`, then
`pytest evals/test_visual_generation.py --runs=3`.

### 2. Supabase "Before User Created" hook is not enabled

The app's own signup route and the sign-up form reject personal addresses (EM1-EM8 pass, 60/60 rows), but a caller who
posts straight to Supabase skips the app. Enabling the hook (Authentication > Hooks) pointed at
`POST /api/auth/hooks/before-user-created`, with the secret in `SUPABASE_AUTH_HOOK_SECRET`, closes that. Not testable
without creating an account in the shared auth project, so it was not exercised. See `audit/email-flow-map.md`.

### 3. EM1 against production

On production (`https://marketing-as-art-backend.onrender.com`, checked 2026-11-16) `GET /api/auth/signup` and
`GET /api/auth/email-policy/check` both return HTTP 404 (a route that only accepts POST would answer 405). The routes
exist only on this branch, so EM1 can only run against a local or preview backend; it passes there.
Alternative: deploy this branch to a preview service and run
`MAA_BACKEND_URL=<preview url> pytest evals/test_auth_email.py --runs=3`.

## Owner decisions

1. **Commit `ef87e2c` on `main` removed the access middleware and five router groups; this branch restores only the
   account router.** The commit is titled "purge legacy day-based integration tests" but cut about 3,400 lines from
   `Backend/main.py`. It is on `origin/main` and four other remote branches. Compared against its parent:

   | Removed | Routes it served | On this branch |
   |---|---|---|
   | `AccessControlMiddleware` (`app/api/access_middleware.py`) | server-side plan/access gate (402/403/429 with CORS headers) | not restored |
   | account router (`app/api/account.py`) | `GET /api/plans`, `POST /api/account/bootstrap`, `GET /api/entitlements/me`, `GET /api/entitlements/config`, `POST /api/payments/checkout`, `GET/PUT /api/user/notification-prefs` | **restored** |
   | ops router (`app/api/ops.py`) | `GET /api/admin/metrics`, `/api/admin/errors`, `/api/admin/users`, `/api/admin/orphans`; `POST /api/admin/orphans/{event_id}/resolve`; `POST /api/archive/search` | not restored |
   | founder_notify router (`app/api/founder_notify.py`) | `POST /internal/founder-notify`, `/api/account/onboarding-complete`, `/api/admin/notify-test`, `/api/admin/accounts/{user_id}/approve` | not restored |
   | api_keys router (`app/api/api_keys.py`) | `GET/POST /api/api-keys`, `DELETE /api/api-keys/{key_id}` | not restored |
   | commerce router (`app/api/commerce.py`) | `POST /api/integrations/commerce/connect`, `GET /api/integrations/commerce/summary`, `DELETE /api/integrations/commerce/{provider}` | not restored |
   | posts router (`app/api/posts.py`) and the due-post scheduler (`run_due_posts`) | `GET /api/posts/platforms`, `POST /api/posts/schedule`, `GET /api/posts`, `PATCH/DELETE /api/posts/{post_id}`, `POST /api/posts/{post_id}/publish` | not restored |
   | Snowflake router (`app/api/v1/snowflake.py`) | `/api/integrations/snowflake/status`, `/connect`, `/query`, `/schema`, `/verify-attribution` | not restored |
   | 18 inline `@app` routes in `main.py` | see below | 5 back, 13 absent |

   Inline routes the commit removed that are **still absent** here: `GET /api/analytics/funnel`,
   `/api/analytics/ga4/properties`, `/api/analytics/roi-cards`, `/api/changes`, `/api/chat/history`,
   `/api/forecast/accuracy-trend`, `/api/models/available`, `/api/models/probe`, `/api/models/probe-vision`,
   `/api/providers/probe`; `POST /api/brands`, `PATCH /api/brands/{brand_id}`, `POST /api/changes/snapshot`.
   Back on `main.py` already: `GET /api/brands`, `/api/evolution/corpus-stats`, `POST /api/onboarding/build`,
   `GET /api/onboarding/build/latest`, `/api/onboarding/build/{job_id}` (the comparison is by `@app.<method>("...")`
   decorator). Production currently returns 404 for `/api/plans` and `/api/entitlements/me`.
2. **Migration 021 on the `brands` table** (`brands.ai_context` is missing in production). Everything in this branch
   reads and writes that column. No migration was applied; it needs a production backup and your go-ahead before
   merge.
3. **Set `MAA_CONNECTOR_SECRET` on Render.** `process-prompt` is open when it is unset.
4. **Add the two pilot accounts to `MAA_ADMIN_EMAILS` on Render.** Without it production shows "Your 3-day early access
   has ended" for both. The local runs set it on the local backend process only; nothing was changed on production and
   the value is not committed.
5. **Replace `MODEL_DEEPSEEK`.** `deepseek-ai/deepseek-v4-pro-0813` is not in NVIDIA's live model list (the health
   check reports it). Market Opportunity lists it first and falls back, but the id should be replaced.
6. **Save a COGS rate on each Brand Profile** (`cogs_rate`). Until then ROI uses a 40% COGS assumption
   (`DEFAULT_COGS_RATE`), shown wherever ROI is shown.

## Supabase load of the resilience checks

Supabase's disk IO balance ran down during the RS1 runs, so the load was measured and cut before any further test.

**Measured (before the changes)** from the backend log of the earlier RS1 runs (`python -m evals.db_load_report`; one
engine = 12 tests = 2 brands x (5 primary-fault + 1 all-down); a write call writes one row on these paths):

| engine | reads | write calls (= rows) | auth calls | total | per test: reads / writes / total |
|---|---|---|---|---|---|
| brand_dna | 53 | 36 | 9 | 98 | 4.4 / 3.0 / 8.2 |
| audience | 67 | 40 | 12 | 119 | 5.6 / 3.3 / 9.9 |
| swot | 54 | 37 | 11 | 102 | 4.5 / 3.1 / 8.5 |
| intelligence | 39 | 23 | 8 | 70 | 3.2 / 1.9 / 5.8 |
| strategy (first run) | 70 | 53 | 8 | 131 | 5.8 / 4.4 / 10.9 |

Rows written by table: brand_dna `brands` PATCH 14, `businesses` 11, `logs` 11; audience `brands` PATCH 26, `logs` 13;
swot `brands` PATCH 14, `swot_history` 12, `logs` 11; intelligence `logs` 12, `intelligence` 11; strategy
`skb_learning_corpus` 12, `logs` 11, `maa_pipeline_traces` 10, `strategies` 10, `brands` PATCH 9. Nearly every row was
written by a fault probe (10 of the 12 generations per engine), which only has to prove the backup model answers.

**What changed, without weakening a check** (the assertions in `evals/test_resilience.py` are untouched):

- *Only the recovery call is saved.* With `MAA_EVAL_MODE=1`, REST writes made by a request that carries an
  `X-Eval-Fault` header are answered locally (the row is echoed back) and not sent (`Backend/app/core/db_guard.py`).
  The recovery request (`X-Eval-Fault: none`) is an ordinary generation and is saved, so there is one saved
  generation per engine and brand. Reads are unchanged and the generation itself is real: the fault checks still
  call a live backup model and assert the provider trace. Creating a missing `brands` row is never skipped. This code
  path needs both `MAA_EVAL_MODE=1` and `EVAL_FAULT_INJECTION=1`; production sets neither.
- *No background jobs on the eval server.* With `MAA_EVAL_MODE=1` the APScheduler cron jobs are not started.
- *One login per brand per process.* The harness client is a shared object per brand, logs in once, and logs in again
  only when the token is within 90 s of expiry. It no longer logs in again on a 401 while the token is valid. The
  backend verifies a token with Supabase once per 10 minutes (was 60 s) when `MAA_EVAL_MODE=1`.
- *Timeout and retry on every Supabase call* (all environments, `db_guard.install()` in `Backend/main.py`): connect 5 s,
  read 20 s, write 60 s, pool 5 s (supabase-py's default was a 120 s read); up to 2 retries after 0.4 s then 0.9 s plus
  jitter, inside a 25 s budget. Reads are retried on a timeout, a dropped connection or HTTP 429/502/503/504/52x; a
  write is retried only when the connection never opened, never after an unanswered request. After the last attempt the
  original error is raised, so a Supabase timeout is still an error. 14 unit tests (`Backend/tests/test_db_guard.py`).
- *A Supabase failure is a re-run, not a result.* The harness login retries 3 times (30 s timeout, 1.5 s and 3 s
  backoff). A backend 401 "Invalid or expired session token" or 503 "Auth verification timed out" with a valid token
  becomes `BLOCKED` after one retry (not a pass, not a fail). A run with any BLOCKED row is not recorded.
- *Measured after, live:* `MAA_DB_METER=1` writes `db_meter.csv` (Supabase reads, write calls, rows written, auth
  calls, skipped writes, retries, timeouts per test) next to `results.csv`.

**Measured after** (each engine: 12 tests, 12/12 pass, none blocked, backend started with `MAA_EVAL_MODE=1`; runs
`20261116-094745` strategy, `20261116-102131` market_opportunity):

| | reads | write calls (= rows) | auth calls | total | writes skipped (fault probes) | retries / timeouts / failures |
|---|---|---|---|---|---|---|
| strategy, before (first run) | 70 | 53 | 8 | 131 | n/a | n/a |
| strategy, after | 82 | 10 | 2 | 94 | 52 | 0 / 0 / 0 |
| market_opportunity, after (no earlier run to compare) | 56 | 2 | 2 | 60 | 10 | 0 / 0 / 0 |
| content, after (no earlier run to compare; run `20261116-104639`) | 98 | 8 | 2 | 108 | 42 | 0 / 0 / 0 |

Rows written fell from 53 to 10 (-81%); a fault probe writes nothing, the two recovery calls write 5 rows each. Reads did
not fall (about 6 per request). The "before" row is not like-for-like: in that run the second brand's all-down test
never reached the backend (login HTTP 522) and the Gymshark recovery call timed out. All Supabase calls of both runs
(94 and 60) answered 2xx. The timeouts in the strategy backend log are NVIDIA provider timeouts from the fault tests,
not Supabase. Market Opportunity writes one row per saved generation, so its load is almost all reads (4 per fault
probe, 8 per recovery). Other engines will be recorded here as they are run under the same settings.

## Backend unit tests (no network, no Supabase)

Run on 2026-11-16 as three separate invocations from `Backend/` (they cannot be collected in one: the webhook test
module name clashes with `tests/`):

| Invocation | Result |
|---|---|
| `pytest tests` | **847 passed, 0 failed** (140 s) |
| `pytest app/api/webhooks/tests` | **17 passed, 0 failed** |
| `pytest ml_infrastructure/tests` | **30 passed, 0 failed** |

The first run of `tests` had 11 failures, none of them in product code: 6 in `test_image_generation_mode.py` were caused
by this branch (`/api/image/generate` answers 503 while `IMAGE_GENERATION_ENABLED` is off; those tests now run with it on),
and 5 in `test_provider_pool_second_keys.py`, `test_resilience_matrix.py` and `test_tenant_isolation.py` only failed
because this machine has `NVIDIA_API_KEY_2` set, which adds a provider candidate their stubs do not accept (the tests now
blank that variable, so they no longer depend on the keys of whoever runs them). There are no known failing backend
tests left to explain.

## Text-provider fallback: ordered, with per-key cooldowns (2026-11-17)

**Why.** In the final-code `test_campaigns --runs=3` run (2026-11-16 22:21-22:44, backend log) OpenRouter returned 280
HTTP 429 (`free-models-per-day`, both keys, reset header `X-RateLimit-Reset` = 2026-11-17 00:00:00 UTC, limit 50 a
day, 0 left), Groq 44 (the per-minute output cap of 1000 tokens, and a daily cap of 200,000 tokens with about
199,300-199,900 used; its own messages said "try again in 1m52s to 9m31s"), and NVIDIA none but 7 timeouts and one
connection error on `nemotron-3-ultra`. Twelve YouTube rows (CA2-CA5) failed because every provider was unavailable at
once (HTTP 502 "no provider returned a usable result", the product's honest answer). `chat_with_fallback` raced all six
keys and every model on each call, so one generation spent quota on every key and left nothing for the next.

**What changed** (`Backend/main.py` `chat_with_fallback`, `Backend/app/services/provider_cooldown.py`):

- Candidates are tried in order: the primary model on NVIDIA key 1, then key 2, then Groq 1 and 2, OpenRouter 1 and 2,
  then the other NVIDIA models, then OpenRouter's backup model. The next one is tried only after a 429, a timeout, an
  empty reply or a reply that fails validation. All attempts share one time budget. One generation now makes one
  provider call in the normal case instead of about ten.
- A 429 puts that key on a cooldown for the wait the provider sends (Retry-After, OpenRouter's reset epoch, Groq's "try
  again in 5m29s"; 60 s when nothing is sent, until 00:00 UTC for a per-day limit). A per-day limit cools the whole key
  (its backup model too); any other 429 cools only the model that was called. Three timeouts within 60 s cool a key for
  30 s. A cooling key is skipped without being called, and the skip is shown in `provider_chain`.
- Injected eval faults call no provider and never touch the real cooldown state; `provider_chain`, `fallback_used` and
  the truncated-JSON repair keep their contract. Eval-only `GET /api/system/provider-state` lists the keys cooling down.
- 24 new unit tests with stubbed providers (no network: 12 for the cooldown logic, 12 for the ordering, skipping,
  timeouts, shared budget and fault injection) and one old test updated (it documented the race's "first listed
  candidate wins" gap). The whole backend suite passed (880 before the 5 judge-parser tests were added).

**Live runs on this code: none yet.** Per the owner, no live test and no provider call before 04:00 Dubai time on
2026-11-17, when the final-code pass restarts from the top (`MAA_EVAL_PACE_SECS=20`, one job at a time, memory check
first). The earlier strategy `--runs=3` (54/54, folder `20261116-212014`) and the 22:21 and 23:02 campaigns runs were on
the old code and do not count: the final-pass tag is now `final2`.

## Deviations and known gaps

- **ST7 Arabic render check draws the PDF pages with pypdfium2, not Playwright.** A headless Chromium has no PDF
  viewer to screenshot. Every page is saved to `evals/final/strategy-pdf-<brand>-p<N>.png`; a vision judge rules on each
  page whose text layer contains Arabic. `pip install pypdfium2` is needed to run it (BLOCKED without it).
- **The Supabase timeout/retry guard (`db_guard.install()`) is active in production, not only in evaluation** (read
  timeout 120 s -> 20 s, up to 2 retries for reads). It is an owner decision whether it ships to `main` as is.
- **RS1 tests take a run number**, so `--runs=3` repeats the provider-down matrix; each engine is run on its own.
- **CR6 is now a real check for Gymshark too** (it was a skip, which counts as BLOCKED): each brand's radar must carry
  none of the other brand's name or competitors.

- **AU1-AU4 are reported, not blocking.** The Audience route keeps its existing behaviour of shipping its best attempt
  with warnings when its time budget is used up; failures feed one correction retry and then appear as `fail` on the
  quality gate. PLAN.md asks for a block.
- **ST4 check adapted** (`evals/test_strategy.py`): the mix is stored as a dict in the internal ledger and as a list in
  the public one; the check compares (channel, share) pairs across both.
- **ST7 in `test_strategy.py` covers the PDF text** (endpoint, text clean). The Arabic page-render judgement is a
  separate [JUDGE] stage.
- **CA7 and CA8 were skipped (counted as blocked) for the second brand; they are now real checks.** CA7 asserts a
  non-apparel brand carries no gendered apparel framing. CA8 asserts that a brand with no Arabic-speaking market gets
  no Arabic; for an Arabic-market brand with no Arabic generated it still skips (blocked).
- **CA8 now gives the judge the English and the Arabic of the same post** and asks two anchored questions (same
  meaning; one dialect), as PLAN.md describes. The first version showed the judge only the Arabic and it flagged a
  faithful translation of the slogan "Be a visionary" as "literal". It also fails on any Arabic outside `text_ar`.
- **Real bug found by CA8 (fixed in `Backend/main.py` and `campaigns.py`):** the model wrote the same Arabic in the
  English `text` and in `text_ar`, so the engine's back-translation compared Arabic with itself and always matched. The
  prompt now says `text` is always English; if Arabic still appears there, the post is translated to English and the
  Arabic is dropped and flagged (`removed: no English source to verify against`).
- **The judge helper uses `reasoning_effort: low`, 4000 tokens and a 240 s timeout.** The judge is a reasoning model:
  with 800 tokens it returned no JSON and one call took 30-160 s.
- Channel benchmarks are flagged as unverified in the ledger, the citations and Intelligence, except where a dated
  source is on file.
- Visual Lab "Send to campaigns" is hidden, not built (PLAN.md allows either).
- The Competitor Radar page still draws its map from `/api/swot/analyze`; it does not render the new six-axis polygons.
- The Strategy page's Export button still builds its PDF in the browser; `POST /api/strategy/pdf` is not wired to it.
- Reel/Story storyboards are a shot list in words; no key-frame images or video are generated.
- Sentiment is "not computed" everywhere: no engine reads customer mentions yet.
- The login page makes unauthenticated `/api/brand/memory` calls (401) before sign-in.

## Live results

<!-- LIVE-RESULTS-START -->
**84 check ids with a live result: 72 pass, 0 fail, 12 blocked.** (Generated by `python -m evals.make_final --write` from `evals/final_runs.txt`; a check not listed has not run yet.)

Stages and the run folders (`evals/runs/<folder>/results.csv`) behind them:

- strategy-runs1: 20261116-002429, 20261116-200803
- campaigns-runs1: 20261116-003632, 20261116-005651, 20261116-010810
- auth-email-runs1: 20261116-011150
- global-runs1: 20261116-011209
- resilience-rs2: 20261116-040451
- resilience-rs1-brand_dna: 20261116-040532
- resilience-rs1-audience: 20261116-041748
- resilience-rs1-swot: 20261116-043656
- resilience-rs1-intelligence: 20261116-050551
- resilience-rs1-strategy: 20261116-094745
- resilience-rs1-market_opportunity: 20261116-102131
- resilience-rs1-content: 20261116-104639
- visual-lab-runs1: 20261116-110949
- visual-generation-runs1: 20261116-111518
- resilience-rs1-image: 20261116-111605
- swot-runs1: 20261116-114449, 20261116-120829, 20261116-172959
- intelligence-runs1: 20261116-175018
- market-opportunity-runs1: 20261116-181238
- competitor-radar-runs1: 20261116-183427
- brand-dna-runs1: 20261116-185422
- audience-runs1: 20261116-191152, 20261116-193028, 20261116-194917
- final.strategy: 20261116-212014

### Audit: every check id of PLAN.md section 5

**84 check ids in PLAN.md section 5: 0 PASS (3 consecutive live passes for both brands on the final code), 0 incomplete (fewer than 3), 0 FAIL, 0 BLOCKED, 84 not run on the final code.** Final-code pass tag: `final2`.

| Check | Gymshark | Second brand | Consecutive live passes (need 3) | Evidence folder | Status |
|---|---|---|---|---|---|
| G1 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-011209 | NOT RUN |
| G2 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-011209 | NOT RUN |
| G3 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-011209 | NOT RUN |
| G4 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-011209 | NOT RUN |
| G5 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-011209 | NOT RUN |
| G6 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-011209 | NOT RUN |
| G7 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-011209 | NOT RUN |
| G8 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-011209 | NOT RUN |
| G9 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-011209 | NOT RUN |
| G10 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-011209 | NOT RUN |
| EM1 | not run on final code (earlier code: PASS x1) | n/a (no brand) | 0 | 20261116-011150 | NOT RUN |
| EM2 | not run on final code (earlier code: PASS x1) | n/a (no brand) | 0 | 20261116-011150 | NOT RUN |
| EM3 | not run on final code (earlier code: PASS x1) | n/a (no brand) | 0 | 20261116-011150 | NOT RUN |
| EM4 | not run on final code (earlier code: PASS x1) | n/a (no brand) | 0 | 20261116-011150 | NOT RUN |
| EM5 | not run on final code (earlier code: PASS x1) | n/a (no brand) | 0 | 20261116-011150 | NOT RUN |
| EM6 | not run on final code (earlier code: PASS x1) | n/a (no brand) | 0 | 20261116-011150 | NOT RUN |
| EM7 | not run on final code (earlier code: PASS x1) | n/a (no brand) | 0 | 20261116-011150 | NOT RUN |
| EM8 | not run on final code (earlier code: PASS x1) | n/a (no brand) | 0 | 20261116-011150 | NOT RUN |
| CR1 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-183427 | NOT RUN |
| CR2 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-183427 | NOT RUN |
| CR3 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-183427 | NOT RUN |
| CR4 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-183427 | NOT RUN |
| CR5 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-183427 | NOT RUN |
| CR6 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-183427 | NOT RUN |
| CR7 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-183427 | NOT RUN |
| BD1 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-185422 | NOT RUN |
| BD2 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-185422 | NOT RUN |
| BD3 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-185422 | NOT RUN |
| BD4 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-185422 | NOT RUN |
| BD5 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-185422 | NOT RUN |
| AU1 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-194917 | NOT RUN |
| AU2 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-194917 | NOT RUN |
| AU3 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-194917 | NOT RUN |
| AU4 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-194917 | NOT RUN |
| SW1 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-120829 | NOT RUN |
| SW2 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-120829 | NOT RUN |
| SW3 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-120829 | NOT RUN |
| SW4 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-172959 | NOT RUN |
| IN1 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-175018 | NOT RUN |
| IN2 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-175018 | NOT RUN |
| IN3 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-175018 | NOT RUN |
| ST1 | not run on final code (earlier code: PASS x4) | not run on final code (earlier code: PASS x4) | 0 | 20261116-002429, 20261116-212014 | NOT RUN |
| ST2 | not run on final code (earlier code: PASS x4) | not run on final code (earlier code: PASS x4) | 0 | 20261116-002429, 20261116-212014 | NOT RUN |
| ST3 | not run on final code (earlier code: PASS x4) | not run on final code (earlier code: PASS x4) | 0 | 20261116-002429, 20261116-212014 | NOT RUN |
| ST4 | not run on final code (earlier code: PASS x4) | not run on final code (earlier code: PASS x4) | 0 | 20261116-002429, 20261116-212014 | NOT RUN |
| ST5 | not run on final code (earlier code: PASS x4) | not run on final code (earlier code: PASS x4) | 0 | 20261116-002429, 20261116-212014 | NOT RUN |
| ST6 | not run on final code (earlier code: PASS x4) | not run on final code (earlier code: PASS x4) | 0 | 20261116-002429, 20261116-212014 | NOT RUN |
| ST7 | not run on final code (earlier code: PASS x4) | not run on final code (earlier code: PASS x4) | 0 | 20261116-200803, 20261116-212014 | NOT RUN |
| ST8 | not run on final code (earlier code: PASS x4) | not run on final code (earlier code: PASS x4) | 0 | 20261116-002429, 20261116-212014 | NOT RUN |
| MO1 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-181238 | NOT RUN |
| MO2 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-181238 | NOT RUN |
| MO3 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-181238 | NOT RUN |
| MO4 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-181238 | NOT RUN |
| MO5 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-181238 | NOT RUN |
| CA1 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-003632 | NOT RUN |
| CA2 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-003632 | NOT RUN |
| CA3 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-003632 | NOT RUN |
| CA4 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-003632 | NOT RUN |
| CA5 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-003632 | NOT RUN |
| CA6 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-003632 | NOT RUN |
| CA7 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-005651 | NOT RUN |
| CA8 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-010810 | NOT RUN |
| VG1 | not run on final code (earlier code: BLOCKED) | not run on final code (earlier code: BLOCKED) | 0 | 20261116-111518 | NOT RUN |
| VG2 | not run on final code (earlier code: BLOCKED) | not run on final code (earlier code: BLOCKED) | 0 | 20261116-111518 | NOT RUN |
| VG3 | not run on final code (earlier code: BLOCKED) | not run on final code (earlier code: BLOCKED) | 0 | 20261116-111518 | NOT RUN |
| VG4 | not run on final code (earlier code: BLOCKED) | not run on final code (earlier code: BLOCKED) | 0 | 20261116-111518 | NOT RUN |
| VG5 | not run on final code (earlier code: BLOCKED) | not run on final code (earlier code: BLOCKED) | 0 | 20261116-111518 | NOT RUN |
| VG6 | not run on final code (earlier code: BLOCKED) | not run on final code (earlier code: BLOCKED) | 0 | 20261116-111518 | NOT RUN |
| VG7 | not run on final code (earlier code: BLOCKED) | not run on final code (earlier code: BLOCKED) | 0 | 20261116-111518 | NOT RUN |
| VG8 | not run on final code (earlier code: BLOCKED) | not run on final code (earlier code: BLOCKED) | 0 | 20261116-111518 | NOT RUN |
| VG9 | not run on final code (earlier code: BLOCKED) | not run on final code (earlier code: BLOCKED) | 0 | 20261116-111518 | NOT RUN |
| VG10 | not run on final code (earlier code: BLOCKED) | not run on final code (earlier code: BLOCKED) | 0 | 20261116-111518 | NOT RUN |
| VG11 | not run on final code (earlier code: BLOCKED) | not run on final code (earlier code: BLOCKED) | 0 | 20261116-111518 | NOT RUN |
| VL1 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-110949 | NOT RUN |
| VL2 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-110949 | NOT RUN |
| VL3 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-110949 | NOT RUN |
| VL4 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-110949 | NOT RUN |
| VL5 | not run on final code (earlier code: PASS x1) | n/a (no brand) | 0 | 20261116-110949 | NOT RUN |
| VL6 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-110949 | NOT RUN |
| AF1 | not run on final code (earlier code: PASS x1) | n/a (no brand) | 0 | 20261116-110949 | NOT RUN |
| AF2 | not run on final code (earlier code: PASS x1) | n/a (no brand) | 0 | 20261116-110949 | NOT RUN |
| AF3 | not run on final code (earlier code: PASS x1) | not run on final code (earlier code: PASS x1) | 0 | 20261116-110949 | NOT RUN |
| RS1 | not run on final code (earlier code: BLOCKED) | not run on final code (earlier code: BLOCKED) | 0 | 20261116-102131, 20261116-104639, 20261116-111605 | NOT RUN |
| RS2 | not run on final code (earlier code: PASS x1) | n/a (no brand) | 0 | 20261116-040451 | NOT RUN |

### Final-code pass (`--runs=3`, one file or engine at a time)

No final-code run is recorded yet.

### Per-stage rows (first pass, earlier code)

| Check | File | Status | Rows passed | Brands | Evidence |
|---|---|---|---|---|---|
| ST1 | strategy | PASS | 8/8 | gymshark,second | 8/8 rows passed |
| ST2 | strategy | PASS | 8/8 | gymshark,second | 8/8 rows passed |
| ST3 | strategy | PASS | 8/8 | gymshark,second | 8/8 rows passed |
| ST4 | strategy | PASS | 8/8 | gymshark,second | 8/8 rows passed |
| ST5 | strategy | PASS | 8/8 | gymshark,second | 8/8 rows passed |
| ST6 | strategy | PASS | 8/8 | gymshark,second | 8/8 rows passed |
| ST7 | strategy | PASS | 16/16 | gymshark,second | 16/16 rows passed |
| ST8 | strategy | PASS | 8/8 | gymshark,second | 8/8 rows passed |
| CA1 | campaigns | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| CA2 | campaigns | PASS | 12/12 | gymshark,second | 12/12 rows passed |
| CA3 | campaigns | PASS | 12/12 | gymshark,second | 12/12 rows passed |
| CA4 | campaigns | PASS | 12/12 | gymshark,second | 12/12 rows passed |
| CA5 | campaigns | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| CA6 | campaigns | PASS | 4/4 | gymshark,second | 4/4 rows passed |
| CA7 | campaigns | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| CA8 | campaigns | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| EM1 | auth_email | PASS | 37/37 | - | 37/37 rows passed |
| EM2 | auth_email | PASS | 1/1 | - | 1/1 rows passed |
| EM3 | auth_email | PASS | 3/3 | - | 3/3 rows passed |
| EM4 | auth_email | PASS | 7/7 | - | 7/7 rows passed |
| EM5 | auth_email | PASS | 5/5 | - | 5/5 rows passed |
| EM6 | auth_email | PASS | 5/5 | - | 5/5 rows passed |
| EM7 | auth_email | PASS | 1/1 | - | 1/1 rows passed |
| EM8 | auth_email | PASS | 1/1 | - | 1/1 rows passed |
| G1 | global | PASS | 8/8 | gymshark,second | 8/8 rows passed |
| G2 | global | PASS | 14/14 | gymshark,second | 14/14 rows passed |
| G3 | global | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| G4 | global | PASS | 14/14 | gymshark,second | 14/14 rows passed |
| G5 | global | PASS | 8/8 | gymshark,second | 8/8 rows passed |
| G6 | global | PASS | 6/6 | gymshark,second | 6/6 rows passed |
| G7 | global | PASS | 8/8 | gymshark,second | 8/8 rows passed |
| G8 | global | PASS | 6/6 | gymshark,second | 6/6 rows passed |
| G9 | global | PASS | 14/14 | gymshark,second | 14/14 rows passed |
| G10 | global | PASS | 14/14 | gymshark,second | 14/14 rows passed |
| RS2 | resilience | PASS | 2/2 | - | 2/2 rows passed |
| RS1 | resilience | BLOCKED | 84/96 | gymshark,second | gymshark run 1: feature disabled because no image provider is available: nvidia black-forest-labs/flux.1-dev: ReadTimeout The read operation timed out (46.3 s); nvidia-2 black- |
| AF1 | visual_lab | PASS | 1/1 | - | 1/1 rows passed |
| AF2 | visual_lab | PASS | 1/1 | - | 1/1 rows passed |
| AF3 | visual_lab | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| VL1 | visual_lab | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| VL2 | visual_lab | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| VL3 | visual_lab | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| VL4 | visual_lab | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| VL5 | visual_lab | PASS | 1/1 | - | 1/1 rows passed |
| VL6 | visual_lab | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| VG1 | visual_generation | BLOCKED | 0/2 | gymshark,second | gymshark run 1: feature disabled because no image provider is available: nvidia black-forest-labs/flux.1-dev: ReadTimeout The read operation timed out (46.3 s); nvidia-2 black- |
| VG2 | visual_generation | BLOCKED | 0/4 | gymshark,second | gymshark run 1: feature disabled because no image provider is available: nvidia black-forest-labs/flux.1-dev: ReadTimeout The read operation timed out (46.3 s); nvidia-2 black- |
| VG3 | visual_generation | BLOCKED | 0/2 | gymshark,second | gymshark run 1: feature disabled because no image provider is available: nvidia black-forest-labs/flux.1-dev: ReadTimeout The read operation timed out (46.3 s); nvidia-2 black- |
| VG4 | visual_generation | BLOCKED | 0/2 | gymshark,second | gymshark run 1: feature disabled because no image provider is available: nvidia black-forest-labs/flux.1-dev: ReadTimeout The read operation timed out (46.3 s); nvidia-2 black- |
| VG5 | visual_generation | BLOCKED | 0/2 | gymshark,second | gymshark run 1: feature disabled because no image provider is available: nvidia black-forest-labs/flux.1-dev: ReadTimeout The read operation timed out (46.3 s); nvidia-2 black- |
| VG6 | visual_generation | BLOCKED | 0/2 | gymshark,second | gymshark run 1: feature disabled because no image provider is available: nvidia black-forest-labs/flux.1-dev: ReadTimeout The read operation timed out (46.3 s); nvidia-2 black- |
| VG7 | visual_generation | BLOCKED | 0/2 | gymshark,second | gymshark run 1: feature disabled because no image provider is available: nvidia black-forest-labs/flux.1-dev: ReadTimeout The read operation timed out (46.3 s); nvidia-2 black- |
| VG8 | visual_generation | BLOCKED | 0/2 | gymshark,second | gymshark run 1: feature disabled because no image provider is available: nvidia black-forest-labs/flux.1-dev: ReadTimeout The read operation timed out (46.3 s); nvidia-2 black- |
| VG9 | visual_generation | BLOCKED | 0/2 | gymshark,second | gymshark run 1: feature disabled because no image provider is available: nvidia black-forest-labs/flux.1-dev: ReadTimeout The read operation timed out (46.3 s); nvidia-2 black- |
| VG10 | visual_generation | BLOCKED | 0/2 | gymshark,second | gymshark run 1: feature disabled because no image provider is available: nvidia black-forest-labs/flux.1-dev: ReadTimeout The read operation timed out (46.3 s); nvidia-2 black- |
| VG11 | visual_generation | BLOCKED | 0/2 | gymshark,second | gymshark run 1: feature disabled because no image provider is available: nvidia black-forest-labs/flux.1-dev: ReadTimeout The read operation timed out (46.3 s); nvidia-2 black- |
| SW1 | swot | PASS | 8/8 | gymshark,second | 8/8 rows passed |
| SW2 | swot | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| SW3 | swot | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| SW4 | swot | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| IN1 | intelligence | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| IN2 | intelligence | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| IN3 | intelligence | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| MO1 | market_opportunity | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| MO2 | market_opportunity | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| MO3 | market_opportunity | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| MO4 | market_opportunity | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| MO5 | market_opportunity | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| CR1 | competitor_radar | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| CR2 | competitor_radar | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| CR3 | competitor_radar | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| CR4 | competitor_radar | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| CR5 | competitor_radar | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| CR6 | competitor_radar | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| CR7 | competitor_radar | PASS | 4/4 | gymshark,second | 4/4 rows passed |
| BD1 | brand_dna | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| BD2 | brand_dna | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| BD3 | brand_dna | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| BD4 | brand_dna | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| BD5 | brand_dna | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| AU1 | audience | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| AU2 | audience | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| AU3 | audience | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| AU4 | audience | PASS | 2/2 | gymshark,second | 2/2 rows passed |
<!-- LIVE-RESULTS-END -->
