# Final results

Branch `plan/maa-os-checks-and-fixes`, PR https://github.com/mmokhtar2/Marketing-As-Art-OS/pull/27 (draft, not merged).

**84 check ids: 12 pass on 3 consecutive runs, 0 fail, 72 blocked.**
Baseline was 0 pass, 12 fail, 72 blocked.

Runs used: 20261113-094912, 20261113-094951, 20261113-095013 (`pytest evals -q` against a local backend built from this
branch, `MAA_BACKEND_URL=http://127.0.0.1:8791`). Backend unit and route tests: 875 passed
(`python -m pytest -q --ignore=app/api/webhooks/tests/test_dodo_idempotency.py --ignore=live_fire_test.py`, run from
`Backend/` with `NVIDIA_API_KEY_2`, `GROQ_API_KEY_2`, `OPENROUTER_API_KEY_2` and `HUGGINGFACE_TOKEN` blank).

## What "blocked" means here

A blocked check did not run against a live login. It is **not** a pass. Every blocked check below needs the pilot
password, which is not set in this environment and which the agent may not ask for or type. The stop condition in
PLAN.md section 8 (every check green on 3 runs for both brands, with browser screenshots in `evals/final/`) is
therefore **not met**.

For each blocked check the "In-process proof" column names a test that runs the real route function with the model and
database stubbed and applies the same assertion the eval makes. That proves the code path. It does not prove the
deployment, the real model's behaviour, or the pilot's saved data.

## Blocked: evidence, command, alternative

| Constraint | Evidence | One-line command for the owner | Proposed alternative |
|---|---|---|---|
| Pilot password not set | `env var PILOT_GYMSHARK_PASSWORD is not set` on every login-dependent check | `$env:PILOT_GYMSHARK_PASSWORD='<password>'; $env:MAA_BACKEND_URL='http://127.0.0.1:8791'; python -m pytest evals -q --runs=3` | Run it against a Render preview deploy of this branch instead of a local server |
| Second synthetic brand does not exist | `PILOT_SECOND_EMAIL`, `PILOT_SECOND_PASSWORD`, `PILOT_SECOND_BRAND_ID` unset; no account "Harbour & Finch Legal" | Create the account by hand (work email), complete Brand DNA, then set the three variables and rerun the command above | Reuse any existing non-apparel test tenant and point the three variables at it |
| Judge model not configured (CA8, SW4, ST7 render, VG7, VG8) | `JUDGE_BASE_URL`, `JUDGE_API_KEY`, `JUDGE_MODEL` unset | `$env:JUDGE_BASE_URL='<openai-compatible url>'; $env:JUDGE_API_KEY='<key>'; $env:JUDGE_MODEL='<model from a different family>'` | Use the Groq endpoint already configured for the backend with a non-NVIDIA model |
| Real-browser checks and screenshots (AF3, `evals/final/`) | `MAA_FRONTEND_URL` unset; Python `playwright` not installed | `pip install playwright; playwright install chromium; $env:MAA_FRONTEND_URL='http://localhost:3000'` | Run the frontend from this branch locally (`npm run dev` in `Frontend/`) rather than against production |
| Deployed signup route (EM1 against production) | `POST /api/auth/signup` is 404 on production until this branch is merged | none: it passes against the local backend | Deploy the branch to a preview service |

## Decisions and actions only the owner can take

1. **Enable the Supabase "Before User Created" hook** (Authentication > Hooks) pointing at
   `POST /api/auth/hooks/before-user-created`, with the secret in `SUPABASE_AUTH_HOOK_SECRET`. Until then a caller who
   skips the app and posts straight to Supabase can still create a personal-email account. See
   `audit/email-flow-map.md`.
2. **`MODEL_DEEPSEEK` is not live.** The new health check reports `deepseek-ai/deepseek-v4-pro-0813` missing from
   NVIDIA's live model list. Market Opportunity lists it first; it falls back, but the id should be replaced.
3. **COGS rate.** ROI is margin based with a 40% COGS assumption (shown wherever ROI is shown) until a real rate is
   saved on the Brand Profile (`cogs_rate`) or set in `DEFAULT_COGS_RATE`.
4. **Channel benchmarks are unverified placeholders** (flagged as such in the ledger, the citations and Intelligence).
   Only Meta and Instagram have a source URL on file.
5. **Production database.** `brands.ai_context` is missing in production (migration 021). Everything in this branch
   reads and writes that column. No migration was applied; it needs the owner's go-ahead and a backup first.
6. **Visual Lab "Send to campaigns"** is hidden, not built (PLAN.md allows either).

## Deviations and known gaps

- **AU1-AU4 are reported, not blocking.** The Audience route keeps its existing behaviour of shipping its best attempt
  with warnings when its time budget is used up; failures feed one correction retry and then appear as `fail` on the
  quality gate. PLAN.md asks for a block.
- **ST4 check adapted** (`evals/test_strategy.py`): the mix is stored as a dict in the internal ledger and as a list in
  the public one; the check now compares (channel, share) pairs across both. Nothing else in `evals/` was changed.
- **W9/W10 and W11/W12 share a commit each** (they share a module). PLAN.md asks for one commit per workstream.
- The Competitor Radar page still draws its map from `/api/swot/analyze`; it does not render the new six-axis polygons.
- The Strategy page's Export button still builds its PDF in the browser; `POST /api/strategy/pdf` is not wired to it.
- Reel/Story storyboards are a shot list in words; no key-frame images or video are generated.
- Sentiment is "not computed" everywhere: no engine reads customer mentions yet, so there is nothing to compute from.
- Ten older backend tests fail when the second provider keys in `Backend/.env` are loaded. That predates this branch.

## Every check

