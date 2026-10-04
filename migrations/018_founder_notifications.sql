-- 018_founder_notifications.sql
-- Account status for review-mode onboarding, and the founder notification log.
--
-- Safe to run more than once: every statement is guarded.
-- Written against the live schema read on 3 October 2026 (user_profiles has
-- user_id, email, plan_tier, created_at, access_started_at, access_expires_at).
-- Nobody is locked out: every account that exists when this runs becomes
-- 'active'. Only accounts created afterwards start at 'onboarding'.

begin;

-- ── 1. user_profiles: status, confirmation time, approval ───────────────────
alter table public.user_profiles add column if not exists account_status      text;
alter table public.user_profiles add column if not exists email_confirmed_at  timestamptz;
alter table public.user_profiles add column if not exists review_requested_at timestamptz;
alter table public.user_profiles add column if not exists approved_at         timestamptz;
alter table public.user_profiles add column if not exists approved_by         text;

-- Existing accounts first, THEN the default, so the default only applies to
-- accounts created after this migration. On a second run no row is null.
update public.user_profiles set account_status = 'active' where account_status is null;
alter table public.user_profiles alter column account_status set default 'onboarding';
alter table public.user_profiles alter column account_status set not null;

do $$
begin
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.user_profiles'::regclass
                    and conname = 'user_profiles_account_status_check') then
    alter table public.user_profiles
      add constraint user_profiles_account_status_check
      check (account_status in ('onboarding', 'pending_review', 'active'));
  end if;
end $$;

create index if not exists user_profiles_account_status_idx
  on public.user_profiles (account_status);

-- Backfill the confirmation time from the auth table.
do $$
begin
  update public.user_profiles p
     set email_confirmed_at = u.email_confirmed_at
    from auth.users u
   where u.id::text = p.user_id::text
     and u.email_confirmed_at is not null
     and p.email_confirmed_at is null;
exception when others then
  raise notice 'email_confirmed_at backfill skipped: %', sqlerrm;
end $$;

-- ── 2. the browser may not change these columns ─────────────────────────────
-- Same guard as migration 017, extended. Without it a signed-in user could set
-- their own account_status to 'active' with the public key and skip review.
create or replace function public.guard_profile_billing_columns()
returns trigger language plpgsql as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;                       -- service_role, postgres, dashboard
  end if;
  if tg_op = 'INSERT' then
    new.email               := lower(nullif(auth.jwt() ->> 'email', ''));
    new.plan_tier           := 'free_trial';
    new.tier_updated_at     := null;
    new.access_started_at   := now();
    new.access_expires_at   := null;
    new.account_status      := 'onboarding';
    new.email_confirmed_at  := null;
    new.review_requested_at := null;
    new.approved_at         := null;
    new.approved_by         := null;
  else
    new.email               := old.email;
    new.plan_tier           := old.plan_tier;
    new.tier_updated_at     := old.tier_updated_at;
    new.access_started_at   := old.access_started_at;
    new.access_expires_at   := old.access_expires_at;
    new.account_status      := old.account_status;
    new.email_confirmed_at  := old.email_confirmed_at;
    new.review_requested_at := old.review_requested_at;
    new.approved_at         := old.approved_at;
    new.approved_by         := old.approved_by;
  end if;
  return new;
end $$;

-- ── 3. copy the confirmation time onto the profile when it happens ──────────
-- So one webhook on user_profiles sees all three moments. The exception
-- handler means a problem here can never block a sign-in or a confirmation.
create or replace function public.sync_profile_email_confirmed()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.email_confirmed_at is not null
     and new.email_confirmed_at is distinct from old.email_confirmed_at then
    update public.user_profiles
       set email_confirmed_at = new.email_confirmed_at
     where user_id::text = new.id::text
       and email_confirmed_at is distinct from new.email_confirmed_at;
  end if;
  return new;
exception when others then
  raise warning 'sync_profile_email_confirmed failed for %: %', new.id, sqlerrm;
  return new;
end $$;

drop trigger if exists on_auth_user_email_confirmed on auth.users;
create trigger on_auth_user_email_confirmed
  after update of email_confirmed_at on auth.users
  for each row execute function public.sync_profile_email_confirmed();

-- ── 4. notification log and idempotency store ───────────────────────────────
-- dedupe_key is UNIQUE: claiming a delivery is an insert, and the second
-- insert for the same key does nothing. That is what stops a double send.
create table if not exists public.founder_notifications (
  id          uuid primary key default gen_random_uuid(),
  dedupe_key  text not null unique,
  event       text not null,
  user_id     text,
  channel     text not null,
  recipient   text,                 -- masked, never the full address
  status      text not null default 'claimed',
  attempts    integer not null default 1,
  error       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists founder_notifications_user_idx
  on public.founder_notifications (user_id);
create index if not exists founder_notifications_created_idx
  on public.founder_notifications (created_at desc);

-- Server only: row security on with no policy means the browser roles can
-- read and write nothing. The service role bypasses row security.
alter table public.founder_notifications enable row level security;

commit;

-- ── check after running (read only) ─────────────────────────────────────────
-- select account_status, count(*) from public.user_profiles group by 1;
--   expected: every existing account is 'active'
-- select tgname from pg_trigger where tgname = 'on_auth_user_email_confirmed';
--   expected: one row
-- select count(*) from public.founder_notifications;
--   expected: 0
