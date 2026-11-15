# Final results

Branch `plan/maa-os-checks-and-fixes`, PR https://github.com/mmokhtar2/Marketing-As-Art-OS/pull/27 (draft, not merged).

**Status: in progress.** The earlier version of this file (2026-11-13: 12 pass, 72 blocked, no live logins) is replaced.
Everything below comes from live runs: a local backend built from this branch on port 8830
(`MAA_BACKEND_URL=http://127.0.0.1:8830`), real Supabase logins for the two eval accounts (Gymshark and the second
synthetic brand, Harbour & Finch Legal), the configured NVIDIA/Groq/OpenRouter providers and the configured judge model.
The suite is run one test file at a time (`pytest evals/<file> --runs=N`), never as one process. The stop condition in
PLAN.md section 8 is not yet met: stages not listed under "Live results" have not run, and each stage still needs
`--runs=3`.

A check is `PASS` only when every row (brand x run) passed. `BLOCKED` means it could not run and is **not** a pass.

## Stage order and state

| Stage | State |
|---|---|
| test_strategy | run 1 green (16/16 rows) |
| test_campaigns | run 1 green after three fixes (CA7, CA8 and the Arabic bug below); CA8 is also a [JUDGE] check and passed with the configured judge |
| test_auth_email | run 1 green (60/60 rows) |
| test_global | run 1 green (94/94 rows, G1-G10 and the isolation checks for both brands) |
| test_resilience, test_visual_lab, test_visual_generation | not run yet in this pass |
| [JUDGE] checks (SW4, VG7, VG8, ST7 render) | not run yet in this pass |
| Real-browser flow (`python -m evals.browser_flow`) and `evals/final/` | signup rejection and Visual Lab (both brands) captured; engines, radar, Instagram visuals and PDF pages not yet |

## Decisions and actions only the owner can take

1. **Enable the Supabase "Before User Created" hook** (Authentication > Hooks) pointing at
   `POST /api/auth/hooks/before-user-created`, with the secret in `SUPABASE_AUTH_HOOK_SECRET`. Until then a caller who
   skips the app and posts straight to Supabase can still create a personal-email account. See
   `audit/email-flow-map.md`.
2. **`MODEL_DEEPSEEK` is not live.** The health check reports `deepseek-ai/deepseek-v4-pro-0813` missing from NVIDIA's
   live model list. Market Opportunity lists it first; it falls back, but the id should be replaced.
3. **COGS rate.** ROI is margin based with a 40% COGS assumption (shown wherever ROI is shown) until a real rate is
   saved on the Brand Profile (`cogs_rate`) or set in `DEFAULT_COGS_RATE`.
4. **Channel benchmarks** are flagged as unverified in the ledger, the citations and Intelligence, except where a
   dated source is on file.
5. **Production database.** `brands.ai_context` is missing in production (migration 021). Everything in this branch
   reads and writes that column. No migration was applied; it needs the owner's go-ahead and a backup first.
6. **Visual Lab "Send to campaigns"** is hidden, not built (PLAN.md allows either).
7. **Pilot early access.** Production shows "Your 3-day early access has ended" for both pilot accounts unless they are
   added to `MAA_ADMIN_EMAILS` on Render. The local runs set it on the local backend process only; nothing was changed in
   production and the value is not committed.
8. **`MAA_CONNECTOR_SECRET` must be set on Render.** `process-prompt` is open when it is unset.

## Deviations and known gaps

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
- **The judge helper uses `reasoning_effort: low`, 4000 tokens and a 240 s timeout.** The configured judge model
  (Mistral Large 4 on NVIDIA) is a reasoning model: with 800 tokens it returned no JSON and one call took 30-160 s.
- Production `/api/entitlements/me` returns HTTP 404 (checked 2026-11-16): the account router was removed by ef87e2c on
  `main`. This branch re-mounts it; production needs this branch (or the same re-mount) deployed.
- The Competitor Radar page still draws its map from `/api/swot/analyze`; it does not render the new six-axis polygons.
- The Strategy page's Export button still builds its PDF in the browser; `POST /api/strategy/pdf` is not wired to it.
- Reel/Story storyboards are a shot list in words; no key-frame images or video are generated.
- Sentiment is "not computed" everywhere: no engine reads customer mentions yet.
- Commit ef87e2c (also on `main`) removed the `AccessControlMiddleware` and the ops, founder_notify, api_keys, commerce
  and posts routers from `Backend/main.py`. This branch re-mounts only the account router (`/api/plans`,
  `/api/entitlements/me`); the rest is an owner decision.
- The login page makes unauthenticated `/api/brand/memory` calls (401) before sign-in.

## Live results

<!-- LIVE-RESULTS-START -->
**34 check ids with a live result: 34 pass, 0 fail, 0 blocked.** (Generated by `python -m evals.make_final --write` from `evals/final_runs.txt`; a check not listed has not run yet.)

Stages and the run folders (`evals/runs/<folder>/results.csv`) behind them:

- strategy-runs1: 20261116-002429
- campaigns-runs1: 20261116-003632, 20261116-005651, 20261116-010810
- auth-email-runs1: 20261116-011150
- global-runs1: 20261116-011209

| Check | File | Status | Rows passed | Brands | Evidence |
|---|---|---|---|---|---|
| ST1 | strategy | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| ST2 | strategy | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| ST3 | strategy | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| ST4 | strategy | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| ST5 | strategy | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| ST6 | strategy | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| ST7 | strategy | PASS | 2/2 | gymshark,second | 2/2 rows passed |
| ST8 | strategy | PASS | 2/2 | gymshark,second | 2/2 rows passed |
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
<!-- LIVE-RESULTS-END -->
