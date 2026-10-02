-- =============================================================================
-- 017_launch_access_control.sql                                    2026-10-02
--
-- Launch hardening: plans, early access, payment activation, metering, and the
-- tables the new backend services write to.
--
-- SAFE TO RE-RUN. Every statement is idempotent (IF NOT EXISTS / OR REPLACE /
-- guarded DO blocks). It was written WITHOUT sight of the live schema, so it
-- assumes nothing: it creates what is missing and adds only the columns that
-- are absent. It drops no table and deletes no row.
--
-- Runs in one transaction: if any statement fails, nothing is applied. Send the
-- error text back rather than running parts by hand.
--
-- What it changes for users:
--   * plan_tier can no longer be written from the browser (blocker P0-2)
--   * a profile row is created at signup (blocker P0-1)
--   * subscriptions become read-only to their owner
-- =============================================================================
begin;

create extension if not exists pgcrypto;

-- ── 1. user_profiles: columns the access gate and the webhook use ────────────
alter table public.user_profiles add column if not exists email             text;
alter table public.user_profiles add column if not exists created_at        timestamptz default now();
alter table public.user_profiles add column if not exists tier_updated_at   timestamptz;
alter table public.user_profiles add column if not exists access_started_at timestamptz;
alter table public.user_profiles add column if not exists access_expires_at timestamptz;

