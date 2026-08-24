-- ============================================================================
-- MAA-SKB V1.2 — the learning corpus.
--
-- This is how the SKB grows from a FIRST REFERENCE into a STRICT BRAIN.
-- Every request records how it was routed and why, so coverage can be measured
-- and expanded from evidence rather than opinion:
--
--   coverage_gap        (high)   objective matched, SKB could not govern it.
--                                Names the exact missing node. Highest-value
--                                signal — shortest path to more governed traffic.
--   domain_candidate    (medium) no objective matched. Clusters here reveal
--                                either missing classifier vocabulary or a
--                                genuinely new objective.
--   classification_pair (low)    every governed classification + outcome; the
--                                training set for replacing the deterministic
--                                keyword classifier later WITHOUT giving up
--                                determinism at inference.
--
-- Learning is offline by design (spec: "runtime remains deterministic;
-- embeddings confined to offline SKE"). Nothing in this table changes a live
-- decision until a human-reviewed knowledge update ships.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.skb_learning_corpus (
  id                    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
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
  -- Outcome feedback, joined back from RLHF Loop 3 once real performance
  -- lands. Null until measured — never seeded with a placeholder score.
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
CREATE POLICY IF NOT EXISTS "skb_learning_owner" ON public.skb_learning_corpus
  FOR ALL USING (auth.uid() = user_id);

-- ── Governance coverage: the metric that decides when strict mode is safe ───
-- Turning SKB_STRICT on while in-domain requests are still routing to
-- 'advisory' converts working generations into refusals. This view makes that
-- call evidence-based.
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

-- ── What to seed next, ranked by how many real requests it would unblock ────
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
