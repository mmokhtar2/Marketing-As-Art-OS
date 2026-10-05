-- 019_review_questions.sql
-- Review-mode onboarding (T03): the founder's questions to a waiting customer
-- and the customer's answers.
--
-- Safe to run more than once: every statement is guarded.
-- Creates one new table. Alters no existing table: the account state and the
-- approval columns (account_status, review_requested_at, approved_at,
-- approved_by) were added to user_profiles by migration 018.

begin;

create table if not exists public.review_questions (
  id           uuid primary key default gen_random_uuid(),
  user_id      text not null,          -- same type as founder_notifications.user_id
  question     text not null,
  asked_by     text not null,          -- the admin's email (MAA_ADMIN_EMAILS)
  asked_at     timestamptz not null default now(),
  answer       text,
  answered_at  timestamptz
);

create index if not exists review_questions_user_idx
  on public.review_questions (user_id, asked_at);

-- Server only: row security on with no policy means the browser roles can
-- read and write nothing. The backend reads and writes with the service role,
-- scoped to the signed-in user's id.
alter table public.review_questions enable row level security;

commit;

-- ── check after running (read only) ─────────────────────────────────────────
-- select count(*) from public.review_questions;
--   expected: 0 the first time
-- select relrowsecurity from pg_class where oid = 'public.review_questions'::regclass;
--   expected: true
