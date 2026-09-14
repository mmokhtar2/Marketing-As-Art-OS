-- 010_landing_pages_html_columns.sql
-- Marketing As Art — 2026-09-14
--
-- WHY
-- ---
-- /landing-pages has never saved a page. The table holds 0 rows.
--
-- Production `landing_pages` is shaped for app/engines/lead_gen_engine.py:
--   NOT NULL: id, brand_id, user_email, slug, content_ar, content_en, form_fields
--   plus campaign_id, custom_domain, status, visual_url, ab_variants,
--   active_variant, pixel_ids, page_views, leads_count, conversion_rate,
--   nemotron_score, created_at, updated_at
--
-- The builder UI and Backend/main.py's handler assume a different shape: a
-- single self-contained HTML document plus campaign/brand/language metadata.
-- Those columns DO NOT EXIST, so that insert could never have succeeded —
-- it referenced html_content, campaign_name, brand_name, language and
-- page_type, none of which are in the table. (The 42703 that surfaced first
-- was "user_id"; there were five more behind it.)
--
-- The decision taken was to keep the existing builder UI and serve it with
-- the HTML generator. This migration adds the columns that shape needs.
--
-- SAFETY
-- ------
-- Every column is nullable and additive. Nothing is dropped, renamed or
-- retyped, and no existing row is touched, so the lead_gen_engine path keeps
-- working unchanged. Re-running this file is harmless.
--
-- Note for whoever runs this: ADD COLUMN IF NOT EXISTS is valid PostgreSQL
-- (unlike CREATE POLICY IF NOT EXISTS, which is not, and which silently broke
-- three earlier migration files in this project).

ALTER TABLE public.landing_pages
  ADD COLUMN IF NOT EXISTS html_content  text,
  ADD COLUMN IF NOT EXISTS campaign_name text,
  ADD COLUMN IF NOT EXISTS brand_name    text,
  ADD COLUMN IF NOT EXISTS language      text,
  ADD COLUMN IF NOT EXISTS page_type     text,
  ADD COLUMN IF NOT EXISTS whatsapp_number text;

-- Verification — one statement, because the Supabase SQL editor shows only
-- the LAST result when a file contains several.
SELECT
  c.column_name,
  c.data_type,
  c.is_nullable
FROM information_schema.columns c
WHERE c.table_schema = 'public'
  AND c.table_name   = 'landing_pages'
  AND c.column_name IN (
    'html_content','campaign_name','brand_name','language','page_type','whatsapp_number'
  )
ORDER BY c.column_name;