-- plan_tier CHECK: the shipped constraint allowed only
-- ('free_trial','creator','growth','pro'), so an Enterprise activation failed.
-- The constraint name is not known, so every CHECK that mentions plan_tier is
-- dropped and one known constraint is put back.
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
     where conrelid = 'public.user_profiles'::regclass and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%plan_tier%'
  loop
    execute format('alter table public.user_profiles drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.user_profiles
  add constraint user_profiles_plan_tier_check
  check (plan_tier in ('free_trial','creator','growth','pro','enterprise'));

-- The webhook and the signup trigger both upsert ON CONFLICT (user_id).
do $$
begin
  create unique index if not exists user_profiles_user_id_uidx on public.user_profiles (user_id);
exception when others then
  raise notice 'user_profiles(user_id) could not be made unique (duplicates?): %', sqlerrm;
end $$;

create index if not exists user_profiles_email_idx on public.user_profiles (lower(email));

-- ── 2. plan_tier is server-only ──────────────────────────────────────────────
-- The row policy is `FOR ALL USING (auth.uid() = user_id)`: it restricts WHICH
-- row a user may write, not WHICH COLUMNS. Any signed-in user could PATCH their
-- own row to plan_tier = 'pro' with the public anon key.
--
-- This trigger keeps billing columns unchanged for browser roles. It preserves
-- rather than raises, so an older frontend build that still sends plan_tier in
-- its profile upsert keeps working during rollout — the value is just ignored.
-- SECURITY INVOKER on purpose: current_user must be the calling role.
create or replace function public.guard_profile_billing_columns()
returns trigger language plpgsql as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;                       -- service_role, postgres, dashboard
  end if;
  if tg_op = 'INSERT' then
    -- The address on the verified session, not one the browser supplies.
    new.email             := lower(nullif(auth.jwt() ->> 'email', ''));
    new.plan_tier         := 'free_trial';
    new.tier_updated_at   := null;
    new.access_started_at := now();
    new.access_expires_at := null;
  else
    -- The payment webhook falls back to this column to find a payer, so a
    -- browser must not be able to point it at someone else's address.
    new.email             := old.email;
    new.plan_tier         := old.plan_tier;
    new.tier_updated_at   := old.tier_updated_at;
    new.access_started_at := old.access_started_at;
    new.access_expires_at := old.access_expires_at;
  end if;
  return new;
end $$;

drop trigger if exists guard_profile_billing_columns on public.user_profiles;
create trigger guard_profile_billing_columns
  before insert or update on public.user_profiles
  for each row execute function public.guard_profile_billing_columns();

-- ── 3. profile row at signup ─────────────────────────────────────────────────
-- The payment webhook finds the payer in user_profiles. The row used to be
-- created only by the Brand DNA page, which comes AFTER checkout.
-- The exception handler means a profile problem can never block a signup.
create or replace function public.handle_new_user_profile()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.user_profiles (user_id, email, plan_tier, access_started_at)
  values (new.id, lower(new.email), 'free_trial', now())
  on conflict (user_id) do nothing;
  return new;
exception when others then
  raise warning 'handle_new_user_profile failed for %: %', new.id, sqlerrm;
  return new;
end $$;

drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile
  after insert on auth.users
  for each row execute function public.handle_new_user_profile();

-- Backfill: every existing account gets a profile; missing emails are filled.
-- Existing accounts get access_started_at = their signup time, so the 3-day
-- early-access window is measured from when they actually joined.
do $$
begin
  insert into public.user_profiles (user_id, email, plan_tier, access_started_at)
  select u.id, lower(u.email), 'free_trial', u.created_at
    from auth.users u
   where not exists (select 1 from public.user_profiles p where p.user_id = u.id);
exception when others then
  raise notice 'profile backfill skipped: %', sqlerrm;
end $$;

update public.user_profiles p
   set email = lower(u.email)
  from auth.users u
 where u.id = p.user_id and p.email is distinct from lower(u.email);
-- (every row, not only empty ones: the column was writable from the browser
--  until this migration, so an existing value cannot be assumed genuine)

update public.user_profiles p
   set access_started_at = u.created_at
  from auth.users u
 where u.id = p.user_id and p.access_started_at is null;

-- ── 4. subscriptions: written by the webhook only ────────────────────────────
create table if not exists public.subscriptions (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null,
  plan_tier          text not null default 'free_trial',
  status             text not null default 'active',
  created_at         timestamptz not null default now()
);
alter table public.subscriptions add column if not exists dodo_sub_id        text;
alter table public.subscriptions add column if not exists dodo_product_id    text;
alter table public.subscriptions add column if not exists dodo_customer_id   text;
alter table public.subscriptions add column if not exists last_payment_id    text;
alter table public.subscriptions add column if not exists current_period_end timestamptz;
alter table public.subscriptions add column if not exists cancelled_at       timestamptz;
alter table public.subscriptions add column if not exists updated_at         timestamptz default now();

do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
     where conrelid = 'public.subscriptions'::regclass and contype = 'c'
       and (pg_get_constraintdef(oid) ilike '%plan_tier%' or pg_get_constraintdef(oid) ilike '%status%')
  loop
    execute format('alter table public.subscriptions drop constraint %I', c.conname);
  end loop;
end $$;

do $$
begin
  create unique index if not exists subscriptions_user_id_uidx on public.subscriptions (user_id);
exception when others then
  raise notice 'subscriptions(user_id) could not be made unique: %', sqlerrm;
end $$;

alter table public.subscriptions enable row level security;
drop policy if exists "subscriptions_owner"      on public.subscriptions;
drop policy if exists "subscriptions_owner_read" on public.subscriptions;
create policy "subscriptions_owner_read" on public.subscriptions
  for select using (auth.uid() = user_id);

-- ── 5. usage metering ────────────────────────────────────────────────────────
-- One row per metered model call. The gate reserves a row BEFORE the call and
-- deletes it if the call fails. Service-role writes only.
create table if not exists public.usage_events (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null,
  feature_key text not null,
  units       numeric not null default 1,
  plan        text,
  created_at  timestamptz not null default now()
);
create index if not exists usage_events_user_created_idx
  on public.usage_events (user_id, created_at desc);
create index if not exists usage_events_user_feature_idx
  on public.usage_events (user_id, feature_key, created_at desc);
alter table public.usage_events enable row level security;
drop policy if exists "usage_events_owner_read" on public.usage_events;
create policy "usage_events_owner_read" on public.usage_events
  for select using (auth.uid() = user_id);

-- ── 6. webhook idempotency: reconcile, do not recreate ───────────────────────
-- Known state: the table exists live WITHOUT received_at, so the original
-- migration 004 failed. This only adds what is missing.
create table if not exists public.webhook_events (
  event_id   text not null,
  provider   text not null default 'dodo',
  event_type text,
  payload    jsonb
);
alter table public.webhook_events add column if not exists provider    text not null default 'dodo';
alter table public.webhook_events add column if not exists event_type  text;
alter table public.webhook_events add column if not exists payload     jsonb;
alter table public.webhook_events add column if not exists received_at timestamptz not null default now();
-- Deduplication depends on a uniqueness guarantee; this adds one if no
-- existing key already provides it.
do $$
begin
  create unique index if not exists webhook_events_provider_event_uidx
    on public.webhook_events (provider, event_id);
exception when others then
  raise notice 'webhook_events uniqueness not added (duplicate rows?): %', sqlerrm;
end $$;
create index if not exists webhook_events_received_at_idx on public.webhook_events (received_at desc);
alter table public.webhook_events enable row level security;   -- no policies: service role only

-- ── 7. scheduled plan changes ────────────────────────────────────────────────
create table if not exists public.scheduled_plan_changes (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null,
  from_tier     text,
  to_tier       text not null,
  effective_at  timestamptz not null,
  created_at    timestamptz not null default now()
);
alter table public.scheduled_plan_changes add column if not exists resource_selection jsonb;
alter table public.scheduled_plan_changes add column if not exists applied_at         timestamptz;
create index if not exists scheduled_plan_changes_due_idx
  on public.scheduled_plan_changes (effective_at) where applied_at is null;
alter table public.scheduled_plan_changes enable row level security;
drop policy if exists "scheduled_plan_changes_owner_read" on public.scheduled_plan_changes;
create policy "scheduled_plan_changes_owner_read" on public.scheduled_plan_changes
  for select using (auth.uid() = user_id);

-- ── 8. payments we could not attribute ───────────────────────────────────────
create table if not exists public.payment_orphans (
  event_id       text primary key,
  event_type     text,
  reason         text,
  customer_email text,
  product_id     text,
  payload        jsonb,
  resolved_at    timestamptz,
  created_at     timestamptz not null default now()
);
alter table public.payment_orphans enable row level security;  -- service role only

-- ── 9. application error log ─────────────────────────────────────────────────
create table if not exists public.app_errors (
  id             uuid primary key default gen_random_uuid(),
  correlation_id text,
  kind           text not null,
  severity       text not null default 'error',
  message        text,
  user_id        uuid,
  path           text,
  context        jsonb not null default '{}'::jsonb,
  stack          text,
  environment    text,
  created_at     timestamptz not null default now()
);
create index if not exists app_errors_created_idx on public.app_errors (created_at desc);
create index if not exists app_errors_kind_idx    on public.app_errors (kind, created_at desc);
alter table public.app_errors enable row level security;       -- service role only

-- ── 10. notification preferences (flat booleans, one row per user) ───────────
create table if not exists public.notification_prefs (
  user_id uuid primary key
);
alter table public.notification_prefs add column if not exists hot_lead_alerts  boolean not null default true;
alter table public.notification_prefs add column if not exists campaign_alerts  boolean not null default true;
alter table public.notification_prefs add column if not exists weekly_summary   boolean not null default true;
alter table public.notification_prefs add column if not exists channel_email    boolean not null default true;
alter table public.notification_prefs add column if not exists channel_whatsapp boolean not null default true;
alter table public.notification_prefs add column if not exists updated_at       timestamptz not null default now();
do $$
begin
  create unique index if not exists notification_prefs_user_id_uidx on public.notification_prefs (user_id);
exception when others then
  raise notice 'notification_prefs(user_id) could not be made unique: %', sqlerrm;
end $$;
alter table public.notification_prefs enable row level security;
drop policy if exists "notification_prefs_owner" on public.notification_prefs;
create policy "notification_prefs_owner" on public.notification_prefs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ── 11. scheduler lock (one runner per job, even with several web processes) ─
create table if not exists public.scheduler_locks (
  job_id      text primary key,
  locked_by   text,
  locked_until timestamptz not null default now(),
  last_run_at timestamptz,
  last_status text
);
alter table public.scheduler_locks enable row level security;  -- service role only

-- ── 12. scheduled posts (content calendar) ───────────────────────────────────
-- supabase_scheduled_posts.sql shipped this table with the policy
--   "Service role full access" USING (true) WITH CHECK (true)
-- which has no role restriction: it lets ANY signed-in or anonymous caller read
-- and write every user's scheduled posts. It is replaced with an owner-read
-- policy; all writes go through the backend with the service role.
create table if not exists public.scheduled_posts (
  id           uuid primary key default gen_random_uuid(),
  user_id      text not null,
  platforms    text[] not null default '{}',
  content      text not null,
  scheduled_at timestamptz not null,
  status       text not null default 'pending',
  metadata     jsonb default '{}'::jsonb,
  created_at   timestamptz default now()
);
-- The live table predates this file and has a different shape (one `platform`,
-- `scheduled_for`). `create table if not exists` skips it, so every column the
-- API uses is added here. The old columns are left in place.
alter table public.scheduled_posts add column if not exists platforms    text[] not null default '{}';
alter table public.scheduled_posts add column if not exists scheduled_at timestamptz;
alter table public.scheduled_posts add column if not exists metadata     jsonb default '{}'::jsonb;
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema='public'
              and table_name='scheduled_posts' and column_name='scheduled_for') then
    update public.scheduled_posts set scheduled_at = scheduled_for where scheduled_at is null;
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public'
              and table_name='scheduled_posts' and column_name='platform') then
    alter table public.scheduled_posts alter column platform drop not null;
    update public.scheduled_posts set platforms = array[platform]
     where platforms = '{}' and platform is not null;
  end if;
