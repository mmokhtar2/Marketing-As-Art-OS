# BIAA OR/DI

Plan: [`docs/ORDI_CLAUDE_CODE_PLAN.md`](../docs/ORDI_CLAUDE_CODE_PLAN.md). Section 12 (safe release) overrides
everything else. **Status: Phase 4, causal.** `allocate`, `schedule`, `forecast`, `simulate`, `route`, `predict`,
`causal` and `hello`.

> **Chronos-2 is optional and not in the default worker image**, so forecasts from that image return a statistical
> baseline and say why. The optional image (`ordi/worker/Dockerfile.chronos`) was run on a development laptop, not on
> Render. It **needs `ORDI_MAX_MEMORY_MB=1536`** (the default stops every Chronos-2 job) and, on a 2 GB worker,
> `ORDI_MAX_CONCURRENT=1`. See
> [`docs/ordi/phase2_chronos_verified.md`](../docs/ordi/phase2_chronos_verified.md). Worker size:
> [`docs/ordi/worker_sizing.md`](../docs/ordi/worker_sizing.md).

## Pieces

| Where | What |
|---|---|
| `Backend/app/api/ordi.py` | `POST /api/ordi/jobs`, `GET /api/ordi/jobs/{id}`. Admin only. Mounted only when `ORDI_ENABLED=true` |
| `migrations/ordi_001_jobs_results.sql` | `ordi_jobs`, `ordi_results`, row level security, four queue functions |
| `ordi/core` | result contract, data sufficiency, registry, conflict finder, explanation and guard, plain summary, comparisons, packs |
| `ordi/capabilities` | `allocate` (Pyomo + HiGHS), `schedule` (OR-Tools CP-SAT), `forecast` (statsforecast, optional Chronos-2), `simulate` (NumPy + SciPy), `route` (OR-Tools routing, CP-SAT proofs), `predict` (XGBoost), `causal` (DoWhy + EconML), `hello` |
| `ordi/industries` | one YAML pack per industry: ten ready |
| `ordi/datasets/synthetic` | seeded generators and the cut-down refusal datasets; everything is labelled SYNTHETIC DEMO DATA |
| `ordi/benchmarks` | stored demo results (`demo_samples`), time and memory measurements; results in `docs/ordi/` |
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
- **Long series**: above 4,000 periods AutoETS fits one model (additive error, no trend, additive season; no season
  when it is longer than 24) instead of searching several. The whole history is still used. A trend is therefore not
  modelled on such a series. The result says so. Timings: [`docs/ordi/phase5c_engine.md`](../docs/ordi/phase5c_engine.md).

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

## route

Rows: `depot` (`id`, `lat`, `lon`, `window`?), `vehicle` (`id`, `capacity`, `start_depot`?, `end_depot`?, `shift`?,
`max_distance`?, `cost_per_distance`?, `fixed_cost`?) and `stop` (`id`, `lat`, `lon`, `demand`?, `service_time`?,
`window`?, `optional`?, `drop_penalty`?). Times are whole minutes; a window limits when service starts.

    "params": {"speed_kmh": 30, "detour_factor": 1.3,
               "matrix": {"ids": [...], "distance": [[...]], "time": [[...]]},     // instead of lat and lon
               "allow_drop": false, "drop_penalty": 50, "time_limit_s": 20, "solution_limit": 500, "seed": 0}

- **No map service is called.** Without a matrix, distances are great-circle lines times `detour_factor`. Without
  `speed_kmh`, 40 km/h is used, the result says "template default" and is graded `limited`.
- Each vehicle makes one trip. A stop must be served unless it has a drop penalty.
- Outputs: routes with arrival, service start, departure and running load; cost and distance; unserved stops with a
  reason (`demand_exceeds_every_capacity`, `time_window_unreachable`, `vehicle_hours_too_short`,
  `exceeds_max_distance`, `traded_off`, `conflicts_with_other_stops`); solver status; gap.
- **Gap** is reported only when the search says the plan is optimal. Otherwise it is `null`: the routing library
  proves no lower bound.
- **Checker** (`route/check.py`, shares no code with the solver): capacity, windows, depot and shift rules, maximum
  distance, every stop served exactly once or reported unserved, all totals. Any violation fails the job.
