-- 021_brand_ai_context_backfill_backup.sql
--
-- Backup table for the one-time interview -> brands.ai_context backfill
-- (Backend/scripts/backfill_interview_to_ai_context.py, Part D2 remediation).
--
-- WHY: the backfill script merges each brand's `onboarding_answers` into
-- its `brands.ai_context` JSONB blob. Before writing anything, it snapshots
-- the pre-merge `ai_context` here so the merge is reversible — a bad
-- backfill run can be undone by restoring `pre_merge_ai_context` back onto
-- `brands.ai_context` for the affected brand_id, without needing a
-- database-level point-in-time restore.
--
-- Idempotent: safe to run more than once.

CREATE TABLE IF NOT EXISTS public.brand_ai_context_backfill_log (
  id                      UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  brand_id                UUID        NOT NULL REFERENCES public.brands(id) ON DELETE CASCADE,
  user_id                 UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  pre_merge_ai_context    JSONB       NOT NULL,
  post_merge_ai_context   JSONB,
  -- "planned": dry-run, nothing written yet. "applied": the merge was written.
  -- "skipped": ambiguous user->brand mapping or no answers; logged, not guessed.
  status                  TEXT        NOT NULL DEFAULT 'planned'
                                       CHECK (status IN ('planned', 'applied', 'skipped')),
  skip_reason             TEXT,
  run_id                  TEXT        NOT NULL,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.brand_ai_context_backfill_log ENABLE ROW LEVEL SECURITY;

-- Service-role only (this table is written by the backfill script using the
-- service key, never by an end-user request) — no end-user policy is
-- needed; RLS with no permissive policy denies all non-service access.

CREATE INDEX IF NOT EXISTS brand_ai_context_backfill_log_brand_id_idx
  ON public.brand_ai_context_backfill_log (brand_id);
CREATE INDEX IF NOT EXISTS brand_ai_context_backfill_log_run_id_idx
  ON public.brand_ai_context_backfill_log (run_id);
