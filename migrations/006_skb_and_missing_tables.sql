-- ============================================================
-- MAA OS — 006: repair the migrations that have never been runnable
-- 2026-09-14
--
-- 005_skb_v1.sql and 007_skb_learning_corpus.sql both use
-- `CREATE POLICY IF NOT EXISTS`, which is not valid PostgreSQL at any
-- version. Both files abort on their first policy, so NONE of the SKB
-- storage layer has ever existed in this database:
--     knowledge_objects, decision_rules, evidence_network,
--     knowledge_gap_tasks, skb_reasoning_traces, skb_learning_corpus
--
-- app/skb/ is 11 implemented, unit-tested modules reading tables that
-- were never created. Retrieval therefore returns nothing, KCS scores 0,
-- and because SKB_STRICT defaults to OFF the request is tagged rather
-- than blocked — so it fails silently instead of loudly.
--
-- 2026-09-03_shopline.sql is valid but appears never to have been run.
--
-- This file is the corrected union of all three. Idempotent.
-- ============================================================

-- Self-contained: these files use uuid_generate_v4(), so ensure the
-- extension is present rather than assuming it.
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";


-- ════════ from 005_skb_v1.sql (5 policies repaired) ════════
-- ============================================================================
-- MAA-SKB V1.0 — Scientific Knowledge Base schema
--
-- The SKB is the source of marketing intelligence; the LLM only renders an
-- already-validated decision object into prose. These tables hold the
-- knowledge the Phase 1 coverage gate (KCS) scores against.
--
-- Constraints from the architecture that this schema honours:
--   * Postgres/Supabase only, no third-party services.
--   * No runtime vector/semantic retrieval in V1 — pgvector stays dormant.
--     Retrieval is deterministic over these relational tables.
--   * Knowledge is never deleted, only deprecated (traceability is preserved).
--   * SKB content is GLOBAL, not per-tenant: it is validated marketing
--     science, identical for every customer. Only the reasoning TRACE is
--     tenant-scoped. Read policies below reflect that split deliberately.
-- ============================================================================

