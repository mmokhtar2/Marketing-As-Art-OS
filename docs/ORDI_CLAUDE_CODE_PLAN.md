# BIAA OR/DI ("ordi") — Claude Code Implementation Plan

Independent workstream. The live platform, signup/onboarding flow and existing engines are NOT modified beyond the 3 listed touch points (section 9).

## 0. Rules for Claude Code
- Work only on branches named `feat/ordi-<phase>`; open a PR per phase; the founder merges. Never merge to `main`.
- Do not touch `Backend/app/api/connector.py`, signup/onboarding, existing engines, existing pages.
- Everything is behind `ORDI_ENABLED` (default `false`) and admin-only until Phase 5.
- No new general-purpose LLM. Explanations reuse the existing routing (NVIDIA Nemotron first).
- No partnership/vendor is a prerequisite. Gurobi/cuOpt are optional adapters, off by default.
- No performance/accuracy claim in code, UI or copy unless a test in this repo produced the number.
- Never print or commit keys. Run existing backend + frontend test suites on every PR; they must stay green and unchanged.
- At pin time, verify each library's current version and license from its repo/model card and record it in `ordi/LICENSES.md`. Do not rely on this document's license notes.

## 1. Technology decision (first implementation set)

| Tech | Decision | Mission | License (verify at pin) | Hardware |
|---|---|---|---|---|
| HiGHS via Pyomo | **Phase 1** | LP/MIP/QP allocation: budgets, portfolios, product mix, capacity | MIT / BSD | CPU |
| OR-Tools (CP-SAT, routing) | **Phase 1 (scheduling), Phase 3 (routing)** | Shift/appointment/production scheduling, assignment, VRP | Apache-2.0 | CPU |
| NumPy/SciPy Monte Carlo | **Phase 2** | Seeded scenario distributions, stress tests, sensitivity | BSD | CPU |
| statsforecast baselines | **Phase 2** | Seasonal-naive/AutoETS baseline; mandatory comparator and fallback | Apache-2.0 | CPU |
| Chronos-2 | **Phase 2** | Probabilistic forecasting (revenue, demand, claims, load) | Apache-2.0 (verify model card) | CPU ok for small series; benchmark |
| XGBoost | **Phase 3** | Tabular propensity (churn, conversion, delay, no-show) | Apache-2.0 | CPU |
| DoWhy + EconML | **Phase 4** | Causal effect estimates, refutation, heterogeneity; data-gated | MIT | CPU |

Deferred / rejected for now (reason):
- **cuOpt**: needs NVIDIA GPU; Render has none. Optional adapter + benchmark spike in Phase 6 only when a GPU host exists.
- **TimesFM**: challenger to Chronos-2 in a Phase 6 benchmark only. One forecaster in production.
- **Moirai**: earlier weights were non-commercial licensed; reject unless the current weights license is verified commercial-OK.
- **SCIP/PySCIPOpt**: OR-Tools already bundles SCIP; add standalone only if a MINLP problem needs it.
- **LightGBM**: redundant with XGBoost; one boosted-tree library.
- **Gurobi**: adapter interface stub only (Pyomo makes this a solver-name swap). Never enabled in paid service without license terms.

Why Pyomo: one modeling layer over HiGHS now, SCIP/Gurobi/cuOpt-compatible later, so solver choice never leaks into industry configs.

## 2. Architecture

