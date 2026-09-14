-- ============================================================
-- MAA OS — final alignment check. Catalog-only: cannot fail on a
-- missing table or column. Read-only. Every row should say OK.
-- ============================================================

-- 1. The 9 tables that were missing before 005/006
SELECT 'TABLE' AS check, e.name AS item,
       CASE WHEN t.table_name IS NULL THEN '*** STILL MISSING ***' ELSE 'OK' END AS status
FROM (VALUES
  ('kpi_snapshots'),('competitor_data'),('knowledge_objects'),('decision_rules'),
  ('evidence_network'),('knowledge_gap_tasks'),('skb_reasoning_traces'),
  ('skb_learning_corpus'),('shopline_events'),('google_integrations'),
  ('content_outputs'),('brands')
) AS e(name)
LEFT JOIN information_schema.tables t
  ON t.table_schema='public' AND t.table_name=e.name
ORDER BY status DESC, item;

-- 2. automation_rules must now carry both added columns
SELECT 'COLUMN' AS check, e.name AS item,
       CASE WHEN c.column_name IS NULL THEN '*** STILL MISSING ***' ELSE 'OK' END AS status
FROM (VALUES ('description'),('run_count_today')) AS e(name)
LEFT JOIN information_schema.columns c
  ON c.table_schema='public' AND c.table_name='automation_rules' AND c.column_name=e.name
ORDER BY status DESC, item;

-- 3. google_integrations upserts on_conflict="brand_id" — that REQUIRES a
--    unique constraint, or every Google OAuth callback fails.
SELECT 'UNIQUE IDX' AS check, 'google_integrations.brand_id' AS item,
       CASE WHEN count(*)=0 THEN '*** MISSING — upsert will fail ***' ELSE 'OK' END AS status
FROM pg_indexes
WHERE schemaname='public' AND tablename='google_integrations' AND indexdef ILIKE '%UNIQUE%brand_id%';

-- 4. RLS on every newly created table
SELECT 'RLS' AS check, tablename AS item,
       CASE WHEN rowsecurity THEN 'OK' ELSE '*** RLS OFF ***' END AS status
FROM pg_tables
WHERE schemaname='public'
  AND tablename IN ('kpi_snapshots','competitor_data','google_integrations',
                    'content_outputs','shopline_events','skb_learning_corpus')
ORDER BY status DESC, item;

-- 5. Every tenant has a brands row (should return zero rows)
SELECT 'ORPHAN' AS check, up.user_id::text AS item, 'NO BRANDS ROW' AS status
FROM public.user_profiles up
LEFT JOIN public.brands b ON b.user_id = up.user_id
WHERE b.user_id IS NULL;
