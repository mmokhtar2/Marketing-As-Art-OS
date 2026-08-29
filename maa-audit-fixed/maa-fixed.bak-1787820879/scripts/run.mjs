#!/usr/bin/env node
/**
 * MAA OS audit pipeline — orchestrator.
 * FIX: __dirname resolves relative to this file (scripts/), so the default
 *      config path is correct when invoked as `node scripts/run.mjs`.
 *      The top-level duplicate run.mjs has been removed.
 * Usage: node scripts/run.mjs [--phases 1,2,11] [--config config/audit.config.json]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureDir, writeFileSafe, resetIds, log } from './lib/util.mjs';
import { buildArchitectureMap, renderArchitectureMap, moduleGraph } from './lib/architecture-map.mjs';
import * as P from './lib/phases.mjs';
import { runMaaGates } from './lib/maa-gates.mjs';
import { decide, renderReport, renderRemediationSkill, renderDelta, renderRiskRegister } from './lib/report.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };

// FIX: config path resolves relative to scripts/ (where this file lives), not CWD.
// This means `node scripts/run.mjs` and `node scripts/run.mjs --config config/audit.config.json`
// both work correctly regardless of what directory the user invokes from.
const cfgPathArg = arg('--config', null);
const cfgPath = cfgPathArg
  ? path.resolve(cfgPathArg)                                          // explicit path — resolve from CWD
  : path.resolve(__dirname, '..', 'config', 'audit.config.json');    // default — relative to this file

if (!fs.existsSync(cfgPath)) {
  console.error(`\nCannot find config at: ${cfgPath}`);
  console.error('Run from repo root: node scripts/run.mjs  (or pass --config path/to/audit.config.json)\n');
  process.exit(2);
}

const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
const root = path.resolve(cfg.repoRoot === '.' ? process.cwd() : cfg.repoRoot);
const outDir = path.join(root, cfg.outDir);
const only = arg('--phases', null)?.split(',').map((s) => s.trim());
const enabled = (n) => only ? only.includes(String(n)) : cfg.phases[Object.keys(cfg.phases).find((k) => k.startsWith(n + '_'))] !== false;

const startedAt = new Date().toISOString();
const t0 = Date.now();
ensureDir(path.join(outDir, 'artifacts'));
ensureDir(path.join(outDir, 'architecture'));
ensureDir(path.join(outDir, 'reports'));

resetIds();
let findings = [];
let status = [];
const add = (r) => { if (!r) return; findings.push(...(r.findings ?? [])); status.push(...(r.status ?? [])); };

log(`\n▶ MAA OS audit — repo: ${root}\n`);
log(`  config: ${cfgPath}\n`);

/* Phase 1 — always runs; everything else is scoped by it */
log('  [1/11] repo intelligence…');
const map = buildArchitectureMap(cfg, root);
writeFileSafe(path.join(outDir, 'architecture', 'ARCHITECTURE_MAP.md'), renderArchitectureMap(map, cfg));
writeFileSafe(path.join(outDir, 'architecture', 'route-inventory.json'), JSON.stringify({ pages: map.pages, apiRoutes: map.apiRoutes, fetchTargets: map.fetchTargets }, null, 2));
moduleGraph(root, outDir);

const steps = [
  ['2',  'build & types',            () => P.phaseBuildTypes(root, outDir)],
  ['3',  'lint',                     () => P.phaseLint(root, outDir)],
  ['4',  'dead code & boundaries',   () => P.phaseDeadCode(root, outDir)],
  ['5',  'secrets & dependencies',   () => P.phaseSecretsDeps(root, outDir)],
  ['6',  'SAST',                     () => P.phaseSast(root, outDir)],
  ['7',  'data layer & tenancy',     () => P.phaseDataTenancy(cfg, root, outDir, map)],
  ['8',  'contract reconciliation',  () => P.phaseContracts(cfg, root, outDir, map)],
  ['9',  'tests',                    () => P.phaseTests(cfg, root, outDir, map)],
  ['10', 'performance & a11y',       () => P.phasePerfA11y(cfg, root, outDir)],
  ['11', 'MAA governance gates',     () => ({ findings: runMaaGates(cfg, root, map), status: [{ phase: '11_maa_gates', tool: 'maa-gates', state: 'PASS' }] })],
];

for (const [n, label, fn] of steps) {
  if (!enabled(n)) {
    log(`  [${n}/11] ${label} — skipped by config`);
    status.push({ phase: n, tool: label, state: 'NOT_TESTED', count: '—', note: 'disabled in config or excluded by --phases' });
    continue;
  }
  log(`  [${n}/11] ${label}…`);
  try {
    add(fn());
  } catch (e) {
    // Fail-open collection: a crashed phase is recorded, never fatal.
    status.push({ phase: n, tool: label, state: 'NOT_TESTED', count: '—', note: `phase crashed: ${String(e?.message ?? e).slice(0, 200)}` });
    log(`    ⚠ phase ${n} crashed: ${String(e?.message ?? e).slice(0, 120)}`);
  }
}

// Phase-11 status reflects its own findings
const gateFails = findings.filter((f) => f.phase === '11_maa_gates').length;
status = status.map((s) => s.tool === 'maa-gates' ? { ...s, state: gateFails ? 'FAIL' : 'PASS', count: gateFails } : s);

/* Waivers */
let waivers = new Set();
const waiverPath = path.join(root, cfg.gates.waiverFile);
if (cfg.gates.allowWaivers && fs.existsSync(waiverPath)) {
  try { waivers = new Set(JSON.parse(fs.readFileSync(waiverPath, 'utf8')).waived ?? []); } catch {}
}

/* Delta vs previous */
const findingsPath = path.join(outDir, 'reports', 'findings.json');
let prev = null;
if (fs.existsSync(findingsPath)) {
  try { prev = JSON.parse(fs.readFileSync(findingsPath, 'utf8')).findings; } catch {}
}

const decision = decide(findings, cfg, waivers, status);
const durationMs = Date.now() - t0;

writeFileSafe(findingsPath, JSON.stringify({ startedAt, decision, counts: { P0: findings.filter(f=>f.severity==='P0').length, P1: findings.filter(f=>f.severity==='P1').length, P2: findings.filter(f=>f.severity==='P2').length }, findings, status }, null, 2));
writeFileSafe(path.join(outDir, 'reports', 'AUDIT_REPORT.md'), renderReport({ findings, status, map, cfg, decision, startedAt, durationMs }));
writeFileSafe(path.join(outDir, 'reports', 'RISK_REGISTER.md'), renderRiskRegister(findings));
writeFileSafe(path.join(outDir, 'reports', 'DELTA.md'), renderDelta(prev, findings));
writeFileSafe(path.join(outDir, 'skill', 'maa-defect-remediation', 'SKILL.md'), renderRemediationSkill({ findings, decision, cfg, map }));

const c = (s) => findings.filter((f) => f.severity === s).length;
log(`
─────────────────────────────────────────────
  VERDICT: ${decision.verdict}
  P0 ${c('P0')} · P1 ${c('P1')} · P2 ${c('P2')} · P3 ${c('P3')}
  ${decision.reason}

  Report : ${path.join(cfg.outDir, 'reports/AUDIT_REPORT.md')}
  Delta  : ${path.join(cfg.outDir, 'reports/DELTA.md')}
  Skill  : ${path.join(cfg.outDir, 'skill/maa-defect-remediation/SKILL.md')}
─────────────────────────────────────────────
`);

process.exit(decision.verdict === 'NO-GO' ? 1 : 0);