```
Browser ──> Existing FastAPI (Render web)  ──> NEW thin router /api/ordi/*  (auth, entitlement, enqueue, read)
                                                   │ insert row
                                                   ▼
                                  Supabase table ordi_jobs  (queue + audit)
                                                   ▲ claim: SELECT … FOR UPDATE SKIP LOCKED
                                                   │
                  NEW Render Background Worker  maa-ordi-worker  (no public ingress)
                     └─ capabilities: allocate · schedule · route · forecast · simulate · predict · causal
                                                   │ write result JSON
                                                   ▼
                                  ordi_results ──> router reads ──> explanation via EXISTING LLM routing (Nemotron)
```
- Queue = Postgres table in existing Supabase (no new infra). Upgrade path: Render Key Value + `arq` only if polling load demands.
- Worker holds only the Supabase service credential (reuse existing env var name). It calls no LLM. The backend generates the explanation once per result and caches it.
- Explanation guard: LLM receives only the structured result; a validator rejects any number in the text that is not in the result JSON (then falls back to a templated summary).
- Worker limits (env, with defaults): `ORDI_MAX_CONCURRENT=2`, per-job timeout 120s (forecast/MIP/route), per-user max 3 queued, max dataset 50k rows, memory-guard abort, `ORDI_KILL_SWITCH` stops claiming jobs.
- Job states: `queued → running → succeeded | failed | infeasible | insufficient_data | cancelled`. Retries: max 1, only for infrastructure failure.
- NVIDIA fair use: explanation calls counted per user/day through existing usage gate; cache aggressively; no key rotation.

## 3. Repo layout (all new)
```
ordi/
  LICENSES.md
  core/        schema.py  sufficiency.py  registry.py  audit.py  explain_guard.py
  capabilities/
    allocate/  schedule/  route/  forecast/  simulate/  predict/  causal/
  industries/  financial_services.yaml … marketing_advertising.yaml (10)
  datasets/synthetic/  (generators with fixed seeds; outputs labelled SYNTHETIC)
  worker/      Dockerfile  requirements.txt  main.py
  tests/
Backend/app/api/ordi.py                 (new router)
migrations/ordi_001_jobs_results.sql    (new tables + RLS by user_id)
Frontend/app/demo/ordi/[industry]/page.tsx   (new route, Phase 5)
```

## 4. Result contract (every capability returns this; enforced by a schema test)
`job_id, capability, industry, status, inputs{data_window, row_count, dataset_hash}, assumptions[], constraints[], method{name, version, solver_status}, outputs, uncertainty{intervals|scenarios|n_samples|seed}, data_sufficiency{level, checks[]}, fallback_used, unknowns[], provenance: "model_generated"|"measured", explanation`.
Rules: scenarios/forecasts are always `model_generated`; any output without uncertainty or solver status is a test failure.

## 5. Data requirements and fallback (initial thresholds, tune from backtests)
| Capability | Minimum for model | Below minimum behaviour |
|---|---|---|
| Forecast | ≥ 2 full seasonal cycles and ≥ 24 points | 12–23 points: statistical baseline only, wide intervals, flagged. < 12: `insufficient_data`, no forecast, list what to provide. Chronos-2 used only if it beats baseline on rolling-origin backtest, else baseline is returned. |
| Allocate | Objective + ≥ 1 budget/capacity constraint | Missing inputs: use industry-pack default constraints, each listed in `assumptions` as "template default". Infeasible: return binding constraints and relaxation suggestions, never a fabricated plan. |
| Schedule/Route | Demand/orders + resources + windows | Infeasible: report which constraint set conflicts; return best partial plan labelled partial. |
| Predict (XGBoost) | ≥ 500 labelled rows, ≥ 30 positives, time-split validation | Refuse model; return descriptive segmentation only. Show validation metrics, never raw score as fact. |
| Causal | Treatment + outcome + covariates, ≥ 1,000 rows, overlap check, refutations pass | Return "associational only" with the reason; never use causal wording. |
| Simulate | Distribution inputs or fitted history | No history: user-supplied ranges flagged as assumptions. Seed stored; reruns reproduce. |
Customer data never mixes with synthetic demo data. Demo outputs carry a visible `SYNTHETIC DEMO DATA` label.

## 6. Industry configuration (shared foundation)
An industry pack is YAML only: `kpis`, `dataset_schemas`, `constraint_templates`, `decision_models` (capability + params), `scenarios`, `copy`, `guardrails` (e.g. `human_review_required: true`, `no_automated_decisions: true`).
If an industry needs new Python, that is a missing shared capability, not an industry-specific fork.

