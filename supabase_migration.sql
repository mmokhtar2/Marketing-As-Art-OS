-- ============================================================
-- MAA OS — Supabase Table Migration
-- Run this in Supabase SQL Editor to create any missing tables.
-- All tables use IF NOT EXISTS — safe to run on existing DBs.
-- ============================================================

-- Enable UUID extension (usually pre-enabled on Supabase)
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ── user_profiles ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email           TEXT,
  brand_name      TEXT,
  industry        TEXT,
  plan_tier       TEXT DEFAULT 'free_trial' CHECK (plan_tier IN ('free_trial','creator','growth','pro')),
  monthly_budget  TEXT,
  target_market   TEXT,
  social_media_links JSONB DEFAULT '{}',
  product_service TEXT,
  tone            TEXT,
  slogan          TEXT,
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id)
);
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY IF NOT EXISTS "users_own_profile" ON public.user_profiles
  FOR ALL USING (auth.uid() = user_id);

-- ── brand_profiles ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.brand_profiles (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  brand_name      TEXT,
  industry        TEXT,
  target_market   TEXT,
  monthly_budget  TEXT,
  social_media_links JSONB DEFAULT '{}',
  product_service TEXT,
  tone            TEXT,
  slogan          TEXT,
  vision          TEXT,
  creator_type    TEXT,
  platform        TEXT,
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.brand_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY IF NOT EXISTS "brand_profiles_owner" ON public.brand_profiles
  FOR ALL USING (auth.uid() = user_id);

-- ── brand_dna ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.brand_dna (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  brand_name      TEXT,
  industry        TEXT,
  tone            TEXT,
  slogan          TEXT,
  dna_data        JSONB DEFAULT '{}',
  created_at      TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.brand_dna ENABLE ROW LEVEL SECURITY;
CREATE POLICY IF NOT EXISTS "brand_dna_owner" ON public.brand_dna
  FOR ALL USING (auth.uid() = user_id);

-- ── strategies ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.strategies (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  brand_id        TEXT,
  strategy_title  TEXT,
  strategy_data   JSONB DEFAULT '{}',
  industry        TEXT,
  target_market   TEXT,
  budget          TEXT,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.strategies ENABLE ROW LEVEL SECURITY;
CREATE POLICY IF NOT EXISTS "strategies_owner" ON public.strategies
  FOR ALL USING (auth.uid() = user_id);

-- ── content_posts ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.content_posts (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  brand_id        TEXT,
  title           TEXT,
  body            TEXT,
  platform        TEXT,
  status          TEXT DEFAULT 'draft',
  image_url       TEXT,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.content_posts ENABLE ROW LEVEL SECURITY;
CREATE POLICY IF NOT EXISTS "content_posts_owner" ON public.content_posts
  FOR ALL USING (auth.uid() = user_id);

-- ── leads ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.leads (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  brand_id        TEXT,
  name_en         TEXT,
  name_ar         TEXT,
  company         TEXT,
  job_title       TEXT,
  email           TEXT,
  whatsapp        TEXT,
  score           INTEGER DEFAULT 0,
  segment         TEXT DEFAULT 'unscored' CHECK (segment IN ('hot','warm','cold','unscored')),
  ai_summary      TEXT,
  ai_first_message TEXT,
  source_platform TEXT,
  nurture_status  TEXT,
  nurture_step    INTEGER DEFAULT 0,
  converted_to_contact BOOLEAN DEFAULT FALSE,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
CREATE POLICY IF NOT EXISTS "leads_owner" ON public.leads
  FOR ALL USING (auth.uid() = user_id);

-- ── campaigns ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.campaigns (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  brand_id        TEXT,
  name            TEXT,
  status          TEXT DEFAULT 'draft',
  platform        TEXT,
  budget          NUMERIC,
  start_date      DATE,
  end_date        DATE,
  campaign_data   JSONB DEFAULT '{}',
  timestamp       TIMESTAMPTZ DEFAULT NOW(),
  created_at      TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;
CREATE POLICY IF NOT EXISTS "campaigns_owner" ON public.campaigns
  FOR ALL USING (auth.uid() = user_id);

-- ── campaign_assets ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.campaign_assets (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  campaign_id     UUID REFERENCES public.campaigns(id) ON DELETE CASCADE,
  user_id         UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  asset_type      TEXT,
  url             TEXT,
  metadata        JSONB DEFAULT '{}',
  created_at      TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.campaign_assets ENABLE ROW LEVEL SECURITY;
CREATE POLICY IF NOT EXISTS "campaign_assets_owner" ON public.campaign_assets
  FOR ALL USING (auth.uid() = user_id);

-- ── logs (general activity / mission logs) ─────────────────
-- NOTE: This table may already exist with columns: event_type, content, status, brand_id, user_id, timestamp
-- We create it if missing, then patch existing tables with any new columns needed.
CREATE TABLE IF NOT EXISTS public.logs (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  event_type      TEXT DEFAULT 'default',
  description     TEXT,
  content         TEXT,
  status          TEXT,
  brand_id        TEXT,
  metadata        JSONB DEFAULT '{}',
  timestamp       TIMESTAMPTZ DEFAULT NOW(),
  created_at      TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY IF NOT EXISTS "logs_owner" ON public.logs
  FOR ALL USING (auth.uid() = user_id OR user_id IS NULL);

-- Patch existing logs table if it was created without some columns
ALTER TABLE public.logs ADD COLUMN IF NOT EXISTS description  TEXT;
ALTER TABLE public.logs ADD COLUMN IF NOT EXISTS metadata     JSONB DEFAULT '{}';
ALTER TABLE public.logs ADD COLUMN IF NOT EXISTS created_at   TIMESTAMPTZ DEFAULT NOW();

-- ── mission_logs (alias / legacy) ──────────────────────────
CREATE TABLE IF NOT EXISTS public.mission_logs (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  event_type      TEXT DEFAULT 'default',
  description     TEXT,
  metadata        JSONB DEFAULT '{}',
  created_at      TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.mission_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY IF NOT EXISTS "mission_logs_owner" ON public.mission_logs
  FOR ALL USING (auth.uid() = user_id OR user_id IS NULL);

-- ── whatsapp_messages ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.whatsapp_messages (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id             UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  conversation_id     TEXT,
  direction           TEXT CHECK (direction IN ('inbound','outbound')),
  body                TEXT,
  phone               TEXT,
  status              TEXT DEFAULT 'sent',
  sent_at             TIMESTAMPTZ DEFAULT NOW(),
  created_at          TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.whatsapp_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY IF NOT EXISTS "whatsapp_messages_owner" ON public.whatsapp_messages
  FOR ALL USING (auth.uid() = user_id);

-- ── Enable Realtime on key tables ──────────────────────────
-- Run these individually if the table already has realtime enabled.
ALTER PUBLICATION supabase_realtime ADD TABLE public.logs;
ALTER PUBLICATION supabase_realtime ADD TABLE public.mission_logs;
ALTER PUBLICATION supabase_realtime ADD TABLE public.strategies;
ALTER PUBLICATION supabase_realtime ADD TABLE public.leads;
ALTER PUBLICATION supabase_realtime ADD TABLE public.whatsapp_messages;

-- ── businesses (used by /api/brand/analyze backend endpoint) ──────────
CREATE TABLE IF NOT EXISTS public.businesses (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  brand_name      TEXT,
  industry        TEXT,
  brand_voice     TEXT,
  target_market   TEXT,
  brand_dna       JSONB DEFAULT '{}',
  updated_at      TIMESTAMPTZ DEFAULT NOW(),
  created_at      TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;
CREATE POLICY IF NOT EXISTS "businesses_owner" ON public.businesses
  FOR ALL USING (auth.uid() = user_id);

-- ── subscriptions (for plan tier management) ───────────────
CREATE TABLE IF NOT EXISTS public.subscriptions (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_tier       TEXT DEFAULT 'free_trial' CHECK (plan_tier IN ('free_trial','creator','growth','pro')),
  status          TEXT DEFAULT 'active',
  dodo_sub_id     TEXT,
  dodo_product_id TEXT,
  trial_ends_at   TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  cancelled_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id)
);
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY IF NOT EXISTS "subscriptions_owner" ON public.subscriptions
  FOR ALL USING (auth.uid() = user_id);


-- ── deals (CRM pipeline) ──────────────────────────────────
CREATE TABLE IF NOT EXISTS public.deals (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  company         TEXT,
  value_aed       NUMERIC DEFAULT 0,
  stage           TEXT DEFAULT 'Prospect' CHECK (stage IN ('Prospect','Qualified','Proposal','Negotiation','Won','Lost')),
  win_probability INTEGER DEFAULT 20,
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.deals ENABLE ROW LEVEL SECURITY;
CREATE POLICY IF NOT EXISTS "deals_owner" ON public.deals
  FOR ALL USING (auth.uid() = user_id);

-- ── automation_rules ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.automation_rules (
  id         
-- ── landing_pages ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.landing_pages (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  brand_id        TEXT,
  brand_name      TEXT,
  campaign_name   TEXT,
  language        TEXT DEFAULT 'en',
  page_type       TEXT DEFAULT 'lead_capture',
  html_content    TEXT,
  status          TEXT DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  whatsapp_number TEXT,
  leads_count     INTEGER DEFAULT 0,
  conversion_rate NUMERIC DEFAULT 0,
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.landing_pages ENABLE ROW LEVEL SECURITY;
CREATE POLICY IF NOT EXISTS "landing_pages_owner" ON public.landing_pages
  FOR ALL USING (auth.uid() = user_id);

-- ── kpi_snapshots ──────────────────────────────────────────────────────────
-- Added 2026-09-06 for /what-changed (change detection).
--
-- This is the system's only source of metric HISTORY. /api/analytics/kpis
-- deliberately returns delta:null and trend:null because a trend is a claim
-- about the past and nothing was retaining the past; `logs` rows carry no
-- metric values. One row per tenant per day is written by the
-- `kpi_snapshot_daily` APScheduler job (00:10 UTC); GET /api/changes diffs the
-- two most recent rows for the caller.
--
-- `metrics` holds ONLY values genuinely derived from that tenant's own rows —
-- a metric the platform does not actually measure is omitted from the object
-- entirely rather than stored as 0 or null, so it can never later be diffed
-- into a change that was never observed.
CREATE TABLE IF NOT EXISTS public.kpi_snapshots (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  metrics     JSONB NOT NULL DEFAULT '{}',
  captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- The read path is always "latest N for one user", so order the index that way.
CREATE INDEX IF NOT EXISTS kpi_snapshots_user_captured_idx
  ON public.kpi_snapshots (user_id, captured_at DESC);

ALTER TABLE public.kpi_snapshots ENABLE ROW LEVEL SECURITY;
CREATE POLICY IF NOT EXISTS "kpi_snapshots_owner" ON public.kpi_snapshots
  FOR ALL USING (auth.uid() = user_id);
