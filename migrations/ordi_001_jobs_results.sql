-- ordi_001_jobs_results.sql
-- BIAA OR/DI Phase 0 (docs/ORDI_CLAUDE_CODE_PLAN.md).
--
-- Run on the PREVIEW database first. Do not run on production until the founder approves the merge.
--
-- SAFETY
--   New objects only, all named ordi_*. Nothing existing is altered, dropped or renamed. Re-runnable.
--   The foreign key to auth.users removes a person's OR/DI rows when their account is deleted.
--
-- ACCESS
--   Signed-in users may READ their own rows (row level security). Nobody but the service role may write, or call
--   the queue functions: the web service and the worker are the only writers.

CREATE TABLE IF NOT EXISTS public.ordi_jobs (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  capability       text NOT NULL CHECK (capability <> ''),
  industry         text NOT NULL CHECK (industry <> ''),
  status           text NOT NULL DEFAULT 'queued'
                   CHECK (status IN ('queued', 'running', 'succeeded', 'failed',
                                     'infeasible', 'insufficient_data', 'cancelled')),
  params           jsonb NOT NULL DEFAULT '{}'::jsonb,
  dataset          jsonb NOT NULL DEFAULT '[]'::jsonb,
  attempts         int  NOT NULL DEFAULT 0,
  max_attempts     int  NOT NULL DEFAULT 2,          -- one retry, for infrastructure failure only
  claimed_by       text,
  lease_expires_at timestamptz,
  error            text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  started_at       timestamptz,
  finished_at      timestamptz
);