| Industry | Capabilities composed (first demo problem) | Guardrail flags |
|---|---|---|
| Financial Services | forecast + allocate + simulate (capital/budget allocation, liquidity stress) | human review, decision support only |
| Insurance | forecast + schedule + predict (claims volume, adjuster staffing, triage ranking) | no underwriting/denial, fairness note |
| E-commerce & Retail | forecast + allocate (SKU demand, stock/media budget under margin) | — |
| SaaS & Technology | forecast + allocate + causal (ARR/churn, CS capacity) | causal gated |
| Logistics & Supply Chain | route + schedule + simulate (routes, time windows, disruption) | — |
| Manufacturing | schedule + allocate + simulate (production schedule, downtime) | — |
| Healthcare Operations | forecast + schedule + simulate (rosters, surge) | no clinical decisions, human review |
| Energy & Utilities | forecast + schedule + simulate (load, crews, outage stress) | human review |
| Real Estate | forecast + allocate + schedule (occupancy, maintenance teams) | — |
| Marketing & Advertising | forecast + allocate + causal (media mix, promo lift) | causal gated |

## 7. Phases and acceptance criteria

**Phase 0 — Foundation (S).** Migration, `ordi_jobs/results` with RLS, worker service skeleton, claim loop, kill switch, `/api/ordi/jobs` (create/get), schema + sufficiency core, `LICENSES.md`, hello-world capability.
Accept: job runs end-to-end on staging worker; killing the worker never affects web service; two users cannot read each other's jobs (RLS test); with `ORDI_ENABLED=false` every `/api/ordi/*` returns 404; existing test suites unchanged and green.

**Phase 1 — Optimization (M).** `allocate` (Pyomo+HiGHS: budget/portfolio/mix) and `schedule` (CP-SAT: shifts/appointments), constraint checker, infeasibility diagnostics, explanation + guard.
Accept: golden LPs match SciPy `linprog` objective within 1e-6; every returned schedule passes an independent constraint-checker; infeasible cases return diagnostics not a plan; explanation validator rejects an injected wrong number; p95 solve time recorded on the sample set (reported, not promised).

**Phase 2 — Forecast + Monte Carlo (M).** Baselines, Chronos-2 adapter, rolling-origin backtest harness, interval coverage report, `simulate`.
Accept: backtest report generated per dataset (MASE/sMAPE vs seasonal-naive, interval coverage); selection logic picks baseline when Chronos-2 does not beat it; fallback thresholds in section 5 enforced by tests; Monte Carlo reproducible for fixed seed; worker memory with Chronos-2 loaded measured and recorded to size the Render plan.

**Phase 3 — Routing + Prediction (M).** OR-Tools VRP with time windows/capacity; XGBoost with time-split validation.
Accept: routes verified by independent feasibility check; known small VRP instances reach reference cost; XGBoost refuses below data minimums; reports validation metrics and top drivers; no leakage test (future rows never in train).

**Phase 4 — Causal (S–M).** DoWhy/EconML behind a sufficiency gate.
Accept: on synthetic data with a planted effect, estimate's interval covers the true effect; refutation failures downgrade output to "associational"; zero causal wording when gate fails.

**Phase 5 — Industry packs + demos (L, in waves).** Wave A: Financial Services, E-commerce & Retail, Logistics (proves all capabilities). Wave B: remaining seven as YAML + synthetic data + KPI view only.
Accept per pack: synthetic generator seeded and labelled; pack validates against schema; demo page renders precomputed/synthetic results with assumptions, constraints, intervals, solver status and unknowns visible; public demo uses no customer data and is rate-limited; Wave B packs require zero new capability code (if they do, stop and add it to shared capabilities first). Existing site pages untouched.

**Phase 6 — Optional spikes (S each).** cuOpt benchmark on a GPU host, TimesFM vs Chronos-2 benchmark, Gurobi adapter stub.
Accept: written benchmark report with measured numbers and licenses; nothing enabled in production by default.

