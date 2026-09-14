-- ============================================================
-- MAA OS — Supabase migration, REPAIRED 2026-09-14
--
-- WHY THIS FILE EXISTS
-- The previous supabase_migration.sql used `CREATE POLICY IF NOT EXISTS`
-- 16 times. PostgreSQL does not support IF NOT EXISTS on CREATE POLICY —
-- at any version Supabase runs. The statement raises a syntax error, and
-- because the Supabase SQL Editor runs the file as one transaction, the
-- whole script ABORTS at the first policy (line 29 of the old file).
--
-- Consequence: every table declared AFTER user_profiles was never created.
-- That is strategies, content_posts, leads, campaigns, campaign_assets,
-- logs, mission_logs, whatsapp_messages, businesses, subscriptions, deals,
-- automation_rules, landing_pages and kpi_snapshots — which is why
-- /leads, /crm, /automation, /landing-pages, /live-stream, /kpi-matrix,
-- /forecast, /evolution and /what-changed all show nothing.
--
-- Every policy below is now DROP POLICY IF EXISTS + CREATE POLICY, which
-- is valid and idempotent. Safe to run repeatedly.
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
DROP POLICY IF EXISTS "users_own_profile" ON public.user_profiles;
CREATE POLICY "users_own_profile" ON public.user_profiles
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
DROP POLICY IF EXISTS "brand_profiles_owner" ON public.brand_profiles;
CREATE POLICY "brand_profiles_owner" ON public.brand_profiles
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
DROP POLICY IF EXISTS "brand_dna_owner" ON public.brand_dna;
CREATE POLICY "brand_dna_owner" ON public.brand_dna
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
DROP POLICY IF EXISTS "strategies_owner" ON public.strategies;
CREATE POLICY "strategies_owner" ON public.strategies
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
DROP POLICY IF EXISTS "content_posts_owner" ON public.content_posts;
CREATE POLICY "content_posts_owner" ON public.content_posts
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
DROP POLICY IF EXISTS "leads_owner" ON public.leads;
CREATE POLICY "leads_owner" ON public.leads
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
DROP POLICY IF EXISTS "campaigns_owner" ON public.campaigns;
CREATE POLICY "campaigns_owner" ON public.campaigns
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
DROP POLICY IF EXISTS "campaign_assets_owner" ON public.campaign_assets;
CREATE POLICY "campaign_assets_owner" ON public.campaign_assets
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
DROP POLICY IF EXISTS "logs_owner" ON public.logs;
CREATE POLICY "logs_owner" ON public.logs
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
DROP POLICY IF EXISTS "mission_logs_owner" ON public.mission_logs;
CREATE POLICY "mission_logs_owner" ON public.mission_logs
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
DROP POLICY IF EXISTS "whatsapp_messages_owner" ON public.whatsapp_messages;
CREATE POLICY "whatsapp_messages_owner" ON public.whatsapp_messages
  FOR ALL USING (auth.uid() = user_id);

-- ── Enable Realtime on key tables ──────────────────────────
-- REPAIRED 2026-09-14. These were five bare ALTER PUBLICATION statements
-- with a comment admitting "run these individually if the table already has
-- realtime enabled" — i.e. the file knew it broke on re-run. On Supabase,
-- adding a table that is already a publication member raises
--   ERROR: relation "x" is already member of publication "supabase_realtime"
-- which aborts the transaction and takes every statement BELOW it with it:
-- businesses, subscriptions, deals, automation_rules, landing_pages and
-- kpi_snapshots. So a second run of the old file destroyed the tail of the
-- migration even after the policy syntax was fixed.
--
-- Now guarded: skips silently if the publication is absent (non-Supabase) or
-- the table is already a member.
DO $realtime$
DECLARE t TEXT;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    RAISE NOTICE 'supabase_realtime publication not present — skipping realtime setup';
    RETURN;
  END IF;
  FOREACH t IN ARRAY ARRAY['logs','mission_logs','strategies','leads','whatsapp_messages']
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;
END
$realtime$;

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
DROP POLICY IF EXISTS "businesses_owner" ON public.businesses;
CREATE POLICY "businesses_owner" ON public.businesses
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
DROP POLICY IF EXISTS "subscriptions_owner" ON public.subscriptions;
CREATE POLICY "subscriptions_owner" ON public.subscriptions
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
DROP POLICY IF EXISTS "deals_owner" ON public.deals;
CREATE POLICY "deals_owner" ON public.deals
  FOR ALL USING (auth.uid() = user_id);

