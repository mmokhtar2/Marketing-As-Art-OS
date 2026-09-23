-- 013_background_jobs.sql
-- Marketing As Art — 2026-09-16
--
-- WHY
-- ---
-- Every long-running analysis in this product (competitor/SWOT, the onboarding
-- brand-brain build) runs as a FastAPI BackgroundTask that writes progress into
-- a plain Python dict, `_jobs`, and the client polls for it. That dict lives in
-- process memory and nowhere else, so:
--
--   * a Render restart or deploy loses every job in flight, and
--   * on the free tier the instance also spins down when idle.
--
-- The client then polls a job id that no longer exists and receives
-- "Job <id> not found" — observed in production on 2026-09-16, mid-test. The
-- analysis may even have SUCCEEDED; the result simply died with the process.
-- What the user sees is a feature that silently never finishes, which is the
-- hardest class of bug to report and the easiest to blame on the model.
--
-- main.py's _JobStore/_Job now mirror every write here and read back on a miss,
-- keeping the same dict interface the existing call sites use.
--
-- SAFETY
-- ------
-- New table only. Nothing existing is dropped, renamed or retyped. Every write
-- from the application is guarded, so if this table is missing the jobs still
-- run — they simply stay as fragile as they were before. Re-runnable.

CREATE TABLE IF NOT EXISTS public.background_jobs (
  -- The job id the API already generates (uuid4) and hands to the client.
  id         uuid PRIMARY KEY,
  owner_id   uuid,
  status     text,
  stage      text,
  result     jsonb,
  error      text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- The status endpoint's lookup is by primary key, so no extra index is needed
-- for it. This one serves cleanup and any "my recent jobs" view.
CREATE INDEX IF NOT EXISTS background_jobs_owner_updated_idx
  ON public.background_jobs (owner_id, updated_at DESC);

ALTER TABLE public.background_jobs ENABLE ROW LEVEL SECURITY;

-- NOTE: CREATE POLICY IF NOT EXISTS is NOT valid PostgreSQL — it silently
-- broke three earlier migration files in this project. Drop then create.
DROP POLICY IF EXISTS background_jobs_owner ON public.background_jobs;
CREATE POLICY background_jobs_owner ON public.background_jobs
  FOR ALL USING (auth.uid() = owner_id);

-- PostgREST caches the schema; a new table is invisible to the API until it is
-- told to reload. Skipping this produces PGRST204 on the first write.
NOTIFY pgrst, 'reload schema';

-- Verification — one statement, because the Supabase SQL editor shows only the
-- LAST result when a file contains several.
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'background_jobs'
ORDER BY ordinal_position;
