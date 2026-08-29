# MAA OS — Automated Verification & Audit Pipeline

**Purpose:** one command that reads the whole repo, understands the architecture, runs every
check in dependency order, and emits (a) a human-readable audit report and (b) a
machine-executable **remediation skill** that Claude Cowork consumes to fix everything.
Re-running the same command after remediation produces the GO / NO-GO call.

Target repo: `C:\Users\Momok\Desktop\marketing-as-art`

---

## 0. Design principles

1. **Understand before testing.** Phase 1 builds an architecture map from the actual code
   (routes, modules, DB objects, AI call sites). Every later phase is scoped by that map, so
   findings carry real file/line coordinates instead of generic QA prose.
2. **Cheap gates first.** Ordering is by *cost × blast radius*: a `tsc` error invalidates every
   downstream result, so it runs before Playwright ever boots a browser.
3. **Evidence or it didn't happen.** Every finding carries file, line, tool, raw output.
   No finding without an artifact under `audit/artifacts/`.
4. **Four states, never three.** `PASS` / `FAIL` / `NOT_TESTED` / `NOT_APPLICABLE`.
   A tool that didn't run is `NOT_TESTED`, never `PASS`. This is the single most common way
   audit pipelines lie to their owner.
5. **Fail-open collection, fail-closed verdict.** Phases never abort the run — a crashed tool
   is recorded as `NOT_TESTED` and the pipeline continues. But any unresolved P0 forces NO-GO.

### One honest caveat before you run it

This pipeline finds **defects that are mechanically detectable**: type errors, dead code,
vulnerable deps, leaked secrets, missing RLS, contract drift, unsourced UI numbers, auth
patterns that trust the client, failing tests, budget regressions. It cannot certify that your
business logic is *correct*, that your 17-model orchestration produces good marketing, or that
your SKB thresholds are the right thresholds. "100% ready for launch" in this document means
**zero unresolved P0/P1 findings against the defined gate set** — that is a defensible claim.
It is not the same as "no bugs exist," and you should not tell investors it is.

---

## 1. VS Code extension set (install once)

Committed in `.vscode/extensions.json` so VS Code prompts on open.

| Extension | ID | Role in the pipeline |
|---|---|---|
| ESLint | `dbaeumer.vscode-eslint` | Inline correctness + security lint |
| Error Lens | `usernamehw.errorlens` | Surfaces findings at the line, not the panel |
| Semgrep | `semgrep.semgrep` | Taint/auth/injection rules — the highest-signal SAST for this stack |
| SonarQube for IDE | `SonarSource.sonarlint-vscode` | Complexity, bug patterns, hotspots |
| GitLens | `eamodio.gitlens` | Blame on every finding — who introduced it, when |
| Dependency Cruiser | run via CLI | Module-boundary violations, cycles |
| SQLTools + PG driver | `mtxr.sqltools`, `mtxr.sqltools-driver-pg` | Run the RLS/tenant probes against Supabase |
| Playwright Test | `ms-playwright.playwright` | E2E authoring + trace viewer |
| Vitest | `vitest.explorer` | Unit test runner UI |
| Coverage Gutters | `ryanluker.vscode-coverage-gutters` | See untested lines inline |
| axe Accessibility Linter | `deque-systems.vscode-axe-linter` | WCAG on the 24 pages |
| Code Spell Checker | `streetsidesoftware.code-spell-checker` | Arabic/EN copy defects |
| Todo Tree | `Gruntfuggly.todo-tree` | Harvests TODO/FIXME/HACK into the report |
| Import Cost | `wix.vscode-import-cost` | Bundle regressions before they ship |
| Thunder Client | `rangav.vscode-thunder-client` | Manual API probing during triage |

The **extensions are for you**; the **CLI equivalents are what the pipeline runs**, because an
audit that only exists inside an editor cannot be re-run identically or diffed over time.

---

## 2. The eleven phases (execution order is the whole point)

| # | Phase | Tools | Why it sits here | Blocking |
|---|---|---|---|---|
| 1 | **Repo intelligence** | `cloc`, `madge`, `dependency-cruiser`, custom `architecture-map.mjs` | Everything downstream is scoped by this map | no |
| 2 | **Build & type integrity** | `tsc --noEmit`, `next build` | A broken build makes all later results meaningless | **yes** |
| 3 | **Lint & complexity** | ESLint (+`security`, `sonarjs`, `unicorn`), Prettier check | Cheap, catches whole defect classes | no |
| 4 | **Dead code & boundaries** | `knip`, `ts-prune`, `depcruise` rules | Finds the orphaned/bypass modules (this is what caught your orchestration-bypass script) | no |
| 5 | **Secrets & dependencies** | `gitleaks`, `npm audit`, `osv-scanner`, `syft` SBOM | Secret in git history = P0 regardless of anything else | **yes on P0** |
| 6 | **SAST / security patterns** | `semgrep` (+ custom MAA ruleset) | Needs the architecture map to know which routes are auth-relevant | **yes on P0** |
| 7 | **Data layer & tenant isolation** | SQL probe pack vs Supabase, `sqlfluff`, migration drift check | RLS gaps and PascalCase legacy tables live here | **yes on P0** |
| 8 | **Contract reconciliation** | custom: route inventory ↔ frontend fetch sites ↔ env vars ↔ zod schemas | Catches frontend calling routes that don't exist, and unvalidated inputs | **yes on P0** |
| 9 | **Automated tests** | `vitest --coverage`, `playwright test` | Only meaningful once 2–8 are clean | **yes** |
| 10 | **Performance & a11y** | `lighthouse-ci`, `@next/bundle-analyzer`, `k6` smoke, `axe-core` | Needs a working build + running app | no (P2 unless budget breach) |
| 11 | **MAA governance gates** | custom `maa-gates.mjs` | Product-specific; the checks no generic tool will ever do | **yes on P0** |