## 8. Test strategy (applies to all phases)
Golden/known-optimum problems; independent constraint checkers; rolling-origin backtests vs baseline; seeded reproducibility; synthetic data with planted truth for causal/predict; schema contract test on every capability; RLS isolation test; load test of the queue (concurrency caps hold); regression run of the full existing backend (1037) and frontend (164) suites on every PR.

## 9. Existing vs new
| Existing (unchanged) | New |
|---|---|
| All engines, pages, integrations, signup/onboarding, dashboards, `connector.py` | `ordi/` package, worker service, `Backend/app/api/ordi.py`, ordi migrations, `/demo/ordi/*` routes |
| **Only 3 touch points in existing files:** (1) one `include_router` line in `Backend/main.py`, (2) new feature keys in access/plans (admin-only until Phase 5), (3) optional env vars `ORDI_*` |  |

## 10. Infrastructure and cost notes
- New Render Background Worker (start at 2 GB RAM; resize from Phase 2 measurements). CPU-only torch wheels.
- No GPU, no new LLM key, no new vendor account. Costs: worker instance + Supabase rows + existing LLM usage.
- Dependencies (pin exact versions): pydantic, numpy, scipy, pandas, pyomo, highspy, ortools, statsforecast, xgboost, chronos-forecasting + torch (CPU), dowhy/econml (Phase 4 only).

## 11. First deliverable for Claude Code
Start Phase 0 on `feat/ordi-phase0`. Report: files added, tests added, existing-suite results, and anything that needed a touch point beyond section 9 (stop and ask if so).

## 12. Safe-release protocol (PRIORITY #1 — overrides every other section)
Production stays untouched until the founder has seen the results and approved the merge.

**A. Isolation while building (nothing reaches production)**
- All work on `feat/ordi-*` branches. No merge to `main` until the founder says so in writing.
- Separate preview stack, none of it shared with production:
  - Backend preview: a NEW Render web service `maa-ordi-preview` deploying from the feature branch (production service stays pinned to `main`; Phase 0 first task: confirm production auto-deploy branch is `main` and record it).
  - Worker: `maa-ordi-worker-preview`.
  - Database: a Supabase branch (or separate project) for the preview. The preview never connects to the production database or production user data.
  - Frontend: the Vercel preview URL for the branch (production domain is not affected).
- Preview env vars are separate; production env vars are not edited.

**B. Review step (founder sees the results first)**
- Preview is seeded with realistic synthetic data per industry (seeded generators, labelled SYNTHETIC DEMO DATA).
- Claude Code delivers a review pack per phase: preview URL, one sample result per capability, backtest/solver reports, existing-suite test results.
- Founder evaluates, then approves or requests changes. No approval = no merge.

**C. Merge design (so merging changes nothing visible)**
- Additive only: new files, new `ordi_*` tables, no ALTER/DROP on existing tables, no edits to existing logic.
- The single existing-file touch (`include_router` in `Backend/main.py`) is wrapped: lazy import inside try/except, and mounted only when `ORDI_ENABLED=true`. An ordi import error can never stop production from booting.
- `ORDI_ENABLED=false` in production at merge time; enable later, admin-only first.
- One squash merge per phase, so a single revert undoes it.

**D. Rollback ("Ctrl+Z"), fastest first**
1. Set `ORDI_ENABLED=false` on Render (seconds, no deploy).
2. Render "Rollback" to the previous deploy.
3. `git revert <squash-commit>` and push (PR).
4. Optional: drop `ordi_*` tables. They are isolated and harmless if left in place.
- Before each merge: tag `main` as `pre-ordi-<phase>` and record the current Render deploy ID.

**E. Merge gates (all required)**
Existing backend (1037) and frontend (164) suites green and unchanged; phase acceptance criteria met; preview reviewed and approved by the founder; `ORDI_ENABLED=false` confirmed in production; rollback steps rehearsed once on preview.