-- ── automation_rules ───────────────────────────────────────
-- REPAIRED 2026-09-14. In the previous migration this CREATE TABLE was
-- TRUNCATED mid-definition — it ended at "id" with no column list and no
-- closing paren, so the parser ran straight into the next CREATE TABLE and
-- raised "syntax error at or near CREATE". The table therefore never
-- existed, and POST /api/automation/rules silently fell back to the
-- in-memory _automation_rules list (see main.py: "Supabase table may not
-- exist yet — fall back to in-memory"), which is why /automation shows
-- nothing: every rule was lost on the next dyno restart.
--
-- Columns below are taken from the exact dict main.py inserts, not guessed.
CREATE TABLE IF NOT EXISTS public.automation_rules (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id           UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name              TEXT,
  description       TEXT,
  rule_type         TEXT,
  trigger_condition TEXT,
  action_logic      TEXT,
  status            TEXT DEFAULT 'active' CHECK (status IN ('active','paused')),
  run_count_today   INTEGER DEFAULT 0,
  created_at        TIMESTAMPTZ DEFAULT NOW(),
  updated_at        TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS automation_rules_user_idx
  ON public.automation_rules (user_id, created_at DESC);
ALTER TABLE public.automation_rules ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "automation_rules_owner" ON public.automation_rules;
CREATE POLICY "automation_rules_owner" ON public.automation_rules
  FOR ALL USING (auth.uid() = user_id);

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
DROP POLICY IF EXISTS "landing_pages_owner" ON public.landing_pages;
CREATE POLICY "landing_pages_owner" ON public.landing_pages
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
DROP POLICY IF EXISTS "kpi_snapshots_owner" ON public.kpi_snapshots;
CREATE POLICY "kpi_snapshots_owner" ON public.kpi_snapshots
  FOR ALL USING (auth.uid() = user_id);


-- ============================================================
-- brands — OWNERSHIP TABLE  (added 2026-09-14)
--
-- Ownership for every /api/zone/* route and for _verify_brand_owner()
-- resolves against `brands` (id, user_id). That table was never in this
-- migration, and NOTHING in the backend ever inserts a row into it —
-- verified across 95 Python files: 14 reads, 3 updates, 0 inserts.
--
-- So a user could complete Brand DNA, get rows in user_profiles,
-- brand_profiles, brand_dna and onboarding_builds, and still receive
-- 404 "Brand not found" from every Pipeline, CRM and Analytics route.
-- This is the same defect the `businesses` -> `brands` change was meant
-- to fix: the READ moved, the WRITE was never added.
-- ============================================================
CREATE TABLE IF NOT EXISTS public.brands (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name        TEXT,
  ai_context  JSONB DEFAULT '{}',
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  updated_at  TIMESTAMPTZ DEFAULT NOW()
);

-- One brand per user for now. Makes the backfill and the upsert in
-- ensure_brand_row() deterministic instead of racing to create duplicates.
CREATE UNIQUE INDEX IF NOT EXISTS brands_user_id_key ON public.brands (user_id);

ALTER TABLE public.brands ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "brands_owner" ON public.brands;
CREATE POLICY "brands_owner" ON public.brands
  FOR ALL USING (auth.uid() = user_id);

-- BACKFILL: give every existing tenant the brands row they should always
-- have had, named from whatever profile content they already created.
-- ON CONFLICT DO NOTHING keeps this safe to re-run.
INSERT INTO public.brands (user_id, name)
SELECT up.user_id, COALESCE(up.brand_name, 'My brand')
FROM public.user_profiles up
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.brands (user_id, name)
SELECT bp.user_id, COALESCE(bp.brand_name, 'My brand')
FROM public.brand_profiles bp
WHERE bp.user_id IS NOT NULL
ON CONFLICT (user_id) DO NOTHING;


-- ============================================================
-- competitor_data  (added 2026-09-14)
--
-- main.py:3193 already writes every /competitor-radar run here:
--     await db_insert_async("competitor_data", {...})
-- but the table was never in this migration, so the insert has always
-- failed — which is what the UI reports as "RESULTS NOT RETAINED".
-- The audit read that as "the backend discards results"; in fact the
-- backend writes them to a table that does not exist.
--
-- NOTE: creating this table makes the write land, but history is still
-- unreadable until a GET /api/competitor/history endpoint exists —
-- competitor_data currently appears only in the write plus the
-- export/delete lists (main.py:5654, 5770).
-- ============================================================
CREATE TABLE IF NOT EXISTS public.competitor_data (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  brand_name  TEXT,
  analysis    JSONB NOT NULL DEFAULT '{}',
  created_at  TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS competitor_data_user_created_idx
  ON public.competitor_data (user_id, created_at DESC);
ALTER TABLE public.competitor_data ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "competitor_data_owner" ON public.competitor_data;
CREATE POLICY "competitor_data_owner" ON public.competitor_data
  FOR ALL USING (auth.uid() = user_id);