end $$;
alter table public.scheduled_posts add column if not exists media_url    text;
alter table public.scheduled_posts add column if not exists campaign_id  text;
alter table public.scheduled_posts add column if not exists results      jsonb not null default '{}'::jsonb;
alter table public.scheduled_posts add column if not exists attempts     integer not null default 0;
alter table public.scheduled_posts add column if not exists published_at timestamptz;
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
     where conrelid = 'public.scheduled_posts'::regclass and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table public.scheduled_posts drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.scheduled_posts
  add constraint scheduled_posts_status_check
  check (status in ('pending','publishing','published','partial','failed','cancelled'));
create index if not exists scheduled_posts_due_idx
  on public.scheduled_posts (scheduled_at) where status = 'pending';
create index if not exists scheduled_posts_user_idx
  on public.scheduled_posts (user_id, scheduled_at);
alter table public.scheduled_posts enable row level security;
drop policy if exists "Service role full access"   on public.scheduled_posts;
-- The live owner policy is FOR ALL: a browser could insert or edit posts
-- directly, past the plan limits. Reads only; writes go through the API.
drop policy if exists "scheduled_posts_owner"      on public.scheduled_posts;
drop policy if exists "scheduled_posts_owner_read" on public.scheduled_posts;
create policy "scheduled_posts_owner_read" on public.scheduled_posts
  for select using (auth.uid()::text = user_id::text);

