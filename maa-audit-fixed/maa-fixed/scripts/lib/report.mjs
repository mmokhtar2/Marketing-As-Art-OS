import fs from 'node:fs';
import path from 'node:path';
import { writeFileSafe, STATE } from './util.mjs';

const SEV_ORDER = ['P0', 'P1', 'P2', 'P3'];

export function decide(findings, cfg, waivers, status = []) {
  const open = findings.filter((f) => !waivers.has(f.id));
  const p0 = open.filter((f) => f.severity === 'P0').length;
  const p1 = open.filter((f) => f.severity === 'P1').length;

  // Fail-closed verdict: a phase that did not run produced no findings, and
  // "no findings" must never be read as "no defects". README principle #4.
  const untested = status.filter((s) => s.state === STATE.NOT_TESTED);
  const untestedLabel = untested.map((s) => `${s.phase}/${s.tool}`).join(', ');

  if (p0 > 0) return { verdict: 'NO-GO', reason: `${p0} unresolved P0 finding(s). A single failed P0 overrides any number of passing checks.` };
  if (untested.length > 0)
    return {
      verdict: 'CONDITIONAL GO',
      reason: `0 P0${p1 ? `, ${p1} unresolved P1` : ''}, but ${untested.length} gate(s) did not run and are therefore UNKNOWN, not passing: ${untestedLabel}. Coverage must be complete before a GO can mean anything.`,
    };
  if (p1 > 0) return { verdict: 'CONDITIONAL GO', reason: `0 P0, but ${p1} unresolved P1 finding(s). Each requires a named owner, a date, and a written waiver before launch.` };
  return { verdict: 'GO', reason: 'No unresolved P0 or P1 findings, and every defined gate actually executed.' };
}

export function renderReport({ findings, status, map, cfg, decision, startedAt, durationMs }) {
  const bySev = Object.fromEntries(SEV_ORDER.map((s) => [s, findings.filter((f) => f.severity === s)]));
  const notTested = status.filter((s) => s.state === STATE.NOT_TESTED);

  const table = (arr) =>
    arr.length
      ? `| ID | Gate/Phase | Finding | Location |\n|---|---|---|---|\n` +
        arr.map((f) => `| \`${f.id}\` | ${f.gate ?? f.phase} | ${f.title.replace(/\|/g, '\\|')} | ${f.file ? `\`${f.file}${f.line ? ':' + f.line : ''}\`` : '—'} |`).join('\n')
      : '_None._';

  const detail = (arr) =>
    arr
      .map(
        (f) => `### \`${f.id}\` — ${f.title}

- **Severity:** ${f.severity}
- **Phase / gate:** ${f.phase}${f.gate ? ` · ${f.gate}` : ''}
- **Location:** ${f.file ? `\`${f.file}${f.line ? ':' + f.line : ''}\`` : '—'}

${f.detail}

**Evidence**
\`\`\`
${(f.evidence ?? 'see audit/artifacts/').toString().slice(0, 1200)}
\`\`\`

**Required fix:** ${f.fix ?? 'TBD'}
`
      )
      .join('\n---\n\n');

  return `# MAA OS — Pre-Launch Audit Report

**Run started:** ${startedAt}  
**Duration:** ${(durationMs / 1000).toFixed(0)}s  
**Scope:** ${map.fileCount} files · ${map.pages.length} pages · ${map.apiRoutes.length} API routes · ${map.aiCallSites.length} AI call sites

---

## Verdict: **${decision.verdict}**

${decision.reason}

| Severity | Count | Gate effect |
|---|---|---|
| **P0** | ${bySev.P0.length} | Launch-blocking, non-negotiable |
| **P1** | ${bySev.P1.length} | Blocking unless waived in writing |
| **P2** | ${bySev.P2.length} | Ship with a ticket |
| **P3** | ${bySev.P3.length} | Backlog |

${notTested.length ? `> ⚠️ **Coverage gaps — ${notTested.length} check(s) did not run.** These are \`NOT_TESTED\`, which is *not* the same as passing. A GO decision taken while these are unknown is a weaker claim than it appears.\n\n${notTested.map((n) => `> - **${n.tool}** (phase ${n.phase}) — ${n.note ?? 'did not run'}`).join('\n')}` : '> All configured checks executed.'}

