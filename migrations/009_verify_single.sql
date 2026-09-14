-- ============================================================
-- MAA OS — final alignment check, SINGLE QUERY.
--
-- The Supabase SQL Editor returns only the LAST statement's result when a
-- file contains several, so 008's earlier sections ran and were discarded.
-- This is one UNION ALL query: every check comes back in one result grid.
--
-- Catalog-only. Read-only. Cannot fail on a missing table or column.
-- Every row should read OK.
-- ============================================================
WITH expected_tables(name) AS (
  VALUES ('brands'),('kpi_snapshots'),('competitor_data'),('knowledge_objects'),
         ('decision_rules'),('evidence_network'),('knowledge_gap_tasks'),
         ('skb_reasoning_traces'),('skb_learning_corpus'),('shopline_events'),
         ('google_integrations'),('content_outputs')
),
expected_cols(tbl, col) AS (
  VALUES ('automation_rules','description'),
         ('automation_rules','run_count_today')
)
SELECT * FROM (
  -- 1. tables
  SELECT 1 AS ord, 'TABLE'::text AS check, e.name::text AS item,
         CASE WHEN t.table_name IS NULL THEN '*** MISSING ***' ELSE 'OK' END::text AS status
  FROM expected_tables e
  LEFT JOIN information_schema.tables t
    ON t.table_schema='public' AND t.table_name=e.name

  UNION ALL
  -- 2. automation_rules columns
  SELECT 2, 'COLUMN', (e.tbl||'.'||e.col)::text,
         CASE WHEN c.column_name IS NULL THEN '*** MISSING ***' ELSE 'OK' END
  FROM expected_cols e
  LEFT JOIN information_schema.columns c
    ON c.table_schema='public' AND c.table_name=e.tbl AND c.column_name=e.col

  UNION ALL
  -- 3. unique index google_integrations.brand_id (upsert on_conflict needs it)
  SELECT 3, 'UNIQUE IDX', 'google_integrations.brand_id',
         CASE WHEN count(*)=0 THEN '*** MISSING — upsert will fail ***' ELSE 'OK' END
  FROM pg_indexes
  WHERE schemaname='public' AND tablename='google_integrations'
    AND indexdef ILIKE '%UNIQUE%brand_id%'

  UNION ALL
  -- 4. RLS on the new tables
  SELECT 4, 'RLS', tablename::text,
         CASE WHEN rowsecurity THEN 'OK' ELSE '*** RLS OFF ***' END
  FROM pg_tables
  WHERE schemaname='public'
    AND tablename IN ('kpi_snapshots','competitor_data','google_integrations',
                      'content_outputs','shopline_events','skb_learning_corpus',
                      'knowledge_objects','decision_rules','evidence_network',
                      'knowledge_gap_tasks','skb_reasoning_traces','brands')

  UNION ALL
  -- 5. tenants with no brands row — MUST be OK
  SELECT 5, 'ORPHAN TENANT',
         COALESCE((SELECT count(*)::text FROM public.user_profiles up
                   LEFT JOIN public.brands b ON b.user_id=up.user_id
                   WHERE b.user_id IS NULL), '?') || ' tenant(s) without a brands row',
         CASE WHEN (SELECT count(*) FROM public.user_profiles up
                    LEFT JOIN public.brands b ON b.user_id=up.user_id
                    WHERE b.user_id IS NULL) = 0
              THEN 'OK' ELSE '*** ORPHANED ***' END

  UNION ALL
  -- 6. brands row count
  SELECT 6, 'BRANDS', (SELECT count(*)::text FROM public.brands) || ' row(s)', 'INFO'
) x
ORDER BY ord, status DESC, item;
