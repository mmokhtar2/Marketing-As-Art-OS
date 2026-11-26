# BIAA OR/DI

Plan: [`docs/ORDI_CLAUDE_CODE_PLAN.md`](../docs/ORDI_CLAUDE_CODE_PLAN.md). Section 12 (safe release) overrides
everything else. **Status: Phase 2, forecast and Monte Carlo.** `allocate`, `schedule`, `forecast`, `simulate`
and `hello`.

> **Chronos-2 is unverified.** The adapter exists and is tested against a stand-in, but the real model has never
> been installed or run, and the worker image does not contain it. Every forecast today returns a statistical
> baseline and says why. See [`docs/ordi/phase2_resources.md`](../docs/ordi/phase2_resources.md).

## Pieces

| Where | What |
|---|---|
| `Backend/app/api/ordi.py` | `POST /api/ordi/jobs`, `GET /api/ordi/jobs/{id}`. Admin only. Mounted only when `ORDI_ENABLED=true` |
| `migrations/ordi_001_jobs_results.sql` | `ordi_jobs`, `ordi_results`, row level security, four queue functions |
| `ordi/core` | result contract, data sufficiency, registry, conflict finder, explanation and guard, packs |
| `ordi/capabilities` | `allocate` (Pyomo + HiGHS), `schedule` (OR-Tools CP-SAT), `forecast` (statsforecast, optional Chronos-2), `simulate` (NumPy + SciPy), `hello` |
| `ordi/industries` | one YAML pack per industry: six ready, four stubs |
| `ordi/datasets/synthetic` | seeded generators; everything is labelled SYNTHETIC DEMO DATA |
| `ordi/benchmarks` | solve-time measurement; results in `docs/ordi/` |
| `ordi/worker` | claim loop; one process per job |

Adding a capability means registering it in `ordi/core/registry.py` **and** listing its name in
`CAPABILITIES` in the router (a test fails if they differ).

## Tests

From the repository root, with Python 3.11:

    pip install -r ordi/tests/requirements.txt
    python -m pytest ordi/tests

They use a throwaway local PostgreSQL and a stand-in for Supabase's REST API. They never contact a real project.
`.github/workflows/ordi.yml` runs them when a file under `ordi/` changes. **A change only to the router, the
migration or the mount in `Backend/main.py` does not trigger it.**

## allocate

Dataset: one row per item, `{"id", <numeric fields>, "lower"?, "upper"?, "type"?: "continuous|integer|binary", <labels>}`.

    "params": {
      "objective": {"sense": "maximize", "field": "margin",
                    "risk": {"aversion": 3, "covariance": {"a": {"a": 0.04, "b": 0.01}}}},   // optional, convex QP
      "constraints": [
        {"name": "budget", "field": "unit_cost", "sense": "<=", "rhs": 25000},
        {"name": "apparel_cap", "kind": "share", "field": "unit_cost", "where": {"category": "apparel"},
         "sense": "<=", "share": 0.5}],
      "time_limit_s": 30, "mip_gap": 0.0001, "seed": 0, "use_template_defaults": true, "model": "stock_budget"
    }

A constraint with neither `field` nor `coefficients` counts each item once. Items are non-negative unless `lower`
says otherwise. Outputs: allocation, objective, per-constraint activity, slack and shadow price (LP and QP only),
MIP gap. Limits: 20,000 items, 2,000 constraints, 500 items with a risk term, `time_limit_s` at most 60.

## schedule

Rows: `resource` plus `shift` (problem `rostering`, `shifts`, `assignment`) or `task` (`intervals`,
`appointments`, `production`). All times are whole numbers in one unit. Fields are listed at the top of
`ordi/capabilities/schedule/inputs.py`. Hard rules: coverage, skills, availability, rest, workload, release and
deadline, eligibility, precedence, horizon, one thing at a time. Soft: preferences, cost, balance, lateness,
makespan, dropped optional work. Limits: resources x demand at most 100,000, `time_limit_s` at most 25.

## forecast

