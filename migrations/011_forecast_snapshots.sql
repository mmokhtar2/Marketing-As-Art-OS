-- 011_forecast_snapshots.sql
-- Marketing As Art — 2026-09-16
--
-- WHY
-- ---
-- /api/forecast/accuracy-trend did not exist, and could not simply be written
-- against existing tables, because NOTHING IN THE SYSTEM RETAINED A PAST
-- PREDICTION. Accuracy means "what did we forecast, and what actually
-- happened". With no stored forecast there is no first half of that sentence,
-- so no accuracy figure could be computed for any account.
--
-- This table is that missing half. The flow, mirroring kpi_snapshots (the
-- precedent already in main.py for making history possible):
--
--   1. POST /api/forecast/scenario records what it predicted.
--   2. _cron_score_forecasts (daily, 00:25 UTC) scores snapshots whose
--      horizon has elapsed against the revenue actually recorded since.
--   3. GET /api/forecast/accuracy-trend returns only SCORED rows.
--
-- CONSEQUENCE, STATED RATHER THAN HIDDEN
-- --------------------------------------
-- This table starts empty. The first accuracy point appears
-- FORECAST_HORIZON_DAYS (default 30) after the first scenario run, and not
-- before. Until then the endpoint returns status="insufficient_history" with
-- an empty trend, and the forecast page keeps the strip hidden because it
-- renders only when trend.length > 0.
--
-- That is the correct behaviour. Back-filling this table with plausible
-- accuracy figures would be fabricating a track record the product does not
-- have — the exact failure §9 exists to prevent. Accuracy has to be earned by
-- elapsed time; there is no shortcut that is also honest.
--
-- SAFETY
-- ------
-- New table only. Nothing existing is dropped, renamed or retyped.
-- Re-running this file is harmless.

CREATE TABLE IF NOT EXISTS public.forecast_snapshots (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL,
  predicted_revenue numeric NOT NULL,
  baseline_revenue  numeric,
  horizon_days      integer NOT NULL DEFAULT 30,
  params            jsonb,
  -- Populated by _cron_score_forecasts once the horizon has elapsed.
  -- NULL accuracy is the marker for "not yet scored" and is what the cron
  -- selects on, so these must stay nullable.
  actual_revenue    numeric,
  accuracy          numeric,
  sample_size       integer,
  scored_at         timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now()
);

-- The cron's hot path: unscored rows older than the horizon.
CREATE INDEX IF NOT EXISTS forecast_snapshots_unscored_idx
  ON public.forecast_snapshots (created_at)
  WHERE accuracy IS NULL;

-- The endpoint's hot path: one tenant's scored history, oldest first.
CREATE INDEX IF NOT EXISTS forecast_snapshots_user_created_idx
  ON public.forecast_snapshots (user_id, created_at);

ALTER TABLE public.forecast_snapshots ENABLE ROW LEVEL SECURITY;

-- NOTE: CREATE POLICY IF NOT EXISTS is NOT valid PostgreSQL — it silently
-- broke three earlier migration files in this project. Drop then create.
DROP POLICY IF EXISTS forecast_snapshots_owner ON public.forecast_snapshots;
CREATE POLICY forecast_snapshots_owner ON public.forecast_snapshots
  FOR ALL USING (auth.uid() = user_id);

-- PostgREST caches the schema; a new table is invisible to the API until it
-- is told to reload. Skipping this produces PGRST204 on the first insert.
NOTIFY pgrst, 'reload schema';

-- Verification — one statement, because the Supabase SQL editor shows only
-- the LAST result when a file contains several.
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'forecast_snapshots'
ORDER BY ordinal_position;