### Phase 11 in detail — the MAA-specific gates

These are the ones that actually matter for this product, and they are all statically detectable:

- **G1 · Data-truthfulness contract.** Scan every `.tsx` under the page tree for numeric
  literals rendered into JSX. Any plausible-looking number without an adjacent disclosure-chip
  state (`NOT CONNECTED · LOCAL DEMO · LOCAL SIMULATION · FORECAST INPUT · NOT COMPUTED`) or a
  traceable data binding → **P0 fabricated-data defect**. Special force on `/what-changed`,
  `/customer-intelligence`, `/voice-of-customer`, `/competitor-radar`.
- **G2 · Chip vocabulary lock.** Any sixth chip wording → P0 (contract drift).
- **G3 · Client-trusted identity.** Any API route deriving `user_id`/`workspace_id`/`tenant_id`
  from request body, query string, or a client-supplied header instead of the verified session →
  **P0 auth bypass**. This pattern has already appeared twice in this codebase; it is now a
  permanent gate.
- **G4 · Orchestration bypass.** Any direct call to `integrate.api.nvidia.com` or a raw model
  string that does not route through the orchestrator module → P1 (P0 if it also skips the SKB gate).
- **G5 · SKB threshold boundaries.** Assert the literals `0.70`, `0.35`, `15`, `75`, `500`, and
  the composite bands `50/70/85` appear in exactly one place each (a constants module), and that
  boundary tests exist for `0.69/0.70/0.71` etc. Duplicated thresholds → P1 drift risk.
- **G6 · Brand Brain write path.** Every write to the Brand Brain must be workspace-scoped and
  schema-validated; one unvalidated write corrupts every downstream AI call → P0.
- **G7 · Legacy schema drift.** Presence of `Campaigns`, `Competitors`, `Content_calendar`,
  `Dashboards` (PascalCase) or a missing `user_profiles.status` column → P1 open defect.
- **G8 · Freshness enforcement.** Intelligence ≤90d, Market ≤180d, Pricing ≤365d — assert the
  guard exists on read paths, not just in docs.

---

## 3. Severity model

| Sev | Definition | Gate effect |
|---|---|---|
| **P0** | Tenant leak, auth bypass, secret exposure, data corruption, fabricated data shown to users, broken revenue attribution, build failure | **NO-GO. Non-negotiable.** |
| **P1** | Broken closed-loop stage, missing RLS on non-sensitive table, contract drift, unhandled error path on a primary journey, coverage <60% on money paths | NO-GO unless explicitly waived in writing with an owner + date |
| **P2** | Perf budget breach, a11y AA violation, dead code, complexity hotspot | Ship-with-ticket |
| **P3** | Style, copy, TODO debt | Backlog |

---

## 4. Outputs (all under `audit/`)

```
audit/
  artifacts/              raw tool output — the evidence layer
  architecture/           ARCHITECTURE_MAP.md, module-graph.svg, route-inventory.json
  reports/
    AUDIT_REPORT.md       the human report — exec summary, findings, GO/NO-GO
    findings.json         machine-readable, stable IDs (MAA-P0-001 …)
    RISK_REGISTER.md
    DELTA.md              run-over-run diff: fixed / new / regressed
  skill/
    maa-defect-remediation/SKILL.md    ← drop this into Cowork
```

## 5. The loop you asked for

```
  pwsh scripts/maa-audit.ps1 -Full          # run 1  → NO-GO + remediation skill
        ↓
  hand audit/skill/maa-defect-remediation/  to Claude Cowork
        ↓
  Cowork fixes findings in stable-ID order (P0 → P1 → P2), commits per finding
        ↓
  pwsh scripts/maa-audit.ps1 -Full          # run 2  → DELTA.md proves each ID closed
        ↓
  zero unresolved P0/P1  →  GO
```

`DELTA.md` is the part that makes this trustworthy: it proves each finding ID moved
`FAIL → PASS` with new evidence, and flags anything that regressed. A fix that silently deletes
the test rather than fixing the code shows up here as a coverage regression.

---

## 6. First-time setup

```powershell
cd C:\Users\Momok\Desktop\marketing-as-art
# copy this package in:
#   scripts/  config/  .vscode/  (from maa-audit/)
npm i -D typescript eslint prettier knip ts-prune dependency-cruiser madge `
        vitest @vitest/coverage-v8 @playwright/test @next/bundle-analyzer `
        eslint-plugin-security eslint-plugin-sonarjs
npx playwright install
winget install gitleaks
winget install semgrep      # or: pip install semgrep
npm i -g @lhci/cli osv-scanner
pwsh scripts/maa-audit.ps1 -Full
```

Anything not installed is recorded as `NOT_TESTED` in the report — the run still completes,
and the report tells you exactly which coverage you're missing.