CREATE TABLE IF NOT EXISTS public.ordi_results (
  job_id     uuid PRIMARY KEY REFERENCES public.ordi_jobs(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  result     jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ordi_jobs_queue_idx   ON public.ordi_jobs (created_at, id) WHERE status = 'queued';
CREATE INDEX IF NOT EXISTS ordi_jobs_lease_idx   ON public.ordi_jobs (lease_expires_at) WHERE status = 'running';
CREATE INDEX IF NOT EXISTS ordi_jobs_user_idx    ON public.ordi_jobs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ordi_results_user_idx ON public.ordi_results (user_id);

ALTER TABLE public.ordi_jobs    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ordi_results ENABLE ROW LEVEL SECURITY;

-- CREATE POLICY IF NOT EXISTS is not valid PostgreSQL: drop then create.
DROP POLICY IF EXISTS ordi_jobs_owner_read ON public.ordi_jobs;
CREATE POLICY ordi_jobs_owner_read ON public.ordi_jobs
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS ordi_results_owner_read ON public.ordi_results;
CREATE POLICY ordi_results_owner_read ON public.ordi_results
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- Supabase grants everything on new public tables to the API roles. Take it back.
REVOKE ALL ON public.ordi_jobs, public.ordi_results FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ordi_jobs, public.ordi_results TO authenticated;
GRANT ALL ON public.ordi_jobs, public.ordi_results TO service_role;

-- Queue a job unless the user already has p_max_queued waiting. No row returned = the queue is full.
CREATE OR REPLACE FUNCTION public.ordi_enqueue_job(
  p_user_id uuid, p_capability text, p_industry text, p_params jsonb, p_dataset jsonb, p_max_queued int)
RETURNS SETOF public.ordi_jobs
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  -- One request at a time per user, so two cannot both see the last free place.
  PERFORM pg_advisory_xact_lock(hashtext('ordi_enqueue:' || p_user_id::text));
  IF (SELECT count(*) FROM public.ordi_jobs WHERE user_id = p_user_id AND status = 'queued') >= p_max_queued THEN
    RETURN;
  END IF;
  RETURN QUERY
    INSERT INTO public.ordi_jobs (user_id, capability, industry, params, dataset)
    VALUES (p_user_id, p_capability, p_industry,
            coalesce(p_params, '{}'::jsonb), coalesce(p_dataset, '[]'::jsonb))
    RETURNING *;
END $$;

-- Hand the oldest waiting job to one worker. Jobs whose worker went silent are recovered first.
CREATE OR REPLACE FUNCTION public.ordi_claim_job(p_worker_id text, p_lease_seconds int)
RETURNS SETOF public.ordi_jobs
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  UPDATE public.ordi_jobs j SET
    status           = CASE WHEN j.attempts < j.max_attempts THEN 'queued' ELSE 'failed' END,
    finished_at      = CASE WHEN j.attempts < j.max_attempts THEN NULL ELSE now() END,
    error            = 'worker_lost',
    claimed_by       = NULL,
    lease_expires_at = NULL,
    updated_at       = now()
  WHERE j.id IN (SELECT id FROM public.ordi_jobs
                 WHERE status = 'running' AND lease_expires_at < now()
                 FOR UPDATE SKIP LOCKED);

  RETURN QUERY
    UPDATE public.ordi_jobs j SET
      status           = 'running',
      claimed_by       = p_worker_id,
      attempts         = j.attempts + 1,
      started_at       = now(),
      lease_expires_at = now() + make_interval(secs => p_lease_seconds),
      error            = NULL,
      updated_at       = now()
    WHERE j.id = (SELECT id FROM public.ordi_jobs
                  WHERE status = 'queued'
                  ORDER BY created_at, id
                  FOR UPDATE SKIP LOCKED
                  LIMIT 1)
    RETURNING j.*;
END $$;

-- Record the outcome and its result in one transaction. Only the worker holding the job may do it.
CREATE OR REPLACE FUNCTION public.ordi_finish_job(
  p_job_id uuid, p_worker_id text, p_status text, p_result jsonb, p_error text)
RETURNS SETOF public.ordi_jobs
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  done public.ordi_jobs;
BEGIN
  IF p_status NOT IN ('succeeded', 'failed', 'infeasible', 'insufficient_data', 'cancelled') THEN
    RAISE EXCEPTION 'ordi_finish_job: % is not a final status', p_status;
  END IF;

  UPDATE public.ordi_jobs SET
    status = p_status, error = p_error, claimed_by = NULL, lease_expires_at = NULL,
    finished_at = now(), updated_at = now()
  WHERE id = p_job_id AND status = 'running' AND claimed_by = p_worker_id
  RETURNING * INTO done;

  IF NOT FOUND THEN
    RETURN;
  END IF;
  IF p_result IS NOT NULL THEN
    INSERT INTO public.ordi_results (job_id, user_id, result) VALUES (done.id, done.user_id, p_result);
  END IF;
  RETURN NEXT done;
END $$;

-- An infrastructure failure: queue the job again if it has an attempt left, otherwise fail it.
CREATE OR REPLACE FUNCTION public.ordi_release_job(p_job_id uuid, p_worker_id text, p_error text)
RETURNS SETOF public.ordi_jobs
LANGUAGE sql SET search_path = public AS $$
  UPDATE public.ordi_jobs j SET
    status           = CASE WHEN j.attempts < j.max_attempts THEN 'queued' ELSE 'failed' END,
    finished_at      = CASE WHEN j.attempts < j.max_attempts THEN NULL ELSE now() END,
    error            = p_error,
    claimed_by       = NULL,
    lease_expires_at = NULL,
    updated_at       = now()
  WHERE j.id = p_job_id AND j.status = 'running' AND j.claimed_by = p_worker_id
  RETURNING j.*;
$$;

-- Supabase publishes every public function over REST. These are for the service role only.
REVOKE ALL ON FUNCTION
  public.ordi_enqueue_job(uuid, text, text, jsonb, jsonb, int),
  public.ordi_claim_job(text, int),
  public.ordi_finish_job(uuid, text, text, jsonb, text),
  public.ordi_release_job(uuid, text, text)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.ordi_enqueue_job(uuid, text, text, jsonb, jsonb, int),
  public.ordi_claim_job(text, int),
  public.ordi_finish_job(uuid, text, text, jsonb, text),
  public.ordi_release_job(uuid, text, text)
TO service_role;

-- PostgREST caches the schema; without this the new tables and functions are invisible to the API.
NOTIFY pgrst, 'reload schema';

-- Verification: the Supabase SQL editor shows only the last result. Expect two rows, both with rls = true.
SELECT relname AS table_name, relrowsecurity AS rls
FROM pg_class
WHERE oid IN ('public.ordi_jobs'::regclass, 'public.ordi_results'::regclass)
ORDER BY relname;