| Check | Status | Runs (1, 2, 3) | Evidence | In-process proof |
|---|---|---|---|---|
| AF1 | PASS | PASS, PASS, PASS | passes on live run | Backend/tests/test_w6_visual_lab.py |
| AF2 | PASS | PASS, PASS, PASS | passes on live run | Backend/tests/test_w6_visual_lab.py |
| AF3 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | MAA_FRONTEND_URL not set for the real-browser check | Backend/tests/test_w6_visual_lab.py (needs a real browser) |
| AU1 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w11_w12_audience_brand_dna.py |
| AU2 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w11_w12_audience_brand_dna.py |
| AU3 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w11_w12_audience_brand_dna.py |
| AU4 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w11_w12_audience_brand_dna.py |
| BD1 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w11_w12_audience_brand_dna.py |
| BD2 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w11_w12_audience_brand_dna.py |
| BD3 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w11_w12_audience_brand_dna.py |
| BD4 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w11_w12_audience_brand_dna.py |
| BD5 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w11_w12_audience_brand_dna.py |
| CA1 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w4_campaigns.py |
| CA2 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w4_campaigns.py |
| CA3 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w4_campaigns.py |
| CA4 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w4_campaigns.py |
| CA5 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w4_campaigns.py |
| CA6 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w4_campaigns.py |
| CA7 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w4_campaigns.py |
| CA8 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w4_campaigns.py (needs the judge model (code path covered)) |
| CR1 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w3_competitor_radar.py |
| CR2 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w3_competitor_radar.py |
| CR3 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w3_competitor_radar.py |
| CR4 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w3_competitor_radar.py |
| CR5 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w3_competitor_radar.py |
| CR6 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | covered by CR1 for Gymshark | Backend/tests/test_w3_competitor_radar.py |
| CR7 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w3_competitor_radar.py |
| EM1 | PASS | PASS, PASS, PASS | passes on live run | Backend/tests/test_email_policy.py |
| EM2 | PASS | PASS, PASS, PASS | passes on live run | Backend/tests/test_email_policy.py |
| EM3 | PASS | PASS, PASS, PASS | passes on live run | Backend/tests/test_email_policy.py |
| EM4 | PASS | PASS, PASS, PASS | passes on live run | Backend/tests/test_email_policy.py |
| EM5 | PASS | PASS, PASS, PASS | passes on live run | Backend/tests/test_email_policy.py |
| EM6 | PASS | PASS, PASS, PASS | passes on live run | Backend/tests/test_email_policy.py |
| EM7 | PASS | PASS, PASS, PASS | passes on live run | Backend/tests/test_email_policy.py |
| EM8 | PASS | PASS, PASS, PASS | passes on live run | Backend/tests/test_email_policy.py |
| G1 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w1_route_contract.py, test_foundations.py |
| G2 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w1_route_contract.py, test_foundations.py |
| G3 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w1_route_contract.py, test_foundations.py |
| G4 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w1_route_contract.py, test_foundations.py |
| G5 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w1_route_contract.py, test_foundations.py |
| G6 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w1_route_contract.py, test_foundations.py |
| G7 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w1_route_contract.py, test_foundations.py |
| G8 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w1_route_contract.py, test_foundations.py |
| G9 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w1_route_contract.py, test_foundations.py |
| G10 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w1_route_contract.py, test_foundations.py |
| IN1 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w9_w10_intelligence_swot.py |
| IN2 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w9_w10_intelligence_swot.py |
| IN3 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w9_w10_intelligence_swot.py |
| MO1 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w7_market_opportunity.py (covered with stubbed providers) |
| MO2 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w7_market_opportunity.py |
| MO3 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w7_market_opportunity.py |
| MO4 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w7_market_opportunity.py |
| MO5 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w7_market_opportunity.py |
| RS1 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w13_resilience.py (covered through the HTTP layer with stubbed providers) |
| RS2 | PASS | PASS, PASS, PASS | passes on live run | Backend/tests/test_w13_resilience.py |
| ST1 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w1_route_contract.py, test_foundations.py |
| ST2 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w1_route_contract.py, test_foundations.py |
| ST3 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w1_route_contract.py, test_foundations.py |
| ST4 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w8_strategy.py |
| ST5 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w8_strategy.py |
| ST6 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w8_strategy.py |
| ST7 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w8_strategy.py (PDF text covered; Arabic page-render judgement is not) |
| ST8 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w1_route_contract.py, test_foundations.py |
| SW1 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w9_w10_intelligence_swot.py |
| SW2 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w9_w10_intelligence_swot.py |
| SW3 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w9_w10_intelligence_swot.py |
| SW4 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w9_w10_intelligence_swot.py (needs the judge model) |
| VG1 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w5_visuals.py |
| VG2 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w5_visuals.py |
| VG3 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w5_visuals.py |
| VG4 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w5_visuals.py |
| VG5 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w5_visuals.py |
| VG6 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w5_visuals.py |
| VG7 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w5_visuals.py (needs the judge model) |
| VG8 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w5_visuals.py (needs the judge model (generation-time safety check covered)) |
| VG9 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w5_visuals.py |
| VG10 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w5_visuals.py |
| VG11 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w5_visuals.py |
| VL1 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w6_visual_lab.py |
| VL2 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w6_visual_lab.py |
| VL3 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w6_visual_lab.py |
| VL4 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w6_visual_lab.py |
| VL5 | PASS | PASS, PASS, PASS | passes on live run | Backend/tests/test_w6_visual_lab.py |
| VL6 | BLOCKED | BLOCKED, BLOCKED, BLOCKED | env var PILOT_GYMSHARK_PASSWORD is not set | Backend/tests/test_w6_visual_lab.py |
