# MAA OS Audit Pipeline — Full Install & Run Guide

Every command below is copy-paste ready. Run them in order the first time.
On subsequent runs (after a coworker fix session), jump straight to Step 5.

---

## Step 0 — Copy pipeline into your repo

```powershell
# In PowerShell, from wherever you extracted the zip:
Copy-Item -Recurse -Force ".\maa-audit\*" "C:\Users\Momok\Desktop\marketing-as-art\"
```

Then **delete the stale top-level duplicates** (they were placeholder copies):
```powershell
Remove-Item "C:\Users\Momok\Desktop\marketing-as-art\run.mjs"        -ErrorAction SilentlyContinue
Remove-Item "C:\Users\Momok\Desktop\marketing-as-art\maa-gates.mjs"   -ErrorAction SilentlyContinue
```

---

## Step 1 — Install Node tools (run once)

```powershell
cd "C:\Users\Momok\Desktop\marketing-as-art"

# Install project deps if not already done
npm install

# Ensure npx can pull audit tools on demand (already included via npx --yes)
node --version   # must be v20+. If not: https://nodejs.org
npm --version
```

---

## Step 2 — Install optional CLI tools (run once, improves coverage)

Install what you can. The pipeline logs `NOT_TESTED` (not PASS) for anything missing.

**Gitleaks — secret scanning (strongly recommended)**
```powershell
winget install gitleaks
# or download from https://github.com/gitleaks/gitleaks/releases and add to PATH
gitleaks version   # verify
```

**Semgrep — SAST (strongly recommended)**
```powershell
pip install semgrep
# or: brew install semgrep  (if using WSL/macOS)
semgrep --version   # verify
```

**psql — live tenant isolation probe (required for Phase 7 live probe)**
```powershell
winget install PostgreSQL.PostgreSQL   # installs psql on PATH
# or download libpq standalone: https://www.postgresql.org/download/windows/
psql --version   # verify
```

**Lighthouse CI — performance & accessibility (Phase 10)**
```powershell
npm install -g @lhci/cli
lhci --version   # verify
```

**VS Code extensions (inline squiggles matching the pipeline)**
```powershell
code --install-extension dbaeumer.vscode-eslint
code --install-extension charliermarsh.ruff
code --install-extension ms-python.mypy-type-checker
code --install-extension semgrep.semgrep
code --install-extension sonarsource.sonarlint-vscode
code --install-extension ryanluker.vscode-coverage-gutters
code --install-extension orta.vscode-jest
```

---

## Step 3 — Configure Phase 7 live tenant isolation probe

**This is the only manual step required before the first run.**
Without it, Phase 7 logs NOT_TESTED for the live probe (static RLS check still runs).

### 3a — Set DATABASE_URL

```powershell
# In your .env.local (never commit this):
# DATABASE_URL=postgresql://postgres:[PASSWORD]@[HOST]:5432/postgres

# For the pipeline to pick it up, set it in the shell before running:
$env:DATABASE_URL = "postgresql://postgres:yourpassword@db.yourproject.supabase.co:5432/postgres"
# Get the connection string from: Supabase Dashboard → Settings → Database → Connection string → URI
```

### 3b — Seed two test workspaces in Supabase (staging only, never prod)

```sql
-- Run this in Supabase SQL editor on your STAGING project
-- Copy the resulting UUIDs into the next step

INSERT INTO workspaces (name) VALUES ('Audit-Workspace-A') RETURNING id;
-- Copy this UUID → WORKSPACE_A_UUID

INSERT INTO workspaces (name) VALUES ('Audit-Workspace-B') RETURNING id;
-- Copy this UUID → WORKSPACE_B_UUID

INSERT INTO auth.users (email, role) VALUES ('probe-a@audit.internal', 'authenticated') RETURNING id;
-- Copy this UUID → USER_A_UUID
```

### 3c — Fill placeholders in the probe file

```powershell
# Open the file and replace the three placeholders:
code "scripts\sql\tenant-isolation-probe.sql"
```

Replace every occurrence of:
- `<USER_A_UUID>` → the UUID from step 3b
- `<WORKSPACE_A_UUID>` → the UUID from step 3b
- `<WORKSPACE_B_UUID>` → the UUID from step 3b

---

## Step 4 — Verify tool setup (dry run, no pipeline)