-- ── 13. API keys (Neural OS API) ─────────────────────────────────────────────
-- Only the SHA-256 hash of a key is stored. No browser role may read this table.
create table if not exists public.api_keys (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null,
  name         text not null,
  key_prefix   text not null,
  key_hash     text not null,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at   timestamptz
);
-- The live table has `revoked boolean` instead of `revoked_at`.
alter table public.api_keys add column if not exists revoked_at   timestamptz;
alter table public.api_keys add column if not exists last_used_at timestamptz;
alter table public.api_keys add column if not exists key_prefix   text;
create unique index if not exists api_keys_hash_uidx on public.api_keys (key_hash);
create index if not exists api_keys_user_idx on public.api_keys (user_id) where revoked_at is null;
alter table public.api_keys enable row level security;          -- service role only

-- ── 13b. More than one brand per account ────────────────────────────────────
-- Migration 001 allowed exactly one brand per user. Pro includes five.
alter table public.brands drop constraint if exists unique_user_brand;   -- its live name
alter table public.brands drop constraint if exists brands_user_id_key;
drop index if exists public.brands_user_id_key;
create index if not exists brands_user_id_idx on public.brands (user_id);

-- ── 14. Store credentials (Shopify, WooCommerce) ─────────────────────────────
-- Encrypted by the API before it is written here; the database never holds a
-- usable store key. No browser role may read this table.
create table if not exists public.integration_credentials (
  user_id    uuid not null,
  provider   text not null,
  ciphertext text not null,
  label      text,
  updated_at timestamptz not null default now(),
  primary key (user_id, provider)
);
alter table public.integration_credentials enable row level security;   -- service role only

