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

CREATE POLICY IF NOT EXISTS "skb_ko_read"   ON public.knowledge_objects
  FOR SELECT TO authenticated USING (true);
CREATE POLICY IF NOT EXISTS "skb_ev_read"   ON public.evidence_network
  FOR SELECT TO authenticated USING (true);
CREATE POLICY IF NOT EXISTS "skb_dr_read"   ON public.decision_rules
  FOR SELECT TO authenticated USING (true);

CREATE POLICY IF NOT EXISTS "skb_trace_owner" ON public.skb_reasoning_traces
  FOR ALL USING (auth.uid() = user_id);
CREATE POLICY IF NOT EXISTS "skb_gap_owner"   ON public.knowledge_gap_tasks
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