```powershell
cd "C:\Users\Momok\Desktop\marketing-as-art"
pwsh scripts\maa-audit.ps1 -SetupCheck
```

You'll see `[ok]` or `[missing]` for each tool.
Missing tools produce `NOT_TESTED` findings — fix what you can, then proceed.

---

## Step 5 — Run the full audit (BASELINE — first run)

```powershell
cd "C:\Users\Momok\Desktop\marketing-as-art"

# Standard run (no app server — Phases 1-9, 11 only; Phase 10 NOT_TESTED):
pwsh scripts\maa-audit.ps1 -Full

# With app server (all 11 phases including Lighthouse perf/a11y):
pwsh scripts\maa-audit.ps1 -Full -Serve

# With DATABASE_URL set for live tenant probe:
$env:DATABASE_URL = "postgresql://...your staging url..."
pwsh scripts\maa-audit.ps1 -Full -Serve
```

**Output locations:**
```
audit/
  reports/
    AUDIT_REPORT.md       ← human-readable report with verdict
    DELTA.md              ← diff vs previous run (empty on first run)
    RISK_REGISTER.md      ← P0/P1 table with owner/due/status columns
    findings.json         ← machine-readable, used for DELTA on next run
  architecture/
    ARCHITECTURE_MAP.md   ← full project map built by Phase 1
    route-inventory.json  ← all pages, API routes, fetch targets
  artifacts/              ← raw tool output (evidence for every finding)
  skill/
    maa-defect-remediation/
      SKILL.md            ← hand this to Claude Cowork to fix defects
```

---

## Step 6 — Hand off to Claude Cowork for fixes

1. Open a new Cowork session in Claude.
2. Upload (or paste) `audit/skill/maa-defect-remediation/SKILL.md`
3. Say: *"Fix every P0 finding in the order listed, one commit per finding,
   failing test first. Report which you fixed, which you couldn't, and why."*
4. Let Cowork work through the list.

---

## Step 7 — Re-run after fixes (VERIFICATION run)

```powershell
cd "C:\Users\Momok\Desktop\marketing-as-art"
pwsh scripts\maa-audit.ps1 -Full -Serve
```

Read `audit/reports/DELTA.md`. You want:
- Every P0 ID in the **FIXED** section
- Zero entries in **NEW / REGRESSED**
- Zero entries under **STILL OPEN** (P0/P1)

Repeat Step 6 → Step 7 until the verdict is **GO**.

---

## Quick-reference: useful flags and partial runs

```powershell
# MAA gates only (fastest — 30 seconds):
pwsh scripts\maa-audit.ps1 -Phases 1,11

# Security only:
pwsh scripts\maa-audit.ps1 -Phases 1,5,6

# Data layer only:
pwsh scripts\maa-audit.ps1 -Phases 1,7

# Skip perf phase (no running app needed):
pwsh scripts\maa-audit.ps1 -Phases 1,2,3,4,5,6,7,8,9,11

# Bash (Linux/macOS/WSL):
bash scripts/maa-audit.sh
SERVE=1 bash scripts/maa-audit.sh
PHASES=1,11 bash scripts/maa-audit.sh
```

---

## Waiving a finding (if a P1 is accepted as a known risk)

```json
// Create audit/waivers.json:
{
  "waived": ["MAA-P1-003", "MAA-P1-007"],
  "_notes": {
    "MAA-P1-003": "Accepted risk: no .env.example — docs maintained in Notion. Owner: [name]. Review by: 2026-10-01.",
    "MAA-P1-007": "False positive: threshold in test file, not production path. Owner: [name]."
  }
}
```

A waived finding is excluded from the verdict calculation.
It is still listed in the report so it cannot be silently forgotten.
**Never waive a P0.** A P0 must be fixed or the product must not launch.

---

## What a GO verdict means (and doesn't mean)

**Means:** Zero unresolved P0 findings, all P1s either fixed or waived in writing,
static tool coverage complete, live probe passed (if DATABASE_URL was set).

**Does not mean:** The product is bug-free, business logic is correct,
performance is acceptable to all users, or legal/compliance review is complete.

The audit report is one layer of the launch checklist, not a substitute for
the others. A GO here is a defensible claim to customers and investors —
"bug-free" is never a defensible claim.