Dataset: one series, a row per period: `{"date": "2026-01-05", "value": 12}` (hourly `2026-01-05T13:00`; frequency
`step` uses a whole number under `step`).

    "params": {"frequency": "hourly|daily|weekly|monthly|quarterly|step", "horizon": 14, "season_length": 7,
               "levels": [80, 95], "value_field": "value", "time_field": "date", "series": "units",
               "use_model": true, "allow_negative": false, "seed": 0}

- **Data rules** (plan section 5): under 12 observations `insufficient_data`; 12 to 23, or fewer than two seasonal
  cycles, or filled gaps: `limited`, statistical baseline only, intervals widened 1.5 times; otherwise the full
  method. Gaps up to 5% of periods and 2 in a row are interpolated and listed; more is `insufficient_data`.
- **Baselines**: seasonal naive (mandatory comparator) and AutoETS; the better on the backtest is the baseline.
- **Backtest**: up to 5 non-overlapping rolling-origin windows; MAE, MASE, sMAPE and observed against nominal
  interval coverage for every model.
- **Chronos-2** replaces the baseline only if its backtest error is strictly lower. Otherwise the baseline is
  returned with `fallback_used` and `outputs.fallback_reason`. `outputs.chronos.status` is `used`, `not_beaten`,
  `not_eligible`, `unavailable` or `disabled`. It loads only local model files unless
  `ORDI_CHRONOS_ALLOW_DOWNLOAD=true`.
- One series per job. Horizon at most half the history, and at most 400.

## simulate

    "params": {
      "variables": {"volume": {"distribution": "bootstrap", "column": "volume"},
                    "price": {"distribution": "triangular", "low": 8, "mode": 10, "high": 15}},
      "metric": {"name": "revenue", "expression": {"op": "mul", "args": ["volume", "price"]}},
      "n_samples": 10000, "seed": 0, "worse": "lower", "tail_level": 0.95,
      "correlations": [{"a": "volume", "b": "price", "rho": -0.3}],
      "scenarios": [{"name": "slump", "changes": {"volume": {"scale": 0.7}}}],
      "thresholds": [{"name": "below_target", "op": "<", "value": 5000}]}

Distributions: `normal`, `lognormal`, `uniform`, `triangular`, `discrete`, `fixed`, and from the dataset
`bootstrap` or `fit_normal` (12 observations at least; under 24 is `limited`; with no history at all the result is
`limited` and every variable is listed as an assumption). Expressions are data (`add sub mul div min max`), never
code. Outputs: percentiles, tail value and tail average, threshold probabilities, scenarios on the same draws,
and a sensitivity ranking (each variable from its 10th to its 90th percentile, others at their medians).

## Outcomes

| status | solver_status | outputs |
|---|---|---|
| `succeeded` | `optimal`, `time_limit_feasible`, `feasible_time_limit`, `selected_by_backtest`, `baseline_without_backtest`, `sampled` | outputs that passed the capability's checker |
| `infeasible` | `infeasible` | the conflicting rules, `minimal` true or false; allocate adds relaxations and **no plan**; schedule adds a plan labelled PARTIAL |
| `insufficient_data` | none | nothing; `unknowns` lists what to provide |
| `failed` | `unbounded`, `time_limit_no_solution` | nothing; `unknowns` says why |

A solution the checker rejects fails the job (`SolutionRejected`) with no result and no retry.

**Reproducibility.** Same input and seed give the same result when the solve finishes. A MIP stopped by its time
limit may differ between runs. A schedule uses a deterministic work budget (`time_limit_s`) with a wall-clock cap
of twice that, and says so if the clock ended the search.

**Explanations** are templates over the result (`ordi/core/explain.py`); no language model is called.
`ordi/core/explain_guard.py` rejects any line that is not a sentence the result supports. A model-written
explanation would need a backend change, which is not part of this phase.

## Environment variables

