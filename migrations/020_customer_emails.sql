-- 020_customer_emails.sql
-- T04: the once-only log for customer emails that can be triggered more than
-- once (trial ending, payment failed, cancellation confirmed).
--
-- Safe to run more than once: every statement is guarded.
-- Creates one new table. Alters no existing table.

begin;

create table if not exists public.customer_emails (
  id          uuid primary key default gen_random_uuid(),
  dedupe_key  text not null unique,   -- e.g. trial_ending:<subscription>:<trial end date>
  kind        text not null,
  user_id     text,
  status      text not null default 'claimed',   -- claimed | sent | failed | not_configured | no_recipient
  error       text,
  created_at  timestamptz not null default now()
);

create index if not exists customer_emails_user_idx
  on public.customer_emails (user_id, created_at desc);

-- Server only: row security on with no policy, so browser roles see nothing.
alter table public.customer_emails enable row level security;

commit;

-- ── check after running (read only) ─────────────────────────────────────────
-- select count(*) from public.customer_emails;
--   expected: 0 the first time
-- select relrowsecurity from pg_class where oid = 'public.customer_emails'::regclass;
--   expected: true
