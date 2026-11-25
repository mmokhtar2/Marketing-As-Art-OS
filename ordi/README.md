# BIAA OR/DI

Plan: [`docs/ORDI_CLAUDE_CODE_PLAN.md`](../docs/ORDI_CLAUDE_CODE_PLAN.md). Section 12 (safe release) overrides
everything else. **Status: Phase 0.** One capability, `hello`, which runs no model.

## Pieces

| Where | What |
|---|---|
| `Backend/app/api/ordi.py` | `POST /api/ordi/jobs`, `GET /api/ordi/jobs/{id}`. Admin only. Mounted only when `ORDI_ENABLED=true` |
| `migrations/ordi_001_jobs_results.sql` | `ordi_jobs`, `ordi_results`, row level security, four queue functions |
| `ordi/core` | result contract, data sufficiency, capability registry, dataset hash |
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

- With ORDI off, `/api/ordi/*` behaves like any address that does not exist: 404, except for the platform-wide
  refusals that apply to every address (403 for an API key or an account in review, 429 over the IP rate limit).
- Account data export does not include OR/DI rows. Deleting the account removes them.
- Nothing purges old jobs or their stored datasets.
- If the database hangs while a result is being saved, the worker's supervision of other jobs waits with it.
