-- ============================================================
-- MAA OS — post-migration verification. Read-only, safe to re-run.
-- Run this AFTER 001_repair_policies_and_brands.sql.
-- Every row should say OK. Anything else is the thing to fix next.
-- ============================================================

-- 1. Did every table get created?
SELECT 'TABLES' AS check,
       t.name AS expected,
       CASE WHEN c.table_name IS NULL THEN '*** MISSING ***' ELSE 'OK' END AS status
FROM (VALUES
  ('user_profiles'),('brand_profiles'),('brand_dna'),('strategies'),
  ('content_posts'),('leads'),('campaigns'),('campaign_assets'),('logs'),
  ('mission_logs'),('whatsapp_messages'),('businesses'),('subscriptions'),
  ('deals'),('automation_rules'),('landing_pages'),('kpi_snapshots'),
  ('brands'),('competitor_data'),('onboarding_builds')
) AS t(name)
LEFT JOIN information_schema.tables c
  ON c.table_schema='public' AND c.table_name=t.name
ORDER BY status DESC, expected;

-- 2. THE CRITICAL ONE: does your account now have a brands row?
--    Empty result here means every Pipeline/CRM/Analytics page will still
--    return 404 "Brand not found".
SELECT 'BRANDS ROW' AS check, b.user_id, b.name, b.created_at
FROM public.brands b;

-- 3. Any tenant who completed onboarding but still has no brands row?
--    Should return zero rows.
SELECT 'ORPHANED TENANT' AS check, up.user_id, up.brand_name
FROM public.user_profiles up
LEFT JOIN public.brands b ON b.user_id = up.user_id
WHERE b.user_id IS NULL;

-- 4. Is RLS on everywhere it should be?
SELECT 'RLS' AS check, tablename,
       CASE WHEN rowsecurity THEN 'OK' ELSE '*** RLS OFF ***' END AS status
FROM pg_tables
WHERE schemaname='public'
  AND tablename IN ('brands','competitor_data','automation_rules',
                    'kpi_snapshots','landing_pages','deals','leads')
ORDER BY status DESC, tablename;

-- 5. Policy count per table (each should have at least 1)
SELECT 'POLICIES' AS check, tablename, count(*) AS policies
FROM pg_policies WHERE schemaname='public'
GROUP BY tablename ORDER BY tablename;
