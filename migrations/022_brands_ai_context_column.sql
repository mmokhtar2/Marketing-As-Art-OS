-- 022_brands_ai_context_column.sql
--
-- WHY: the production `brands` table has no `ai_context` column
-- (PostgREST answers 42703 "column brands.ai_context does not exist").
-- Migration 001 defines it only inside CREATE TABLE IF NOT EXISTS, which does
-- nothing when the table already existed. Every engine reads and writes the
-- shared Brand Profile in this column, so without it each brand loads as an
-- empty profile: no name, slogan, colours, markets or competitors.
--
-- Additive only. No existing column or row is changed. Idempotent.
--
-- BEFORE RUNNING (production): take a backup of public.brands, e.g.
--   CREATE TABLE public.brands_backup_20261113 AS TABLE public.brands;
--
-- ROLLBACK:
--   ALTER TABLE public.brands DROP COLUMN IF EXISTS ai_context;
--   (and DROP TABLE public.brands_backup_20261113 once no longer needed)

ALTER TABLE public.brands
  ADD COLUMN IF NOT EXISTS ai_context JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Ask PostgREST to pick up the new column straight away.
NOTIFY pgrst, 'reload schema';
