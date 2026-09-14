-- ============================================================
-- MAA OS — 007: automation_rules missing columns
-- 2026-09-14
--
-- The live table and main.py disagreed on every column, so every rule
-- insert raised and fell back to an in-memory list that is lost on each
-- Render restart. That is why /automation showed nothing.
--
-- main.py now translates at the DB boundary (_rule_api_to_row /
-- _rule_row_to_api), mapping:
--     rule_type          -> trigger_type
--     trigger_condition  -> trigger_config.condition
--     action_logic       -> action_config  (+ action_type from .fn)
--     status             -> is_active
--
-- Two fields have no column at all. Added here as nullable, which is
-- purely additive and cannot affect existing rows.
-- ============================================================
ALTER TABLE public.automation_rules
  ADD COLUMN IF NOT EXISTS description     TEXT;
ALTER TABLE public.automation_rules
  ADD COLUMN IF NOT EXISTS run_count_today INTEGER DEFAULT 0;