---

## Phase results

| Phase | Tool | State | Count |
|---|---|---|---|
${status.map((s) => `| ${s.phase} | ${s.tool} | ${s.state === STATE.PASS ? '✅ PASS' : s.state === STATE.FAIL ? '❌ FAIL' : '⬜ ' + s.state} | ${s.count ?? '—'} |`).join('\n')}

---

## P0 — launch blocking

${table(bySev.P0)}

## P1 — blocking unless waived

${table(bySev.P1)}

## P2 / P3

${table([...bySev.P2, ...bySev.P3].slice(0, 100))}

---

## Full findings

${detail([...bySev.P0, ...bySev.P1])}

${bySev.P2.length ? `<details><summary>P2 / P3 detail (${bySev.P2.length + bySev.P3.length} items)</summary>\n\n${detail([...bySev.P2, ...bySev.P3].slice(0, 120))}\n\n</details>` : ''}

---

## What this report does and does not prove

**Proves:** the listed defect classes are present or absent at the file/line coordinates given, with raw tool output preserved under \`audit/artifacts/\`.

**Does not prove:** that business logic is correct, that the SKB thresholds are the *right* thresholds, that the 17-model orchestration produces good marketing output, or that a human would find the product usable. Those require judgment, live probes against a seeded staging environment, and real users — none of which a static pipeline substitutes for.

A **GO** verdict here means *zero unresolved P0/P1 against this gate set*. That is a defensible claim to make to a customer or an investor. "Bug-free" is not, and should not be claimed.
`;
}

/* ------------- The remediation skill handed to Cowork ------------- */
export function renderRemediationSkill({ findings, decision, cfg, map }) {
  const p0 = findings.filter((f) => f.severity === 'P0');
  const p1 = findings.filter((f) => f.severity === 'P1');
  const p2 = findings.filter((f) => f.severity === 'P2');
  const item = (f) =>
    `#### \`${f.id}\` · ${f.severity} · ${f.title}
- **Where:** ${f.file ? `\`${f.file}${f.line ? ':' + f.line : ''}\`` : '(repo-wide)'}
- **Why it blocks launch:** ${f.detail}
- **Required fix:** ${f.fix}
- **Done when:** the next audit run reports \`${f.id}\` as \`PASS\` in \`audit/reports/DELTA.md\`, with new evidence — not merely absent from the report.
`;

  return `---
name: maa-defect-remediation
description: Fix every defect found by the MAA OS pre-launch audit, in severity order, with per-finding verification. Use when remediating findings from audit/reports/AUDIT_REPORT.md, when a finding ID like MAA-P0-001 is referenced, or when asked to make MAA OS launch-ready. Covers auth/tenancy P0s, data-truthfulness contract violations, SKB gate defects, schema drift, contract mismatches, and test/coverage gaps.
---

# MAA OS — Defect Remediation

Generated from an audit run. Current verdict: **${decision.verdict}** — ${decision.reason}

Repo: \`C:\\Users\\Momok\\Desktop\\marketing-as-art\`

## How to work

1. **Do not batch.** One finding = one commit, message \`fix(<id>): <title>\`. Batched fixes make the delta report unable to attribute a regression.
2. **Strict severity order.** All P0 → all P1 → P2. Never start P1 while a P0 is open.
3. **Write the failing test first** for every P0. If you cannot write a test that fails before your fix and passes after, you do not yet understand the defect — say so and stop rather than guessing.
4. **Never suppress.** \`@ts-ignore\`, \`eslint-disable\`, deleting a failing test, or widening a type to \`any\` are all *forbidden* as remediation. If a finding is a false positive, mark it \`WAIVED\` in \`audit/waivers.json\` with a written reason — do not silently make it disappear.
5. **Stop and ask** if a fix requires a product decision (e.g. what a screen should show when its backend is unconnected), rather than inventing an answer. Inventing an answer on a data-truthfulness finding recreates the exact defect being fixed.
6. **Report honestly.** At the end, state which findings you fixed, which you could not, and why. A partial fix reported as complete is worse than no fix.

## Invariants that must hold after every commit

- \`npx tsc --noEmit\` clean.
- \`npx next build\` succeeds.
- No API route derives \`${cfg.identityFields.slice(0, 4).join('\` / \`')}\` from request body, query, or client headers — only from the verified session.
- Every model call routes through the orchestrator and the 3-phase SKB gate.
- No screen renders a specific, plausible number without a live binding or exactly one of: ${cfg.disclosureChipStates.join(' · ')}.
- Every Brand Brain write is workspace-scoped AND schema-validated.
- Every tenant-scoped table has RLS enabled with an explicit policy.

## Backlog

### Priority 1 — P0, launch-blocking (${p0.length})

${p0.map(item).join('\n') || '_None._'}

### Priority 2 — P1, blocking unless waived (${p1.length})

${p1.map(item).join('\n') || '_None._'}

### Priority 3 — P2 (${p2.length}, ship-with-ticket)

${p2.slice(0, 60).map((f) => `- \`${f.id}\` ${f.title}${f.file ? ` — \`${f.file}${f.line ? ':' + f.line : ''}\`` : ''}`).join('\n') || '_None._'}

## Verification (run this yourself before declaring done)

\`\`\`powershell
pwsh scripts/maa-audit.ps1 -Full
\`\`\`

Then read \`audit/reports/DELTA.md\`. Your work is complete only when it shows every P0 and P1 ID moved to \`FIXED\`, with **zero** entries under \`NEW\` or \`REGRESSED\`.
`;
}

