-- ============================================================
-- Focused look at the two tables the ownership fix depends on.
-- Catalog-only. Read-only.
-- ============================================================
SELECT table_name, ordinal_position, column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema='public'
  AND table_name IN ('brands','user_profiles','brand_profiles')
ORDER BY table_name, ordinal_position;
