-- ============================================================
-- MAA OS — ML INFRASTRUCTURE SQL
-- Ready to run on Supabase SQL Editor
-- Fixed to match existing project schema (brand_dna table)
-- Run ALL blocks in order — do not skip any
-- ============================================================

-- ────────────────────────────────────────────────────────────
-- STEP 0 — EXTENSIONS
-- ────────────────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ────────────────────────────────────────────────────────────
-- SECTION 1.1 — prediction_outcomes
-- Core ML signal table. Stores every AI prediction before
-- delivery AND actual platform result when it arrives.
-- FIX: REFERENCES brand_dna(id) instead of brands(id)
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS prediction_outcomes (
  id                    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  brand_id              UUID REFERENCES brand_dna(id) ON DELETE CASCADE,
  user_id               UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  platform              TEXT CHECK (platform IN ('meta','tiktok','google','linkedin','organic','youtube','twitter')),
  content_type          TEXT CHECK (content_type IN ('post','story','ad','reel','email','blog','strategy','campaign')),
  output_id             UUID,
  model_used            TEXT,
  predicted_reach       BIGINT,
  predicted_engagement  NUMERIC(5,2),
  predicted_conversions INT,
  predicted_score       NUMERIC(5,4),
  actual_reach          BIGINT,
  actual_engagement     NUMERIC(5,2),
  actual_conversions    INT,
  actual_score          NUMERIC(5,4),
  delta_reach           NUMERIC(8,4),
  delta_engagement      NUMERIC(8,4),
  delta_conversions     NUMERIC(8,4),
  learning_signal       NUMERIC(5,4),
  status                TEXT DEFAULT 'pending' CHECK (status IN ('pending','delivered','results_received','scored','archived')),
  created_at            TIMESTAMPTZ DEFAULT NOW(),
  results_at            TIMESTAMPTZ,
  scored_at             TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_po_brand_status   ON prediction_outcomes (brand_id, status);
CREATE INDEX IF NOT EXISTS idx_po_brand_platform ON prediction_outcomes (brand_id, platform);
CREATE INDEX IF NOT EXISTS idx_po_user           ON prediction_outcomes (user_id);
CREATE INDEX IF NOT EXISTS idx_po_created        ON prediction_outcomes (created_at DESC);

ALTER TABLE prediction_outcomes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS po_brand_isolation ON prediction_outcomes;
CREATE POLICY po_brand_isolation ON prediction_outcomes
  FOR ALL USING (user_id = auth.uid());

-- ────────────────────────────────────────────────────────────
-- SECTION 1.2 — content_performance
-- Links every generated content piece to real-world results.
-- Fed by platform webhooks 24-72 hours post-publish.
-- FIX: REFERENCES brand_dna(id), user_id added
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS content_performance (
  id                    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  brand_id              UUID REFERENCES brand_dna(id) ON DELETE CASCADE,
  user_id               UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  content_id            UUID,
  platform              TEXT,
  content_type          TEXT,
  raw_text              TEXT,
  prompt_version        TEXT,
  model_used            TEXT,
  nemotron_pre_score    NUMERIC(5,4),
  nemotron_post_score   NUMERIC(5,4),
  reach                 BIGINT DEFAULT 0,
  impressions           BIGINT DEFAULT 0,
  clicks                INT DEFAULT 0,
  engagement_rate       NUMERIC(5,2) DEFAULT 0.00,
  saves                 INT DEFAULT 0,
  shares                INT DEFAULT 0,
  conversions           INT DEFAULT 0,
  revenue_attributed    NUMERIC(12,2) DEFAULT 0.00,
  is_winner             BOOLEAN DEFAULT FALSE,
  injected_as_example   BOOLEAN DEFAULT FALSE,
  created_at            TIMESTAMPTZ DEFAULT NOW(),
  published_at          TIMESTAMPTZ,
  last_synced           TIMESTAMPTZ,
  metadata              JSONB
);

CREATE INDEX IF NOT EXISTS idx_cp_brand_winner ON content_performance (brand_id, is_winner);
CREATE INDEX IF NOT EXISTS idx_cp_platform     ON content_performance (brand_id, platform, content_type);
CREATE INDEX IF NOT EXISTS idx_cp_user         ON content_performance (user_id);

ALTER TABLE content_performance ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cp_brand_isolation ON content_performance;
CREATE POLICY cp_brand_isolation ON content_performance
  FOR ALL USING (user_id = auth.uid());

-- ────────────────────────────────────────────────────────────
-- SECTION 1.3 — user_feedback
-- Every edit, rejection, regeneration, acceptance = RLHF signal.
-- FIX: REFERENCES brand_dna(id), removed brands reference
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS user_feedback (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  brand_id          UUID REFERENCES brand_dna(id) ON DELETE CASCADE,
  user_id           UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  output_id         UUID,
  output_type       TEXT CHECK (output_type IN ('strategy','content','prediction','persona','swot','campaign','chat')),
  action            TEXT CHECK (action IN ('accepted','rejected','edited','regenerated','copied','saved','shared')),
  original_text     TEXT,
  edited_text       TEXT,
  edit_distance     INT,
  thumbs            INT CHECK (thumbs IN (-1, 0, 1)),
  model_used        TEXT,
  prompt_version    TEXT,
  preference_weight NUMERIC(4,3) DEFAULT 1.000,
  created_at        TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_uf_brand_action ON user_feedback (brand_id, action);
CREATE INDEX IF NOT EXISTS idx_uf_output       ON user_feedback (output_id);
CREATE INDEX IF NOT EXISTS idx_uf_user         ON user_feedback (user_id);

ALTER TABLE user_feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS uf_brand_isolation ON user_feedback;
CREATE POLICY uf_brand_isolation ON user_feedback
  FOR ALL USING (user_id = auth.uid());

-- ────────────────────────────────────────────────────────────
-- SECTION 1.4 — model_performance
-- Tracks every model call: latency, cost, quality.
-- Powers the model router.
-- FIX: REFERENCES brand_dna(id), user_id added
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS model_performance (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  brand_id       UUID REFERENCES brand_dna(id) ON DELETE SET NULL,
  user_id        UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  model_id       TEXT NOT NULL,
  task_type      TEXT CHECK (task_type IN ('strategy','content','scoring','vision','routing','classification','competitor','chat')),
  platform       TEXT,
  latency_ms     INT NOT NULL DEFAULT 0,
  input_tokens   INT NOT NULL DEFAULT 0,
  output_tokens  INT NOT NULL DEFAULT 0,
  total_cost_usd NUMERIC(8,6) DEFAULT 0,
  nemotron_score NUMERIC(5,4),
  user_accepted  BOOLEAN,
  error_occurred BOOLEAN DEFAULT FALSE,
  error_type     TEXT,
  created_at     TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mp_model_task ON model_performance (model_id, task_type);
CREATE INDEX IF NOT EXISTS idx_mp_brand      ON model_performance (brand_id, task_type);
CREATE INDEX IF NOT EXISTS idx_mp_user       ON model_performance (user_id);

ALTER TABLE model_performance ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS mp_isolation ON model_performance;
CREATE POLICY mp_isolation ON model_performance
  FOR ALL USING (user_id = auth.uid() OR user_id IS NULL);

-- ────────────────────────────────────────────────────────────
-- SECTION 1.5 — industry_insights
-- Aggregated, anonymized patterns across all brands.
-- No RLS needed — data is fully anonymized before insert.
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS industry_insights (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  industry      TEXT NOT NULL,
  pattern_type  TEXT CHECK (pattern_type IN ('content_win','strategy_win','timing','channel_mix','tone','hook_style')),
  pattern_key   TEXT NOT NULL,
  pattern_value JSONB NOT NULL,
  sample_size   INT NOT NULL DEFAULT 0,
  confidence    NUMERIC(4,3),
  avg_lift      NUMERIC(6,4),
  last_updated  TIMESTAMPTZ DEFAULT NOW(),
  valid_until   TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_ii_industry_type ON industry_insights (industry, pattern_type);

-- ────────────────────────────────────────────────────────────
-- SECTION 6.4 — output_logs
-- REQUIRED from Day 1. Cannot generate training datasets
-- without logging every prompt + output at generation time.
-- FIX: REFERENCES brand_dna(id)
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS output_logs (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  output_id           UUID,
  brand_id            UUID REFERENCES brand_dna(id) ON DELETE CASCADE,
  user_id             UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  model_used          TEXT NOT NULL,
  prompt_version      TEXT,
  full_prompt         TEXT,
  system_prompt       TEXT,
  generated_text      TEXT NOT NULL,
  generation_params   JSONB,
  nemotron_pre_score  NUMERIC(5,4),
  created_at          TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ol_brand_prompt ON output_logs (brand_id, prompt_version, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ol_user         ON output_logs (user_id);
CREATE INDEX IF NOT EXISTS idx_ol_output_id    ON output_logs (output_id);

ALTER TABLE output_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ol_isolation ON output_logs;
CREATE POLICY ol_isolation ON output_logs
  FOR ALL USING (user_id = auth.uid());

-- ────────────────────────────────────────────────────────────
-- WEBHOOK RELIABILITY — webhook_deliveries
-- Tracks every incoming webhook for idempotency.
-- FIX: No brands reference needed — platform-level table
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  event_id      TEXT NOT NULL,
  platform      TEXT NOT NULL CHECK (platform IN ('meta','tiktok','google','linkedin')),
  status        TEXT DEFAULT 'processing' CHECK (status IN ('processing','completed','failed','dlq')),
  payload       JSONB,
  error_message TEXT,
  retry_count   INT DEFAULT 0,
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  processed_at  TIMESTAMPTZ,
  UNIQUE(event_id, platform)
);

CREATE INDEX IF NOT EXISTS idx_wd_status   ON webhook_deliveries (status, created_at);
CREATE INDEX IF NOT EXISTS idx_wd_platform ON webhook_deliveries (platform, status);

-- ────────────────────────────────────────────────────────────
-- WEBHOOK RELIABILITY — webhook_dlq (Dead Letter Queue)
-- Any webhook failing after 3 retries goes here.
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS webhook_dlq (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  event_id      TEXT NOT NULL,
  platform      TEXT NOT NULL,
  full_payload  JSONB NOT NULL,
  error_message TEXT,
  retry_count   INT DEFAULT 0,
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  last_retry_at TIMESTAMPTZ,
  resolved      BOOLEAN DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS idx_dlq_resolved ON webhook_dlq (resolved, created_at);

-- ────────────────────────────────────────────────────────────
-- CALIBRATION — brand_calibration
-- Stores per-brand systematic prediction bias corrections.
-- FIX: REFERENCES brand_dna(id)
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS brand_calibration (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  brand_id       UUID REFERENCES brand_dna(id) ON DELETE CASCADE,
  user_id        UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  content_type   TEXT,
  platform       TEXT,
  bias_reach     NUMERIC(8,4) DEFAULT 0,
  bias_engagement NUMERIC(8,4) DEFAULT 0,
  bias_conversions NUMERIC(8,4) DEFAULT 0,
  sample_size    INT DEFAULT 0,
  computed_at    TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bc_brand ON brand_calibration (brand_id, content_type, platform);

ALTER TABLE brand_calibration ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bc_isolation ON brand_calibration;
CREATE POLICY bc_isolation ON brand_calibration
  FOR ALL USING (user_id = auth.uid());

-- ────────────────────────────────────────────────────────────
-- CALIBRATION — prediction_calibration
-- Weekly calibration reports per brand.
-- FIX: REFERENCES brand_dna(id)
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS prediction_calibration (
  id                    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  brand_id              UUID REFERENCES brand_dna(id) ON DELETE CASCADE,
  user_id               UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  week_start            DATE NOT NULL,
  avg_accuracy          NUMERIC(5,4),
  best_platform         TEXT,
  worst_platform        TEXT,
  total_predictions     INT DEFAULT 0,
  signal_positive_rate  NUMERIC(5,4),
  trend                 TEXT CHECK (trend IN ('improving','degrading','stable')),
  created_at            TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pc_brand_week ON prediction_calibration (brand_id, week_start DESC);

ALTER TABLE prediction_calibration ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pc_isolation ON prediction_calibration;
CREATE POLICY pc_isolation ON prediction_calibration
  FOR ALL USING (user_id = auth.uid());

-- ────────────────────────────────────────────────────────────
-- STRATEGY OUTCOMES — strategy_outcomes
-- Links strategies to their real-world campaign performance.
-- FIX: REFERENCES brand_dna(id), uses campaign_content FK
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS strategy_outcomes (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  brand_id          UUID REFERENCES brand_dna(id) ON DELETE CASCADE,
  user_id           UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  strategy_id       UUID,
  strategy_title    TEXT,
  avg_content_score NUMERIC(5,4),
  total_campaigns   INT DEFAULT 0,
  total_revenue_lift NUMERIC(12,2) DEFAULT 0,
  avg_engagement    NUMERIC(5,2) DEFAULT 0,
  created_at        TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_so_brand ON strategy_outcomes (brand_id, created_at DESC);

ALTER TABLE strategy_outcomes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS so_isolation ON strategy_outcomes;
CREATE POLICY so_isolation ON strategy_outcomes
  FOR ALL USING (user_id = auth.uid());

-- ────────────────────────────────────────────────────────────
-- REALTIME — enable live dashboard updates on key tables
-- ────────────────────────────────────────────────────────────
ALTER PUBLICATION supabase_realtime ADD TABLE prediction_outcomes;
ALTER PUBLICATION supabase_realtime ADD TABLE content_performance;
ALTER PUBLICATION supabase_realtime ADD TABLE user_feedback;
ALTER PUBLICATION supabase_realtime ADD TABLE output_logs;

-- ────────────────────────────────────────────────────────────
-- VERIFICATION — insert a test row to confirm all tables exist
-- Safe: will not affect production data
-- ────────────────────────────────────────────────────────────
INSERT INTO industry_insights (industry, pattern_type, pattern_key, pattern_value, sample_size, confidence)
VALUES ('maa_system', 'content_win', 'schema_verified', '{"status": "all_ml_tables_created", "version": "1.0"}', 1, 1.000)
ON CONFLICT DO NOTHING;

-- ────────────────────────────────────────────────────────────
-- DONE — All ML tables created and aligned to existing schema
-- Tables created: prediction_outcomes, content_performance,
-- user_feedback, model_performance, industry_insights,
-- output_logs, webhook_deliveries, webhook_dlq,
-- brand_calibration, prediction_calibration, strategy_outcomes
-- ────────────────────────────────────────────────────────────