export function renderDelta(prev, curr) {
  if (!prev) return `# Delta\n\nNo previous run found — this is the baseline. Re-run after remediation to get a comparison.\n`;
  const key = (f) => `${f.severity}|${f.title}|${f.file ?? ''}|${f.line ?? ''}`;
  const prevMap = new Map(prev.map((f) => [key(f), f]));
  const currMap = new Map(curr.map((f) => [key(f), f]));
  const fixed = prev.filter((f) => !currMap.has(key(f)));
  const still = curr.filter((f) => prevMap.has(key(f)));
  const nu = curr.filter((f) => !prevMap.has(key(f)));

  const row = (f, oldId) => `| \`${oldId ?? f.id}\` | ${f.severity} | ${f.title.replace(/\|/g, '\\|')} | ${f.file ? `\`${f.file}\`` : '—'} |`;

  return `# Delta vs previous run

## ✅ FIXED (${fixed.length})

| Prev ID | Sev | Finding | Location |
|---|---|---|---|
${fixed.map((f) => row(f, f.id)).join('\n') || '| — | | _none_ | |'}

## ❗ STILL OPEN (${still.length})

| ID | Sev | Finding | Location |
|---|---|---|---|
${still.map((f) => row(f)).join('\n') || '| — | | _none_ | |'}

## 🔴 NEW / REGRESSED (${nu.length})

${nu.length ? 'These did not exist in the previous run. A fix that introduces a new P0 is a net regression regardless of how many items it closed.\n' : ''}
| ID | Sev | Finding | Location |
|---|---|---|---|
${nu.map((f) => row(f)).join('\n') || '| — | | _none_ | |'}

> Note: a finding disappearing is **not** proof it was fixed — it can also mean the file was deleted or a tool failed to run. Cross-check the "coverage gaps" section of the report before accepting any FIXED row.
`;
}

export function renderRiskRegister(findings) {
  const p01 = findings.filter((f) => ['P0', 'P1'].includes(f.severity));
  return `# Risk Register

| ID | Sev | Risk | Impact if unfixed | Owner | Due | Status |
|---|---|---|---|---|---|---|
${p01.map((f) => `| \`${f.id}\` | ${f.severity} | ${f.title.replace(/\|/g, '\\|')} | ${f.severity === 'P0' ? 'Breach / corruption / user-visible falsehood' : 'Degraded correctness or governance drift'} | _unassigned_ | _TBD_ | OPEN |`).join('\n') || '| — | | _none_ | | | | |'}
`;
}
