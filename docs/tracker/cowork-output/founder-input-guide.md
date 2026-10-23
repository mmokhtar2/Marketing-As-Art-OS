# Founder input guide (CW02)

Written 11 October 2026 from `docs/tracker/founder-inputs/REQUEST.md` and `REQUEST.sql` (Claude Code PREFLIGHT, 10 October).

These are read-only queries. They return table names, column names, policy text and counts. They change nothing. Total time: about 15 minutes.

## Before you start

1. The files go in this folder inside the Claude Code worktree, because that is where Claude Code reads them (it already holds `REQUEST.md` and `REQUEST.sql`). It is not the `docs\tracker\` folder in the repository root where this guide is saved:
   `C:\Users\Momok\Desktop\marketing-as-art\.claude\worktrees\maa-os-implementation-1c63fe\docs\tracker\founder-inputs\`
2. Open Supabase, project `ftqbsvzwcwnvonyobgmn`, then **SQL Editor**, then **New query**.
3. For every query: paste it, press **Run**, then use **Export > Copy as CSV** (or select the result and copy). Paste into Notepad and save as plain text with the exact file name given. UTF-8, no Word documents.
4. Do not add anything else to the files. No keys, passwords, phone numbers or personal email addresses. None of these queries returns any.

## The six queries

### 1. Which tables have row-level security on

Save as: `T14-rls-tables.txt`. Needed by: T14.

```sql
select c.relname as table_name, c.relrowsecurity as rls_on
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'
order by 1;
```

Expected: one row per table, `true` or `false` in the second column.

### 2. Every existing policy

Save as: `T14-policies.txt`. Needed by: T14.

```sql
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
order by tablename, policyname;
```

Expected: many rows. The `qual` column is long; keep it complete. If the editor truncates long cells, use Export > Download CSV and rename the file.

### 3. Columns of `user_profiles` and `brands`

Save the same result twice: `T18-columns-user_profiles.txt` and `T18-columns-brands.txt`. REQUEST.md allows pasting the whole result into both files; the agent filters. Needed by: T18.

```sql
select table_name, column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name in ('user_profiles', 'brands')
order by table_name, ordinal_position;
```

### 4. Columns of the usage table

Save as: `T17-columns-usage.txt`. Needed by: T17.

Run this first:

```sql
select table_name, column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name in ('usage_logs', 'usage_events')
order by table_name, ordinal_position;
```

If it returns no rows, the table name was guessed wrong. Run this instead and save its result under the same file name:

```sql
select table_name, column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name ilike '%usage%'
order by table_name, ordinal_position;
```

### 5. Columns for T24 and T25

Nothing to run today. When the T24 or T25 session names a table, it will ask for query 3 with that table name. Save as `T24-columns-<table>.txt` or `T25-columns-<table>.txt`.

### 6. Daily KPI snapshots per account

Save as: `T31-snapshot-count.txt`. Needed by: T31 (it needs 30 or more days for at least one real account).

```sql
select account_id, count(*) as snapshot_days,
       min(snapshot_date) as earliest, max(snapshot_date) as latest
from daily_kpi_snapshots
group by account_id
order by snapshot_days desc;
```

If Supabase answers `relation "daily_kpi_snapshots" does not exist`, run this and save its result under the same file name:

```sql
select table_name
from information_schema.tables
where table_schema = 'public' and table_name ilike '%snapshot%';
```

Note: `account_id` in the result is an internal identifier, not an email address. If a column in your real table holds emails, remove that column before saving.

## Files that are not queries

Create these only when you have decided. One line each.

| File | Write | Unblocks |
|---|---|---|
| `T29-choice.txt` | `a` or `b`. Brief: `cowork-output/decision-briefs/T29-search.md` | T29 |
| `T34-saml-plan.txt` | `yes`, `no` or `unknown`. Brief: `cowork-output/decision-briefs/T34-saml-plan.md` | T34 |
| `T32-approval.txt` | `APPROVED` or the changes wanted, after `docs/team-access.md` exists | T33 |
| `T19-approvals.txt` | Approve or reject per delete candidate, and history rewrite yes or no, after `docs/proof/T19-delete-candidates.md` exists | T19 follow-up |
| `T11-ci-run.txt` | Link to the green CI run or its last lines. Only if Claude Code says it cannot read CI | T11 |

## Checklist

- [ ] `T14-rls-tables.txt`
- [ ] `T14-policies.txt`
- [ ] `T18-columns-user_profiles.txt`
- [ ] `T18-columns-brands.txt`
- [ ] `T17-columns-usage.txt`
- [ ] `T31-snapshot-count.txt`
- [ ] No file contains a key, token, password, phone number or personal email

## Three more read-only checks worth running in the same sitting

These come from the proof files, not from REQUEST.md. They close open rows in `not-verified-register.xlsx`. Nothing needs saving; note the answer in the tracker.

```sql
-- T03: accounts currently held (should be only accounts you mean to hold)
select user_id, account_status, created_at
from public.user_profiles where account_status <> 'active' order by created_at;

-- T38: the column /payments sorts by (expect one row)
select column_name from information_schema.columns
where table_name = 'webhook_events' and column_name = 'created_at';

-- T07: saved automation rules that can never run (expect zero rows)
select trigger_type, count(*) from public.automation_rules
where trigger_type in ('ab_testing','competitor_monitor','sentiment_shield','funnel_healing')
group by 1;
```