-- ── Knowledge Objects ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.knowledge_objects (
  knowledge_id          TEXT PRIMARY KEY,
  knowledge_type        TEXT NOT NULL CHECK (knowledge_type IN
                          ('law','framework','brain','rule','assertion','model')),
  canonical_name        TEXT NOT NULL,
  parent_domain         TEXT NOT NULL,
  objective             TEXT NOT NULL,
  scientific_definition TEXT NOT NULL,
  business_definition   TEXT DEFAULT '',
  child_concepts        TEXT[] DEFAULT '{}',
  primary_authority     TEXT DEFAULT '',
  secondary_authority   TEXT DEFAULT '',
  primary_researchers   TEXT[] DEFAULT '{}',
  maturity              TEXT DEFAULT 'experimental',
  evidence_strength     TEXT DEFAULT 'weak',
  consensus             TEXT DEFAULT 'emerging',
  confidence_score      INT  DEFAULT 0 CHECK (confidence_score BETWEEN 0 AND 100),
  industries            TEXT[] DEFAULT '{}',
  channels              TEXT[] DEFAULT '{}',
  version               TEXT DEFAULT '1.0.0',
  validation_state      TEXT DEFAULT 'pending'
                          CHECK (validation_state IN ('pending','approved','rejected','deprecated')),
  governance_tier       TEXT DEFAULT 'tier_1_auto',
  superseded_by         TEXT REFERENCES public.knowledge_objects(knowledge_id),
  created_at            TIMESTAMPTZ DEFAULT NOW(),
  last_updated          TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ko_objective   ON public.knowledge_objects(objective);
CREATE INDEX IF NOT EXISTS idx_ko_type        ON public.knowledge_objects(knowledge_type);
CREATE INDEX IF NOT EXISTS idx_ko_state       ON public.knowledge_objects(validation_state);
CREATE INDEX IF NOT EXISTS idx_ko_industries  ON public.knowledge_objects USING GIN(industries);
CREATE INDEX IF NOT EXISTS idx_ko_channels    ON public.knowledge_objects USING GIN(channels);

-- ── Evidence / citations ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.evidence_network (
  citation_id               TEXT PRIMARY KEY,
  knowledge_id              TEXT REFERENCES public.knowledge_objects(knowledge_id) ON DELETE RESTRICT,
  authors                   TEXT[] NOT NULL,
  year                      INT NOT NULL,
  title                     TEXT NOT NULL,
  institution               TEXT DEFAULT '',
  journal                   TEXT DEFAULT '',
  publisher                 TEXT DEFAULT '',
  doi                       TEXT DEFAULT '',
  doi_absent_justification  TEXT DEFAULT '',
  url                       TEXT DEFAULT '',
  publication_type          TEXT NOT NULL,
  evidence_tier             INT  NOT NULL CHECK (evidence_tier BETWEEN 1 AND 13),
  research_method           TEXT NOT NULL,
  sample_size               INT,
  country                   TEXT DEFAULT '',
  key_findings              TEXT DEFAULT '',
  limitations               TEXT DEFAULT '',
  source_type               TEXT DEFAULT '',
  retracted                 BOOLEAN DEFAULT FALSE,
  created_at                TIMESTAMPTZ DEFAULT NOW(),
  -- No incomplete citations: a missing DOI must carry a justification.
  CONSTRAINT doi_or_justification CHECK (doi <> '' OR doi_absent_justification <> '')
);
CREATE INDEX IF NOT EXISTS idx_ev_knowledge ON public.evidence_network(knowledge_id);
CREATE INDEX IF NOT EXISTS idx_ev_tier      ON public.evidence_network(evidence_tier);

-- ── Decision rules (atomic: one rule = one logical decision) ────────────────
CREATE TABLE IF NOT EXISTS public.decision_rules (
  rule_id             TEXT PRIMARY KEY,
  objective           TEXT NOT NULL,
  rule_category       TEXT CHECK (rule_category IN ('strategic','tactical','analytical','operational')),
  rule_priority       TEXT CHECK (rule_priority IN ('critical','high','medium','low')),
  trigger_condition   TEXT NOT NULL,
  conditions_if       TEXT NOT NULL,
  exceptions          TEXT DEFAULT '',
  actions_then        TEXT NOT NULL,
  expected_outputs    TEXT DEFAULT '',
  failure_conditions  TEXT DEFAULT '',
  confidence          INT CHECK (confidence BETWEEN 0 AND 100),
  scientific_authority TEXT DEFAULT '',
  authority_score     INT CHECK (authority_score BETWEEN 0 AND 100),
  industries          TEXT[] DEFAULT '{}',
  channels            TEXT[] DEFAULT '{}',
  validation_state    TEXT DEFAULT 'pending',
  created_at          TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_dr_objective  ON public.decision_rules(objective);
CREATE INDEX IF NOT EXISTS idx_dr_industries ON public.decision_rules USING GIN(industries);
CREATE INDEX IF NOT EXISTS idx_dr_channels   ON public.decision_rules USING GIN(channels);

-- ── Reasoning traces (tenant-scoped; replayable via SKB snapshot hash) ──────
CREATE TABLE IF NOT EXISTS public.skb_reasoning_traces (
  id                 UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id            UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  correlation_id     TEXT NOT NULL,
  objective          TEXT,
  kcs                NUMERIC(5,4),
  phase1_passed      BOOLEAN,
  phase2_composite   INT,
  phase2_action      TEXT,
  hard_gate_failures TEXT[] DEFAULT '{}',
  llm_invoked        BOOLEAN NOT NULL DEFAULT FALSE,
  break_glass_used   BOOLEAN NOT NULL DEFAULT FALSE,
  skb_snapshot_hash  TEXT,
  brief              JSONB,
  created_at         TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_trace_user ON public.skb_reasoning_traces(user_id);
CREATE INDEX IF NOT EXISTS idx_trace_corr ON public.skb_reasoning_traces(correlation_id);

-- ── Knowledge-gap queue (IKP escalations become SKB expansion tasks) ────────
CREATE TABLE IF NOT EXISTS public.knowledge_gap_tasks (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id        UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  correlation_id TEXT NOT NULL,
  reason         TEXT NOT NULL,
  kcs            NUMERIC(5,4),
  missing_nodes  TEXT[] DEFAULT '{}',
  failed_gates   TEXT[] DEFAULT '{}',
  brief          JSONB,
  status         TEXT DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved','wont_fix')),
  created_at     TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_gap_status ON public.knowledge_gap_tasks(status);

-- ── RLS ─────────────────────────────────────────────────────────────────────
-- SKB content is shared validated science: readable by any authenticated user,
-- writable only by the service role (knowledge engineering). Traces and gap
-- tasks are tenant data and are owner-scoped like every other user table.
ALTER TABLE public.knowledge_objects   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evidence_network    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.decision_rules      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.skb_reasoning_traces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_gap_tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "skb_ko_read" ON public.knowledge_objects;
CREATE POLICY "skb_ko_read" ON public.knowledge_objects
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "skb_ev_read" ON public.evidence_network;
CREATE POLICY "skb_ev_read" ON public.evidence_network
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "skb_dr_read" ON public.decision_rules;
CREATE POLICY "skb_dr_read" ON public.decision_rules
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "skb_trace_owner" ON public.skb_reasoning_traces;
CREATE POLICY "skb_trace_owner" ON public.skb_reasoning_traces
  FOR ALL USING (auth.uid() = user_id);
DROP POLICY IF EXISTS "skb_gap_owner" ON public.knowledge_gap_tasks;
CREATE POLICY "skb_gap_owner" ON public.knowledge_gap_tasks
  FOR ALL USING (auth.uid() = user_id);

-- Deletion of knowledge is prohibited; deprecate instead.
CREATE OR REPLACE FUNCTION public.skb_block_knowledge_delete()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Knowledge objects may not be deleted — set validation_state = ''deprecated'' instead (traceability requirement).';
END; $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_block_ko_delete ON public.knowledge_objects;
CREATE TRIGGER trg_block_ko_delete BEFORE DELETE ON public.knowledge_objects
  FOR EACH ROW EXECUTE FUNCTION public.skb_block_knowledge_delete();


-- ════════ from 007_skb_learning_corpus.sql (1 policies repaired) ════════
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
DROP POLICY IF EXISTS "skb_learning_owner" ON public.skb_learning_corpus;
CREATE POLICY "skb_learning_owner" ON public.skb_learning_corpus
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


-- ════════ from 2026-09-03_shopline.sql (0 policies repaired) ════════
-- SHOPLINE integration, added 2026-09-03.
-- Inbound webhook events. Rows are written only after the X-Shopline-Hmac-Sha256
-- signature has been verified against the app secret, so an unsigned or forged
-- delivery never lands here -- the rejection is logged instead, which is the
-- detection path the 2-business-day breach-reporting SLA (DRA §7.5) relies on.
create table if not exists public.shopline_events (
    id          bigserial primary key,
    topic       text        not null,
    shop_domain text        not null default '',
    payload     jsonb       not null default '{}'::jsonb,
    received_at timestamptz not null default now()
);

create index if not exists shopline_events_shop_received_idx
    on public.shopline_events (shop_domain, received_at desc);

-- Service role only: no merchant-facing client reads this table.
alter table public.shopline_events enable row level security;


-- ════════ tables with NO migration anywhere in the repo ════════
-- Both are read/written by live code paths but were never declared.
-- Columns below are taken from the exact calls, not guessed.

-- google_integrations — app/api/v1/google_apis.py:436 upserts on brand_id.
-- Without this, the Google OAuth callback raises on every connection
-- attempt, and :334 / :362 cannot read tokens back.
CREATE TABLE IF NOT EXISTS public.google_integrations (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id      UUID NOT NULL,
  oauth_tokens  JSONB NOT NULL DEFAULT '{}',
  connected_at  TIMESTAMPTZ DEFAULT NOW(),
  updated_at    TIMESTAMPTZ DEFAULT NOW()
);
-- upsert uses on_conflict="brand_id", which REQUIRES a unique constraint.
CREATE UNIQUE INDEX IF NOT EXISTS google_integrations_brand_id_key
  ON public.google_integrations (brand_id);
ALTER TABLE public.google_integrations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "google_integrations_owner" ON public.google_integrations;
CREATE POLICY "google_integrations_owner" ON public.google_integrations
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.brands b
            WHERE b.id = google_integrations.brand_id AND b.user_id = auth.uid())
  );

-- content_outputs — read by meta_webhooks.py:191 and tiktok_webhooks.py:224
-- to match an inbound platform metric back to the generated post. This is
-- RLHF Loop 3 ("measure reality"). Absent, so every webhook logs
-- "No output found for post_id" and the learning loop never closes.
CREATE TABLE IF NOT EXISTS public.content_outputs (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id       UUID,
  user_id        UUID,
  external_id    TEXT,
  platform       TEXT,
  generated_text TEXT,
  brand_context  JSONB DEFAULT '{}',
  created_at     TIMESTAMPTZ DEFAULT NOW()
);
-- The webhook lookup is .eq("external_id", post_id) — index it.
CREATE INDEX IF NOT EXISTS content_outputs_external_id_idx
  ON public.content_outputs (external_id);
CREATE INDEX IF NOT EXISTS content_outputs_brand_idx
  ON public.content_outputs (brand_id, created_at DESC);
ALTER TABLE public.content_outputs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "content_outputs_owner" ON public.content_outputs;
CREATE POLICY "content_outputs_owner" ON public.content_outputs
  FOR ALL USING (
    user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.brands b
               WHERE b.id = content_outputs.brand_id AND b.user_id = auth.uid())
  );