- **Infeasible** is reported only when proven, by arithmetic (a stop no vehicle can serve; demand above the fleet)
  or by an exact CP-SAT model (up to vehicles x (stops + 1)^2 = 60,000). The result lists the conflicting rules and
  a plan labelled PARTIAL. If a complete plan is neither found nor disproven, the job is `failed` with
  `no_complete_plan_found` and no plan.
- Limits: 500 stops, 100 vehicles, 20 depots, `time_limit_s` at most 60.
- Not modelled: breaks, pickup and delivery pairs, reloading, time-of-day traffic, several load dimensions.

## predict

Rows: one per observation: `{"id": "c-1", "date": "2025-03-04", "churned": 1, <features>}`. A row with an empty
outcome is estimated.

    "params": {"target": "churned", "time_field": "date", "task": "classification|regression",
               "positive_value": "left", "features": [...], "leakage_columns": [...], "allow_columns": [...],
               "label_horizon_days": 30, "mode": "model|describe", "seed": 0}

- **Refuses** (`insufficient_data`, listing what is missing) below 500 labelled rows, 30 positives, 30 negatives,
  2 usable feature columns or 3 different times; or when the middle or latest period has under 5 of either outcome
  (training under 10). The feature, per-period and negative minimums are this module's own rules.
- `mode: "describe"` returns observed figures by segment and fits nothing.
- **Time split only**: earliest 60% train, next 20% stop the boosting and choose the model, latest 20% measure it.
  Rows sharing a time are never divided. `label_horizon_days` also drops rows whose outcome was not yet known at a
  boundary. The measured model makes the estimates; it is not refitted on later rows.
- **Leakage guard**, decided on training rows only. Rejected: declared columns, copies of the outcome, columns (or
  their blanks) that alone predict it (AUC 0.99 or more, rank correlation 0.995, over 20 rows at least), and dates
  later than the row's own time. Flagged but used: names resembling the outcome. `allow_columns` lets a rejected
  column through, flagged; never an exact copy. **It cannot find every leak.**
- **Models**: XGBoost, a linear model and the average. A model must beat the average's tuning error by 1%; XGBoost
  must also beat the linear model, else the baseline is returned with `fallback_used` and a reason. If neither beats
  the average, no row estimate is given. If XGBoost cannot be loaded, a baseline is used and said.
- Outputs: AUC, PR-AUC, log loss, Brier and calibration, or MAE, RMSE, R2 and 80% ranges; resampled 90% intervals;
  inputs the model relies on (never called causes); up to 1,000 estimates.
- Limits: 200 feature columns, 50 values per text column, rows x feature columns at most 2,000,000.

## causal

Rows: one per unit: the treatment, the outcome, and covariates measured **before** treatment.

    "params": {"treatment": "promoted", "outcome": "units", "covariates": ["prior_units", "tier"],
               "design": "observational|randomized", "treated_value": "offer", "time_field": "date",
               "post_treatment_columns": [...], "confirmed_pre_treatment": [...],
               "mode": "estimate|associational", "seed": 0}

**A result may speak of causes only if the gate and all three refutations pass.** Even then the claim rests on
assumptions that no check can test: no unmeasured factor linked to both treatment and outcome (unless assignment was
random), overlap, and no interference between rows.

