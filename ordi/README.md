# BIAA OR/DI

Plan: [`docs/ORDI_CLAUDE_CODE_PLAN.md`](../docs/ORDI_CLAUDE_CODE_PLAN.md). Section 12 (safe release) overrides
everything else. **Status: Phase 1, optimization.** `allocate`, `schedule` and `hello`.

> **One step is outstanding.** The web router still accepts only `hello`. Until
> `docs/ordi/enable-phase1-capabilities.patch` is applied, `POST /api/ordi/jobs` answers 422 for `allocate` and
> `schedule`, and one test (`test_the_router_offers_exactly_the_registered_capabilities`) fails on purpose.
> The worker runs both already.

## Pieces

| Where | What |
|---|---|
| `Backend/app/api/ordi.py` | `POST /api/ordi/jobs`, `GET /api/ordi/jobs/{id}`. Admin only. Mounted only when `ORDI_ENABLED=true` |
| `migrations/ordi_001_jobs_results.sql` | `ordi_jobs`, `ordi_results`, row level security, four queue functions |
| `ordi/core` | result contract, data sufficiency, registry, conflict finder, explanation and guard, packs |
| `ordi/capabilities` | `allocate` (Pyomo + HiGHS), `schedule` (OR-Tools CP-SAT), `hello` |
| `ordi/industries` | one YAML pack per industry: five ready, five stubs |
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

## Outcomes

| status | solver_status | outputs |
|---|---|---|
| `succeeded` | `optimal`, `time_limit_feasible`, `feasible_time_limit` | a plan that passed the independent checker |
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
- Pack scenarios are described but not executed.
- Only `linprog`, which also uses HiGHS, is the reference for the golden LPs; hand-solved cases cover the rest.
- With ORDI off, `/api/ordi/*` behaves like any address that does not exist: 404, except for the platform-wide
  refusals that apply to every address (403 for an API key or an account in review, 429 over the IP rate limit).
- Account data export does not include OR/DI rows. Deleting the account removes them.
- Nothing purges old jobs or their stored datasets.
- If the database hangs while a result is being saved, the worker's supervision of other jobs waits with it.