-- ── 15. CRM sync columns ─────────────────────────────────────────────────────
-- The API writes field_mapping / stage_mapping and upserts on
-- (brand_id, platform); both are made true here if they are not already.
do $$
begin
  if to_regclass('public.crm_integrations') is not null then
    -- The live table stores tokens in separate columns; the API reads and
    -- writes one `oauth_tokens` object, so connecting a CRM always failed.
    alter table public.crm_integrations add column if not exists oauth_tokens  jsonb not null default '{}'::jsonb;
    -- The old per-column token fields are no longer written; they must not
    -- reject a row that leaves them empty.
    declare col text;
    begin
      foreach col in array array['access_token','refresh_token','user_email','token_expires_at'] loop
        if exists (select 1 from information_schema.columns
                    where table_schema='public' and table_name='crm_integrations'
                      and column_name=col and is_nullable='NO') then
          execute format('alter table public.crm_integrations alter column %I drop not null', col);
        end if;
      end loop;
    end;
    alter table public.crm_integrations add column if not exists field_mapping jsonb not null default '{}'::jsonb;
    alter table public.crm_integrations add column if not exists stage_mapping jsonb not null default '{}'::jsonb;
    if not exists (
      select 1 from pg_indexes where schemaname = 'public' and tablename = 'crm_integrations'
         and indexdef ilike '%unique%' and indexdef ilike '%brand_id%' and indexdef ilike '%platform%'
    ) then
      -- Nothing is deleted here. If duplicate rows exist the index is skipped
      -- and reported, so they can be reviewed by hand.
      if exists (select 1 from public.crm_integrations
                  group by brand_id, platform having count(*) > 1) then
        raise notice 'crm_integrations has duplicate (brand_id, platform) rows; unique index NOT created';
      else
        create unique index crm_integrations_brand_platform_uidx
          on public.crm_integrations (brand_id, platform);
      end if;
    end if;
  end if;
end $$;

commit;

-- ── Verify (read-only) ───────────────────────────────────────────────────────
-- REVIEW BEFORE LAUNCH. plan_tier was writable from the browser until this
-- migration, so a paid tier with no provider subscription behind it may have
-- been self-assigned. This lists them; nothing is changed automatically.
-- select p.user_id, p.email, p.plan_tier
--   from public.user_profiles p
--   left join public.subscriptions s on s.user_id = p.user_id
--  where p.plan_tier not in ('free_trial')
--    and (s.dodo_sub_id is null or s.status not in ('active','trialing'));
-- To reset one:  update public.user_profiles set plan_tier='free_trial' where user_id='<id>';
-- select tgname from pg_trigger where tgrelid = 'public.user_profiles'::regclass and not tgisinternal;
-- select count(*) filter (where p.user_id is null) as users_without_profile
--   from auth.users u left join public.user_profiles p on p.user_id = u.id;
-- select column_name from information_schema.columns
--  where table_schema='public' and table_name='webhook_events' order by ordinal_position;