| Name | Web | Worker | Default |
|---|---|---|---|
| `ORDI_ENABLED` | yes | yes | `false`. Only the word `true` enables |
| `ORDI_MAX_ROWS` | yes | yes | `50000` |
| `ORDI_MAX_QUEUED_PER_USER` | yes | | `3` |
| `ORDI_KILL_SWITCH` | | yes | unset. Any value except `0/false/no/off` stops claiming |
| `ORDI_MAX_CONCURRENT` | | yes | `2` |
| `ORDI_JOB_TIMEOUT_S` | | yes | `120` |
| `ORDI_MAX_MEMORY_MB` | | yes | `768` per job process |
| `ORDI_POLL_INTERVAL_S` | | yes | `2` |
| `ORDI_CHRONOS_ALLOW_DOWNLOAD` | | yes | unset: only model files already present are loaded |
| `ORDI_CHRONOS_MODEL`, `ORDI_CHRONOS_REVISION` | | yes | the pinned `amazon/chronos-2` revision |
| `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SECRET_KEY` | existing | yes | preview project values on preview |

On Render, changing a variable restarts the service.

## Job life cycle

`queued → running → succeeded | failed | infeasible | insufficient_data | cancelled`

- A job whose process crashes, or whose worker shuts down or disappears, is queued again **once**.
- A timeout, a memory abort, a code error or an oversized dataset fails the job with no retry.
- A job abandoned by a killed worker is recovered after its lease (timeout + 60 s), by the next claim.

## Preview stack (founder action; nothing below has been created)

1. **Database.** Create a Supabase branch or separate project. Run `migrations/ordi_001_jobs_results.sql` in its
   SQL editor. Expect two rows with `rls = true`. The web service also expects the platform's existing tables
   there; check that the preview project has them.
2. **Web.** New Render web service `maa-ordi-preview`, branch `feat/ordi-phase0`, root directory `Backend`, build
   `pip install -r requirements.txt`, start `uvicorn main:app --host 0.0.0.0 --port $PORT`. Set `ORDI_ENABLED=true`,
   `MAA_ADMIN_EMAILS`, and the **preview** Supabase URL and keys. Do not copy production credentials for email,
   WhatsApp, Telegram, payments or social accounts: the full backend runs scheduled jobs.
3. **Worker.** New Render Background Worker `maa-ordi-worker-preview`, Docker runtime, same branch, root directory
   **empty**, Dockerfile path `ordi/worker/Dockerfile`, 2 GB. Set `ORDI_ENABLED=true` and the **preview**
   Supabase URL and service key only.
4. **Check.** As an admin: create a `hello` job and read it back; sign in as a second admin and confirm 404 for the
   first one's job; read both users' rows through Supabase with their own tokens; stop the worker and confirm the
   web service still answers.

## Release record

Read from Render on 2026-11-25 (read only; nothing was changed):

| | |
|---|---|
| Production web service | `marketing-as-art-backend` (`srv-d7abr214tr6s73e90oo0`) |
| Auto-deploy branch | `main`, on every commit |
| Root directory | `Backend` |
| Instance plan shown by Render | `free` (`Backend/render.yaml` says `starter`) |

Before each merge: tag `main` as `pre-ordi-<phase>` and record the current Render deploy ID here.

## Rollback, fastest first

1. Set `ORDI_ENABLED=false` (and `ORDI_KILL_SWITCH=true` on the worker).
2. Render "Rollback" to the previous deploy.
3. `git revert <squash-commit>` in a pull request.
4. Optional, destroys OR/DI data only:

        drop function if exists public.ordi_enqueue_job(uuid, text, text, jsonb, jsonb, int),
          public.ordi_claim_job(text, int), public.ordi_finish_job(uuid, text, text, jsonb, text),
          public.ordi_release_job(uuid, text, text);
        drop table if exists public.ordi_results, public.ordi_jobs;

## Known limits (Phase 0)

- Industry-pack template defaults are numbers chosen for the synthetic data. A result that uses one says
  "template default" and is graded `limited`.
- Pack-level scenario descriptions are not executed; a `simulate` model's own `scenarios` are.
- A forecast's reported backtest also chose the model, so its error is likely optimistic.
- Only `linprog`, which also uses HiGHS, is the reference for the golden LPs; hand-solved cases cover the rest.
- With ORDI off, `/api/ordi/*` behaves like any address that does not exist: 404, except for the platform-wide
  refusals that apply to every address (403 for an API key or an account in review, 429 over the IP rate limit).
- Account data export does not include OR/DI rows. Deleting the account removes them.
- Nothing purges old jobs or their stored datasets.
- If the database hangs while a result is being saved, the worker's supervision of other jobs waits with it.
