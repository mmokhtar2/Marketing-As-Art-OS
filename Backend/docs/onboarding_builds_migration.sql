-- MAA OS — onboarding_builds
-- Run in Supabase: SQL Editor → paste → Run.
--
-- Stores the output of the brand-brain build that runs when a user finishes
-- onboarding (POST /api/onboarding/build). A new table is used deliberately
-- rather than writing into user_profiles / brand_profiles: Supabase silently
-- DROPS unknown columns on insert, so writing to a table whose schema was not
-- verified would lose the build without any error being raised.

create table if not exists public.onboarding_builds (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null,
  brand_name  text,
  industry    text,
  build       jsonb not null,
  created_at  timestamptz not null default now()
);

create index if not exists onboarding_builds_user_created_idx
  on public.onboarding_builds (user_id, created_at desc);

-- Row level security: a user may only ever see their own build.
alter table public.onboarding_builds enable row level security;

drop policy if exists "own builds readable" on public.onboarding_builds;
create policy "own builds readable"
  on public.onboarding_builds for select
  using (auth.uid() = user_id);

drop policy if exists "own builds insertable" on public.onboarding_builds;
create policy "own builds insertable"
  on public.onboarding_builds for insert
  with check (auth.uid() = user_id);

-- Confirm
select column_name, data_type
from information_schema.columns
where table_name = 'onboarding_builds'
order by ordinal_position;
