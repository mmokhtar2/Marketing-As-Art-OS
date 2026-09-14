-- ============================================================
-- MAA OS — MINIMAL repair, 2026-09-14
--
-- SUPERSEDES 001_repair_policies_and_brands.sql — DO NOT RUN THAT FILE.
-- 001 was built from Backend/supabase_migration.sql, which does NOT
-- describe this database. Production has 70+ tables and a different
-- tenancy model: leads / deals / landing_pages / contacts / activities
-- are keyed on (brand_id, user_email), NOT user_id. 001 would have
-- failed on `auth.uid() = user_id` for those tables (42703) and its
-- CREATE TABLE IF NOT EXISTS statements would have silently skipped the
-- real tables while appearing to succeed.
--
-- This file touches NOTHING that already exists. It only:
--   1. creates the two tables that are genuinely absent
--   2. gives existing tenants their missing `brands` row
-- ============================================================

-- ── 1. kpi_snapshots — GENUINELY MISSING ────────────────────
-- main.py:4309 and :4443 write here; GET /api/changes reads it.
-- Absent, so /what-changed 500s and the UI shows "[object Object]".
-- Columns match exactly what main.py inserts: user_id, metrics, captured_at.
CREATE TABLE IF NOT EXISTS public.kpi_snapshots (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  metrics     JSONB NOT NULL DEFAULT '{}',
  captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at  TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS kpi_snapshots_user_captured_idx
  ON public.kpi_snapshots (user_id, captured_at DESC);
ALTER TABLE public.kpi_snapshots ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "kpi_snapshots_owner" ON public.kpi_snapshots;
CREATE POLICY "kpi_snapshots_owner" ON public.kpi_snapshots
  FOR ALL USING (auth.uid() = user_id);

-- ── 2. competitor_data — GENUINELY MISSING ──────────────────
-- main.py:3193 writes every /competitor-radar run here. Absent, so the
-- write fails and the UI reports "RESULTS NOT RETAINED".
CREATE TABLE IF NOT EXISTS public.competitor_data (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  brand_name  TEXT,
  analysis    JSONB NOT NULL DEFAULT '{}',
  created_at  TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS competitor_data_user_created_idx
  ON public.competitor_data (user_id, created_at DESC);
ALTER TABLE public.competitor_data ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "competitor_data_owner" ON public.competitor_data;
CREATE POLICY "competitor_data_owner" ON public.competitor_data
  FOR ALL USING (auth.uid() = user_id);

-- ── 3. brands backfill ──────────────────────────────────────
-- `brands` already exists with the right shape (id, user_id, name).
-- The defect is that NOTHING ever inserts into it — verified across 95
-- backend files: 14 reads, 3 updates, 0 inserts. A tenant who completed
-- onboarding has rows in user_profiles / brand_profiles / brand_dna /
-- onboarding_builds but no `brands` row, so every ownership check answers
-- 404 "Brand not found".
--
-- brands.name is NOT NULL, so COALESCE guarantees a value.
-- The NOT EXISTS guard makes this safe to re-run.
INSERT INTO public.brands (user_id, name)
SELECT up.user_id, COALESCE(NULLIF(up.brand_name, ''), 'My brand')
FROM public.user_profiles up
WHERE up.user_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.brands b WHERE b.user_id = up.user_id);

INSERT INTO public.brands (user_id, name)
SELECT DISTINCT ON (bp.user_id) bp.user_id, COALESCE(NULLIF(bp.brand_name, ''), 'My brand')
FROM public.brand_profiles bp
WHERE bp.user_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.brands b WHERE b.user_id = bp.user_id);

-- ── 4. Report ───────────────────────────────────────────────
SELECT user_id, name, created_at FROM public.brands ORDER BY created_at;
