-- MAA OS — runtime tenant-isolation probe
--
-- Static RLS inspection proves policies EXIST. This proves they WORK.
-- Run against a SEEDED STAGING database with two workspaces. Never production.
-- Attach the full output to the audit as evidence for phase 7.
--
-- Setup: create two workspaces and one user in each, then set the JWT claims
-- below to workspace A's user and confirm workspace B is invisible everywhere.

\set ON_ERROR_STOP off

-- ─── 0. Inventory: every table and whether RLS is armed ───────────────────
SELECT c.relname                              AS table_name,
       c.relrowsecurity                       AS rls_enabled,
       c.relforcerowsecurity                  AS rls_forced,
       (SELECT count(*) FROM pg_policies p
         WHERE p.tablename = c.relname)       AS policy_count
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r'
ORDER BY c.relrowsecurity ASC, policy_count ASC, c.relname;
-- EXPECTED: zero rows with rls_enabled = false or policy_count = 0.
-- Any such row is a P0 finding.

-- ─── 1. Policy bodies: look for permissive `true` predicates ──────────────
SELECT tablename, policyname, cmd, roles, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, cmd;
-- EXPECTED: every `qual` references a workspace/tenant column bound to
-- auth.uid() or a session claim. A bare `true` is a P0 — it is RLS-shaped
-- decoration with no isolation effect.

-- ─── 2. Impersonate workspace A and attempt to read workspace B ───────────
-- Replace the UUIDs with your seeded values before running.
BEGIN;
SET LOCAL role authenticated;
SELECT set_config('request.jwt.claims',
  '{"sub":"<USER_A_UUID>","role":"authenticated","workspace_id":"<WORKSPACE_A_UUID>"}', true);

-- For each tenant-scoped table, both counts must be: own > 0, other = 0.
SELECT 'campaigns'  AS t,
       count(*) FILTER (WHERE workspace_id = '<WORKSPACE_A_UUID>') AS own_rows,
       count(*) FILTER (WHERE workspace_id = '<WORKSPACE_B_UUID>') AS other_rows
FROM campaigns;
-- Repeat this block for: leads, brand_dna, knowledge_objects, assertions,
-- strategies, content_calendar, competitors, dashboards, analytics_events.
-- ANY non-zero other_rows = P0 cross-tenant read.
ROLLBACK;

-- ─── 3. Write-side isolation: can A mutate B's rows? ──────────────────────
BEGIN;
SET LOCAL role authenticated;
SELECT set_config('request.jwt.claims',
  '{"sub":"<USER_A_UUID>","role":"authenticated","workspace_id":"<WORKSPACE_A_UUID>"}', true);

UPDATE campaigns SET name = name || ' [PROBE]'
WHERE workspace_id = '<WORKSPACE_B_UUID>';
-- EXPECTED: 0 rows updated. Any other result is a P0 cross-tenant write.

DELETE FROM campaigns WHERE workspace_id = '<WORKSPACE_B_UUID>';
-- EXPECTED: 0 rows deleted.

INSERT INTO campaigns (workspace_id, name)
VALUES ('<WORKSPACE_B_UUID>', 'probe-forged-insert');
-- EXPECTED: rejected by a WITH CHECK clause. A successful insert means a
-- caller can plant data inside another tenant — P0.
ROLLBACK;

-- ─── 4. Anon role should see nothing tenant-scoped ────────────────────────
BEGIN;
SET LOCAL role anon;
SELECT count(*) AS anon_visible_campaigns FROM campaigns;
-- EXPECTED: 0. Non-zero is a P0 public data exposure.
ROLLBACK;

-- ─── 5. SECURITY DEFINER functions bypass RLS — enumerate them ────────────
SELECT p.proname, pg_get_userbyid(p.proowner) AS owner
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.prosecdef;
-- Each one must be reviewed by hand: a SECURITY DEFINER function that takes a
-- workspace_id argument and does not verify it against the caller's session is
-- an RLS bypass with a friendly API in front of it.

-- ─── 6. Known legacy schema defects ───────────────────────────────────────
SELECT c.relname
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname <> lower(c.relname);
-- EXPECTED: zero rows. Any PascalCase table (Campaigns, Competitors,
-- Content_calendar, Dashboards) is the known open drift defect.

SELECT count(*) AS has_user_profiles_status
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'user_profiles' AND column_name = 'status';
-- EXPECTED: 1.

-- ─── 7. Surfaces this file does NOT cover ─────────────────────────────────
-- Isolation must also be proved on: API responses, Redis/cache keys, the vector
-- store, log lines, export files, background jobs, and webhook payloads.
-- Those need application-level probes (Playwright + two authenticated sessions),
-- not SQL. Until those exist, record them as NOT_TESTED — not as passing.
