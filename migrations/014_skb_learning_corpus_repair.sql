-- 014_skb_learning_corpus_repair.sql
-- Marketing As Art — 2026-09-20
--
-- WHY
-- ---
-- Migration 007 creates `skb_learning_corpus` — the SKB learning loop's only
-- storage — and then does:
--
--     CREATE POLICY IF NOT EXISTS "skb_learning_owner" ...
--
-- CREATE POLICY IF NOT EXISTS is NOT valid PostgreSQL. It is a syntax error,
-- and the Supabase SQL editor runs a file as one transaction, so the error
-- ROLLS BACK EVERYTHING BEFORE IT — the table, its indexes, and both views.
-- This exact trap has silently aborted three earlier migration files in this
-- project, which is why it is checked here rather than assumed.
--
-- The failure is invisible at runtime. app/skb/learning.py writes the corpus
-- best-effort:
--
--     except Exception as e:
--         logger.warning("[SKB] learning signal not recorded: %s", e)
--
-- That design is correct — recording a training row must never break a user's
-- request — but it means a missing table drops every signal with nothing but a
-- log line. If 007 rolled back, the SKB learning loop has been writing to
-- nothing since the day it shipped: no coverage gaps recorded, no domain
-- candidates, no classification pairs, and no evidence for when SKB_STRICT is
-- safe to enable.
--
-- This migration is idempotent and safe to run whether or not 007 succeeded.
-- If the table already exists with rows, nothing is lost: every statement is
-- IF NOT EXISTS or CREATE OR REPLACE.

CREATE TABLE IF NOT EXISTS public.skb_learning_corpus (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  signal_type           TEXT NOT NULL CHECK (signal_type IN
                          ('coverage_gap','domain_candidate','classification_pair')),
  priority              TEXT NOT NULL CHECK (priority IN ('high','medium','low')),
  correlation_id        TEXT NOT NULL,
  objective             TEXT,
  objective_matched     BOOLEAN NOT NULL DEFAULT FALSE,
  objective_confidence  NUMERIC(4,3) DEFAULT 0,
  kcs                   NUMERIC(5,4),
  route                 TEXT NOT NULL CHECK (route IN
                          ('governed','advisory','ungoverned','ikp')),
  missing_nodes         TEXT[] DEFAULT '{}',
  brief_terms           TEXT[] DEFAULT '{}',
  industry              TEXT DEFAULT '',
  channel               TEXT DEFAULT '',
  -- Null until measured — never seeded with a placeholder score.
  outcome_score         NUMERIC(5,4),
  outcome_recorded_at   TIMESTAMPTZ,
  created_at            TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lc_type_priority ON public.skb_learning_corpus(signal_type, priority);
CREATE INDEX IF NOT EXISTS idx_lc_route        ON public.skb_learning_corpus(route);
CREATE INDEX IF NOT EXISTS idx_lc_objective    ON public.skb_learning_corpus(objective);
CREATE INDEX IF NOT EXISTS idx_lc_terms        ON public.skb_learning_corpus USING GIN(brief_terms);
CREATE INDEX IF NOT EXISTS idx_lc_created      ON public.skb_learning_corpus(created_at DESC);

ALTER TABLE public.skb_learning_corpus ENABLE ROW LEVEL SECURITY;

-- THE ACTUAL FIX: drop then create. This is the valid form.
DROP POLICY IF EXISTS "skb_learning_owner" ON public.skb_learning_corpus;
CREATE POLICY "skb_learning_owner" ON public.skb_learning_corpus
  FOR ALL USING (auth.uid() = user_id);

-- Both views from 007, which were rolled back with the table.
CREATE OR REPLACE VIEW public.skb_governance_coverage AS
SELECT
  date_trunc('day', created_at)                                    AS day,
  objective,
  COUNT(*)                                                         AS total,
  COUNT(*) FILTER (WHERE route = 'governed')                       AS governed,
  COUNT(*) FILTER (WHERE route = 'advisory')                       AS advisory,
  COUNT(*) FILTER (WHERE route = 'ungoverned')                     AS ungoverned,
  COUNT(*) FILTER (WHERE route = 'ikp')                            AS ikp,
  ROUND(100.0 * COUNT(*) FILTER (WHERE route = 'governed')
        / NULLIF(COUNT(*) FILTER (WHERE route IN ('governed','advisory','ikp')), 0), 1)
                                                                   AS in_domain_governed_pct,
  ROUND(AVG(kcs) FILTER (WHERE objective_matched), 4)              AS avg_kcs_in_domain
FROM public.skb_learning_corpus
GROUP BY 1, 2
ORDER BY 1 DESC, 3 DESC;

CREATE OR REPLACE VIEW public.skb_top_coverage_gaps AS
SELECT
  objective,
  node                       AS missing_node,
  COUNT(*)                   AS blocked_requests,
  ROUND(AVG(kcs), 4)         AS avg_kcs_when_blocked,
  MAX(created_at)            AS last_seen
FROM public.skb_learning_corpus, UNNEST(missing_nodes) AS node
WHERE signal_type = 'coverage_gap'
GROUP BY 1, 2
ORDER BY blocked_requests DESC;

-- PostgREST caches the schema; a new table is invisible to the API until told
-- to reload. Skipping this produces PGRST204 on the first insert.
NOTIFY pgrst, 'reload schema';

-- Verification — one statement, because the Supabase SQL editor shows only the
-- LAST result when a file contains several.
--
-- `rows_recorded` answers the real question: if the table existed all along
-- this will be > 0; if it comes back 0, the loop had been writing to nothing
-- and starts recording from now.
SELECT
  (SELECT COUNT(*) FROM information_schema.tables
    WHERE table_schema='public' AND table_name='skb_learning_corpus')        AS table_exists,
  (SELECT COUNT(*) FROM public.skb_learning_corpus)                          AS rows_recorded,
  (SELECT COUNT(*) FROM pg_policies
    WHERE schemaname='public' AND tablename='skb_learning_corpus')           AS policies,
  (SELECT COUNT(*) FROM information_schema.views
    WHERE table_schema='public'
      AND table_name IN ('skb_governance_coverage','skb_top_coverage_gaps')) AS views_present;
