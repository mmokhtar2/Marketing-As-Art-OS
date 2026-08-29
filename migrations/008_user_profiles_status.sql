-- 008_user_profiles_status.sql
--
-- Adds the `status` column to `user_profiles`.
--
-- Code paths read user_profiles.status, but no migration in this repository
-- creates it, so the column's existence depends on whatever was applied by hand
-- to the live database. A read against a missing column fails at runtime with
-- Postgres error 42703, not at build time — which is how five schema defects
-- reached production in the last cycle.
--
-- Written to be safe to run against a database where the column already exists.

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';

-- Constrain to the states the application actually branches on. Added
-- separately and guarded so re-running the migration is a no-op.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'user_profiles_status_check'
  ) THEN
    ALTER TABLE public.user_profiles
      ADD CONSTRAINT user_profiles_status_check
      CHECK (status IN ('active', 'suspended', 'pending', 'cancelled'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_user_profiles_status ON public.user_profiles (status);

COMMENT ON COLUMN public.user_profiles.status IS
  'Account lifecycle state. active | suspended | pending | cancelled.';
