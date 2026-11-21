-- 021_telegram_channel.sql
-- T38: Telegram as a two-way channel between the founder and the platform.
--
-- Safe to run more than once: every statement is guarded.
-- Creates four new tables. Alters no existing table.

begin;

-- Each processed Telegram update, so a redelivered update does nothing.
create table if not exists public.telegram_updates (
  update_id   bigint primary key,
  received_at timestamptz not null default now()
);

-- Actions waiting for the founder's Confirm / Cancel. Each runs at most once:
-- confirming is a compare-and-set from 'pending', and only before expires_at.
create table if not exists public.telegram_actions (
  id           uuid primary key default gen_random_uuid(),
  chat_id      text not null,
  action       text not null,          -- approve | ask | mute | unmute | digest
  target       text,                   -- user id for approve / ask
  target_label text,                   -- what the founder typed (an email), for the reply
  args         jsonb not null default '{}'::jsonb,
  status       text not null default 'pending',   -- pending | running | done | failed | cancelled
  result       text,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null,
  done_at      timestamptz
);

-- Who did what, to whom, when.
create table if not exists public.telegram_audit (
  id          uuid primary key default gen_random_uuid(),
  chat_id     text not null,
  action      text not null,
  target      text,
  result      text,
  created_at  timestamptz not null default now()
);

-- Bot settings the founder changes from Telegram (mute, daily digest).
create table if not exists public.telegram_settings (
  key         text primary key,
  value       jsonb,
  updated_at  timestamptz not null default now()
);

-- Server only: row security on with no policy, so browser roles see nothing.
alter table public.telegram_updates  enable row level security;
alter table public.telegram_actions  enable row level security;
alter table public.telegram_audit    enable row level security;
alter table public.telegram_settings enable row level security;

commit;

-- ── check after running (read only) ─────────────────────────────────────────
-- select relname, relrowsecurity from pg_class
--  where relname in ('telegram_updates','telegram_actions','telegram_audit','telegram_settings');
--   expected: four rows, all true