- **Gate** (`insufficient_data`, nothing estimated, no causal wording): at least 1,000 complete rows; 100 treated and
  100 control rows, or 10 distinct values of a quantity treatment; at least one covariate unless randomized; an
  outcome that varies; overlap (at most 10% of rows with an estimated chance of treatment outside 0.05 to 0.95; for a
  quantity, covariates account for at most 90% of it); no covariate that looks measured afterwards (declared; a name
  with `post`, `after`, `followup`, `subsequent`; a near copy of the outcome; one that follows the treatment almost
  exactly; a date later than the row's time; after random assignment, a standardised difference above 0.2). A name or
  a randomized imbalance can be confirmed with `confirmed_pre_treatment`, which flags it. The 100/100, 10, 90%, 10%
  and 0.2 limits are this module's own rules. **The signs cannot reveal every column affected by the treatment.**
- **Estimator**: yes/no treatment: EconML `LinearDRLearner` (doubly robust); quantity: `LinearDML` (effect of one
  more unit). Covariates and their squares, linear and logistic nuisance models, three-fold cross-fitting. DoWhy
  states the adjustment set. Output: estimate, 95% interval, unadjusted difference, balance before and after
  weighting, overlap, counts.
- **Refutations** (DoWhy, 20 runs each): shuffled treatment must always give a smaller estimate and average near
  zero; an added random column may move it by at most 10%; four fifths of the rows must keep the sign and stay within
  50%. Any failure: `claim` and `provenance` become `associational`, `fallback_used`, and the explanation starts "This
  is not a causal claim." A real but small effect will often fail these.
- `mode: "associational"` returns the plain difference only.
- **Wording**: `ordi/core/wording.py`. The explanation guard rejects causal words on any result that has not earned
  them, and the result contract rejects them anywhere in such a `causal` result.
- Limits: 50,000 rows, 30 covariates, 20 values per text covariate, rows x model inputs at most 1,200,000. Measured behaviour, including where the interval
  fails: [`docs/ordi/phase4_coverage.md`](../docs/ordi/phase4_coverage.md).

## Comparisons

`ordi.core.compare.attach(job, result)` adds a `comparison` block to a succeeded allocation, schedule or route. Every
figure in it is a real solve by the same capability.

**The worker does not call it.** One comparison solves the problem about ten more times, which the job time limit does
not allow for. It runs when the stored demo samples are built; a job sent to the API has `comparison: null`.

| Part | What |
|---|---|
| `baseline` | The same problem under the same constraints by a simple rule, always labelled **"vs a simple rule"** (never against anyone's own process). Checked by the capability's independent checker. `status` is `incomplete` when the rule cannot meet every constraint, and then no figure is given |
| `stances` | `conservative`, `balanced`, `aggressive`: the pack's changes to the inputs, solved. Balanced changes nothing |
| `sensitivity` | Each input the pack lists, scaled by 0.9 and 1.1 and solved: whether the plan changed, how many items, and the range of the objective |

| Capability | Simple rule |
|---|---|
| allocate (amounts) | proportional split: the same fraction of every upper limit, over-represented share groups scaled down first |
| allocate (yes or no items) | first-fit in the order listed |
| schedule (rosters) | first-fit: skilled shifts first, then by start; first listed eligible person |
| schedule (jobs) | first-fit: in release order, on whichever eligible resource can start soonest |
| route | nearest-neighbour, one vehicle at a time |

The rules ignore the objective (costs, preferences, due times), so a gap to them is not a measured saving. A plan
counted as changed may be a tie between equally good plans, or, for routes, a different search path.

Pack format: `stances` (a list of the three, each with `changes: {model: [change]}` and a sentence per changed model
in `descriptions`) and `sensitivity`
(`{model: [input]}`). A change is `{part: rows|constraints|params, where?, field, scale | add}`. The key is `part`
because YAML reads `on` as true. `where: {id: "$largest"}` picks the item with the largest field times amount.

## Plain summary

Every result of a decision capability carries `plain_summary`: `shows`, `decide`, `check`. The sentences are
templates (`ordi/core/summary.py`) filled from the result; no language model is called. The contract rejects any
summary that is not exactly what the templates give, any number or name the result does not hold, and causal words on
a result that has not earned them.

## What-If grids

One decision model of each industry also stores runs solved ahead of time, under the sample's `what_if` block. The
demo's What-If tab only chooses between them: nothing is solved, estimated or interpolated in the browser.

    python -m ordi.benchmarks.what_if_samples             # each industry not already complete
    python -m ordi.benchmarks.what_if_samples --verify    # solve every grid again and compare; writes nothing
    node Frontend/lib/ordi-demo/sync-samples.mjs          # then copy to the frontend

- Pack format (`what_if`): the `model`; two `levers`, each a change to the job's inputs (as in the stances) with five
  `steps`, one of them unchanged; four `scenarios`, Base first, each a point of that grid. At most 25 runs.
- Each run stores its lever values, status, objective, difference from Base, key outputs, the limits it uses in full,
  the plan's changes against Base and sentences built from those figures (`ordi/core/whatif_contract.py`, which
  refuses a block whose sentences or differences do not follow from its numbers). Solve times go to
  `ordi/fixtures/phase5e_whatif_runs.json`.
- Industries are written one at a time, so an interrupted run continues. A change to a grid, its job or its data
  makes the stored block stale; a test fails until it is solved again.
- Allocations and rosters are solved to a proven best plan. A route search proves no lower bound and says so. Its
  feasibility proof is limited by the clock, so on a slower or busy machine a tight route point can end differently.
- Financial services also stores a capital decision: one total over named dimensions, solved under a stated policy
  and under at least three alternatives. The recommendation is the highest assumed value among the runs that meet the
  policy. The values, floors and ceilings are assumptions in the pack, not data.
- The worker does not call any of this, and no API serves it.

## Refusals

Three stored results in `ordi/fixtures/refusals/` show a data gate refusing: a prediction (insurance, 240 labelled
claims), a treatment study (marketing, 380 rows) and a forecast (real estate, 9 months). They are validated by both
guards and copied to the frontend, and **no page shows them yet**.

## Stored demo results

    python -m ordi.benchmarks.demo_samples            # all 45 samples and 3 refusals
    node Frontend/lib/ordi-demo/sync-samples.mjs      # then copy them to the frontend

Chronos-2 appears in a forecast only if it is installed; the stored ones were made without it.

## Outcomes

| status | solver_status | outputs |
|---|---|---|
| `succeeded` | `optimal`, `time_limit_feasible`, `feasible_time_limit`, `selected_by_backtest`, `baseline_without_backtest`, `sampled`, `feasible_search_budget`, `validated_on_time_split`, `estimated_and_checked`, `descriptive_only` | outputs that passed the capability's checker |
| `infeasible` | `infeasible` | the conflicting rules, `minimal` true or false; allocate adds relaxations and **no plan**; schedule schedule and route add a plan labelled PARTIAL |
| `insufficient_data` | none | nothing; `unknowns` lists what to provide |
| `failed` | `unbounded`, `time_limit_no_solution`, `no_complete_plan_found` | nothing; `unknowns` says why |

A solution the checker rejects fails the job (`SolutionRejected`) with no result and no retry.

**Reproducibility.** Same input and seed give the same result when the solve finishes. A MIP stopped by its time
limit may differ between runs. A schedule uses a deterministic work budget (`time_limit_s`) with a wall-clock cap
of twice that, and says so if the clock ended the search. A route search ends on a count of solutions and failed
moves; if the time limit ends it first, the result says it may not repeat. `predict` uses one thread.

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
| `OMP_NUM_THREADS`, `OPENBLAS_NUM_THREADS`, `MKL_NUM_THREADS`, `NUMEXPR_NUM_THREADS` | | yes | `1` inside each job process |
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

## Known limits

- Industry-pack template defaults are numbers chosen for the synthetic data. A result that uses one says
  "template default" and is graded `limited`.
- Pack-level scenario descriptions (`scenarios`) are not executed; a `simulate` model's own `scenarios` and the
  pack's `stances` are.
- The comparison and the plain summary are stored and validated, but the demo pages do not show them yet.
- Schedules often have several equally good plans, so the sensitivity "plan changed" count of a schedule says little.
- Prediction quality has only been seen on synthetic data with a planted pattern. It says nothing about real data.
- Predictions were not examined for fairness across groups of people.
- A causal label does not show that its assumptions hold. A missing factor or a relationship the models cannot express
  gives a confident wrong answer that passes every refutation.
- A forecast's reported backtest also chose the model, so its error is likely optimistic.
- Only `linprog`, which also uses HiGHS, is the reference for the golden LPs; hand-solved cases cover the rest.
- With ORDI off, `/api/ordi/*` behaves like any address that does not exist: 404, except for the platform-wide
  refusals that apply to every address (403 for an API key or an account in review, 429 over the IP rate limit).
- Account data export does not include OR/DI rows. Deleting the account removes them.
- Nothing purges old jobs or their stored datasets.
- If the database hangs while a result is being saved, the worker's supervision of other jobs waits with it.
