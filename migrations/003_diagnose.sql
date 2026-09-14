-- ============================================================
-- MAA OS — schema diagnostic. Catalog-only: cannot fail on a
-- missing table or column. Read-only. Run this and send the output.
-- ============================================================

-- A. Every table in public, with its column list.
SELECT c.table_name,
       string_agg(c.column_name || ' ' || c.data_type, ', ' ORDER BY c.ordinal_position) AS columns
FROM information_schema.columns c
WHERE c.table_schema = 'public'
GROUP BY c.table_name
ORDER BY c.table_name;
