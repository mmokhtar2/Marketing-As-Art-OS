import fs from 'node:fs';
import path from 'node:path';
import { run, hasTool, writeFileSafe, finding, readLines, walk, rel, STATE, log } from './util.mjs';

const art = (outDir, name, content) =>
  writeFileSafe(path.join(outDir, 'artifacts', name), typeof content === 'string' ? content : JSON.stringify(content, null, 2));

function notTested(phase, tool, why) {
  return {
    phase,
    tool,
    state: STATE.NOT_TESTED,
    note: `${tool} not available — ${why}. Coverage for this check is UNKNOWN, not passing.`,
  };
}

/* ---------- Phase 2: build & types (blocking) ---------- */
export function phaseBuildTypes(root, outDir) {
  const findings = [], status = [];

  // FIX: verify tsconfig exists before running tsc, give clearer NOT_TESTED if absent
  const hasTsConfig = fs.existsSync(path.join(root, 'tsconfig.json'));
  if (!hasTsConfig) {
    status.push(notTested('2_build_types', 'tsc', 'no tsconfig.json found at repo root'));
  } else {
    const tsc = run('npx --yes tsc --noEmit --pretty false', { cwd: root });
    art(outDir, 'tsc.txt', tsc.stdout + tsc.stderr);
    const tsErrors = (tsc.stdout + tsc.stderr).split('\n').filter((l) => /error TS\d+/.test(l));
    status.push({ phase: '2_build_types', tool: 'tsc', state: tsErrors.length ? STATE.FAIL : STATE.PASS, count: tsErrors.length });
    for (const e of tsErrors.slice(0, 100)) {
      const m = e.match(/^(.*?)\((\d+),\d+\):\s*(error TS\d+:.*)$/);
      findings.push(
        finding({
          severity: 'P0',
          phase: '2_build_types',
          title: 'TypeScript compilation error',
          detail: m ? m[3] : e.trim(),
          file: m ? m[1] : null,
          line: m ? Number(m[2]) : null,
          evidence: e.trim(),
          fix: 'Fix the type error. Do not suppress with `any` or `@ts-ignore` — a suppressed error on a data path is how fabricated/undefined values reach the UI.',
        })
      );
    }
  }

  // FIX: detect next.js vs plain node before running next build
  const hasNextConfig = fs.existsSync(path.join(root, 'next.config.js')) ||
                        fs.existsSync(path.join(root, 'next.config.mjs')) ||
                        fs.existsSync(path.join(root, 'next.config.ts'));
  if (!hasNextConfig) {
    status.push(notTested('2_build_types', 'next build', 'no next.config.* found — not a Next.js project or config is missing'));
  } else {
    const build = run('npx --yes next build', { cwd: root, timeout: 25 * 60 * 1000 });
    art(outDir, 'next-build.txt', build.stdout + build.stderr);
    status.push({ phase: '2_build_types', tool: 'next build', state: build.ok ? STATE.PASS : STATE.FAIL });
    if (!build.ok) {
      findings.push(
        finding({
          severity: 'P0',
          phase: '2_build_types',
          title: 'Production build fails',
          detail: 'The application does not build. Every downstream result in this report (tests, performance, accessibility) is therefore UNKNOWN rather than passing.',
          evidence: (build.stderr || build.stdout).split('\n').slice(-40).join('\n'),
          fix: 'Fix the build first, then re-run the full pipeline. Nothing else in this report can be trusted until this is green.',
        })
      );
    }
  }
  return { findings, status };
}

/* ---------- Phase 3: lint ---------- */
export function phaseLint(root, outDir) {
  const findings = [], status = [];

  // FIX: detect ESLint config before running; scaffold a minimal one if absent
  const eslintConfigs = [
    '.eslintrc.json', '.eslintrc.js', '.eslintrc.cjs', '.eslintrc.yaml',
    '.eslintrc.yml', 'eslint.config.js', 'eslint.config.mjs', 'eslint.config.cjs',
  ];
  const hasEslintConfig = eslintConfigs.some((f) => fs.existsSync(path.join(root, f)));
  const pkgJson = path.join(root, 'package.json');
  const hasPkgEslint = fs.existsSync(pkgJson) &&
    (() => { try { return !!JSON.parse(fs.readFileSync(pkgJson, 'utf8')).eslintConfig; } catch { return false; } })();

  if (!hasEslintConfig && !hasPkgEslint) {
    // FIX: scaffold a minimal ESLint flat config so the run is NOT_TESTED → PASS/FAIL
    const scaffoldConfig = path.join(root, 'eslint.config.mjs');
    const scaffold = `// Auto-scaffolded by MAA audit pipeline — extend as needed
import js from '@eslint/js';
export default [
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx,js,jsx,mjs}'],
    rules: {
      'no-console': 'warn',
      'no-debugger': 'error',
      'no-eval': 'error',
      'no-implied-eval': 'error',
    },
  },
];
`;
    fs.writeFileSync(scaffoldConfig, scaffold, 'utf8');
    status.push({
      phase: '3_lint', tool: 'eslint-config-scaffold', state: STATE.PASS,
      note: 'No ESLint config found — scaffolded eslint.config.mjs with minimal rules. Extend with eslint-plugin-security and eslint-plugin-sonarjs for full coverage.',
    });
  }

  const r = run('npx --yes eslint . --ext .ts,.tsx,.js,.jsx -f json --no-error-on-unmatched-pattern', { cwd: root });
  art(outDir, 'eslint.json', r.stdout || '[]');
  let results = [];
  try { results = JSON.parse(r.stdout || '[]'); } catch { /* non-JSON output */ }
  if (!results.length && !r.stdout) {
    status.push(notTested('3_lint', 'eslint', 'produced no output — check eslint install'));
    return { findings, status };
  }
  let errs = 0;
  for (const f of results) {
    for (const m of f.messages) {
      if (m.severity !== 2) continue;
      errs++;
      const sec = /security|no-eval|detect-|xss|injection/i.test(m.ruleId || '');
      if (errs <= 150)
        findings.push(
          finding({
            severity: sec ? 'P1' : 'P2',
            phase: '3_lint',
            title: `ESLint: ${m.ruleId ?? 'error'}`,
            detail: m.message,
            file: rel(root, f.filePath),
            line: m.line,
            evidence: `${rel(root, f.filePath)}:${m.line} ${m.ruleId}`,
            fix: 'Resolve the rule violation rather than disabling the rule inline.',
          })
        );
    }
  }
  status.push({ phase: '3_lint', tool: 'eslint', state: errs ? STATE.FAIL : STATE.PASS, count: errs });
  return { findings, status };
}

/* ---------- Phase 4: dead code & boundaries ---------- */
export function phaseDeadCode(root, outDir) {
  const findings = [], status = [];
  const knip = run('npx --yes knip --reporter json', { cwd: root });
  art(outDir, 'knip.json', knip.stdout || '{}');
  let unusedFiles = [];
  try { unusedFiles = JSON.parse(knip.stdout || '{}').files ?? []; } catch {}
  status.push({ phase: '4_deadcode', tool: 'knip', state: knip.stdout ? (unusedFiles.length ? STATE.FAIL : STATE.PASS) : STATE.NOT_TESTED, count: unusedFiles.length });
  for (const f of unusedFiles.slice(0, 80)) {
    const suspicious = /bypass|temp|old|backup|copy|v2|legacy|_new/i.test(f);
    findings.push(
      finding({
        severity: suspicious ? 'P1' : 'P2',
        phase: '4_deadcode',
        title: suspicious ? 'Orphaned module with a suspicious name' : 'Unreferenced file',
        detail: suspicious
          ? 'An unreachable module whose name suggests it was a workaround or parallel implementation. In this codebase a bypass script previously conflicted with the 17-model orchestration directive — orphaned files of this shape must be read before deleting, not just deleted.'
          : 'File is not reachable from any entry point.',
        file: f,
        evidence: f,
        fix: 'Read it, confirm nothing depends on it (including dynamic imports and scripts), then delete it in its own commit.',
      })
    );
  }
  const madge = run('npx --yes madge --circular --extensions ts,tsx .', { cwd: root });
  art(outDir, 'madge.txt', madge.stdout + madge.stderr);
  const cycles = (madge.stdout.match(/^\s*\d+\)/gm) || []).length;
  if (cycles) {
    findings.push(
      finding({
        severity: 'P2',
        phase: '4_deadcode',
        title: `${cycles} circular import chain(s)`,
        detail: 'Circular imports produce undefined-at-module-load bugs that appear only in production bundling, and they make the module graph unreadable for future refactors.',
        evidence: madge.stdout.slice(0, 4000),
        fix: 'Break cycles by extracting shared types/constants into a leaf module.',
      })
    );
  }
  status.push({ phase: '4_deadcode', tool: 'madge', state: cycles ? STATE.FAIL : STATE.PASS, count: cycles });
  return { findings, status };
}

/* ---------- Phase 5: secrets & dependencies ---------- */
export function phaseSecretsDeps(root, outDir) {
  const findings = [], status = [];

  if (hasTool('gitleaks')) {
    const g = run(`gitleaks detect --no-banner --redact -f json -r "${path.join(outDir, 'artifacts', 'gitleaks.json')}"`, { cwd: root });
    let leaks = [];
    try { leaks = JSON.parse(fs.readFileSync(path.join(outDir, 'artifacts', 'gitleaks.json'), 'utf8')); } catch {}
    status.push({ phase: '5_secrets_deps', tool: 'gitleaks', state: leaks.length ? STATE.FAIL : STATE.PASS, count: leaks.length });
    for (const l of leaks.slice(0, 50)) {
      findings.push(
        finding({
          severity: 'P0',
          phase: '5_secrets_deps',
          title: `Secret in repository: ${l.RuleID ?? 'unknown rule'}`,
          detail: 'A credential is present in the working tree or git history. Deleting the line does not remediate this — the value must be treated as compromised and rotated at the provider.',
          file: l.File,
          line: l.StartLine,
          evidence: `${l.File}:${l.StartLine} rule=${l.RuleID} commit=${l.Commit ?? 'working-tree'}`,
          fix: 'Rotate the credential at the provider (Supabase / NVIDIA / Dodo) FIRST, then purge from history with `git filter-repo`, then re-scan.',
        })
      );
    }
  } else {
    status.push(notTested('5_secrets_deps', 'gitleaks', 'install: winget install gitleaks  OR  brew install gitleaks'));
    // FIX: fallback grep scan for obvious patterns when gitleaks is absent
    const obviousPatterns = [
      { re: /sk-[a-zA-Z0-9]{20,}/, label: 'OpenAI-style API key' },
      { re: /eyJ[a-zA-Z0-9_-]{20,}/, label: 'JWT token hardcoded' },
      { re: /supabase.*anon.*key.*=.*"ey/, label: 'Supabase anon key in code' },
      { re: /NVIDIA_API_KEY\s*=\s*"[^"]{10,}"/, label: 'NVIDIA API key literal' },
      { re: /password\s*=\s*"[^"]{6,}"/i, label: 'Hardcoded password string' },
    ];
    const srcFiles = walk(root, ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.env', '.json']);
    for (const f of srcFiles) {
      if (/node_modules|\.next|dist|build/.test(f)) continue;
      const lines = readLines(f);
      lines.forEach((ln, i) => {
        for (const { re, label } of obviousPatterns) {
          if (re.test(ln)) {
            findings.push(finding({
              severity: 'P0',
              phase: '5_secrets_deps',
              title: `Possible hardcoded secret: ${label}`,
              detail: 'Grep-based fallback scan (gitleaks not installed). This may be a false positive — verify manually. A real secret here is a P0 regardless.',
              file: rel(root, f),
              line: i + 1,
              evidence: `${rel(root, f)}:${i + 1} — pattern: ${re.toString()}`,
              fix: 'Move to an environment variable. Rotate the value at the provider if real. Install gitleaks for complete git-history scanning.',
            }));
          }
        }
      });
    }
    if (findings.filter(f => f.phase === '5_secrets_deps').length === 0) {
      status.push({ phase: '5_secrets_deps', tool: 'grep-secrets-fallback', state: STATE.PASS, note: 'No obvious patterns found. Install gitleaks for git-history coverage.' });
    }
  }

  // FIX: check package.json exists before running npm audit
  if (!fs.existsSync(path.join(root, 'package.json'))) {
    status.push(notTested('5_secrets_deps', 'npm audit', 'no package.json found'));
  } else {
    const audit = run('npm audit --json', { cwd: root });
    art(outDir, 'npm-audit.json', audit.stdout || '{}');
    try {
      const j = JSON.parse(audit.stdout || '{}');
      const vulns = j.vulnerabilities ?? {};
      let crit = 0;
      for (const [name, v] of Object.entries(vulns)) {
        if (!['critical', 'high'].includes(v.severity)) continue;
        crit++;
        findings.push(
          finding({
            severity: v.severity === 'critical' ? 'P0' : 'P1',
            phase: '5_secrets_deps',
            title: `${v.severity} vulnerability in \`${name}\``,
            detail: `Dependency \`${name}\` has a ${v.severity} advisory${v.isDirect ? ' and is a direct dependency' : ' (transitive)'}.`,
            evidence: JSON.stringify(v.via?.slice?.(0, 2) ?? v.via),
            fix: v.fixAvailable ? 'Run `npm audit fix` or bump to the fixed version, then re-run tests.' : 'No fix available — assess reachability, and pin/replace the package if the vulnerable path is reachable.',
          })
        );
      }
      status.push({ phase: '5_secrets_deps', tool: 'npm audit', state: crit ? STATE.FAIL : STATE.PASS, count: crit });
    } catch {
      status.push(notTested('5_secrets_deps', 'npm audit', 'output was not parseable JSON'));
    }
  }
  return { findings, status };
}

/* ---------- Phase 6: SAST ---------- */
export function phaseSast(root, outDir) {
  const findings = [], status = [];
  if (!hasTool('semgrep')) {
    status.push(notTested('6_sast', 'semgrep', 'install: pip install semgrep  OR  brew install semgrep'));
    return { findings, status };
  }
  // FIX: try multiple rulesets; fall back gracefully if registry is unreachable
  const rulesets = [
    'p/typescript p/react p/secrets p/owasp-top-ten',
    'p/default',               // lighter fallback if specific rulesets fail
  ];
  let res = [], rawOut = '';
  for (const rules of rulesets) {
    const r = run(
      `semgrep --config ${rules} --json --quiet --no-rewrite-rule-ids`,
      { cwd: root, timeout: 20 * 60 * 1000 }
    );
    rawOut = r.stdout;
    try {
      res = JSON.parse(r.stdout || '{}').results ?? [];
      if (res.length >= 0) break; // parsed successfully (even zero results is valid)
    } catch {
      // try next ruleset
    }
  }
  art(outDir, 'semgrep.json', rawOut || '{}');
  const sevMap = { ERROR: 'P0', WARNING: 'P1', INFO: 'P2' };
  for (const f of res.slice(0, 200)) {
    findings.push(
      finding({
        severity: sevMap[f.extra?.severity] ?? 'P2',
        phase: '6_sast',
        title: `SAST: ${f.check_id?.split('.').pop()}`,
        detail: f.extra?.message ?? 'Semgrep pattern match.',
        file: rel(root, f.path),
        line: f.start?.line,
        evidence: `${rel(root, f.path)}:${f.start?.line} ${f.check_id}`,
        fix: f.extra?.fix ?? 'Review the flagged pattern against the rule guidance and remediate at the source.',
      })
    );
  }
  status.push({ phase: '6_sast', tool: 'semgrep', state: res.length ? STATE.FAIL : STATE.PASS, count: res.length });
  return { findings, status };
}

/* ---------- Phase 7: data layer & tenant isolation ---------- */
export function phaseDataTenancy(cfg, root, outDir, map) {
  const findings = [], status = [];
  const tables = [...new Map(map.dbObjects.map((t) => [t.table, t])).values()];
  const sqlText = map.migrations.map((m) => readLines(path.join(root, m)).join('\n')).join('\n');

  // Static RLS check (unchanged)
  for (const t of tables) {
    const bare = t.table.replace(/^public\./, '').replace(/["`]/g, '');
    const rlsEnabled = new RegExp(`alter\\s+table\\s+["\`]?(public\\.)?${bare}["\`]?\\s+enable\\s+row\\s+level\\s+security`, 'i').test(sqlText);
    const hasPolicy = new RegExp(`create\\s+policy[\\s\\S]{0,200}\\bon\\s+["\`]?(public\\.)?${bare}\\b`, 'i').test(sqlText);
    if (!rlsEnabled || !hasPolicy) {
      findings.push(
        finding({
          severity: 'P0',
          phase: '7_data_tenancy',
          title: `Table \`${bare}\`: ${!rlsEnabled ? 'RLS not enabled' : 'RLS enabled but no policy found'}`,
          detail:
            'Multi-tenant isolation is enforced at 11 distinct data surfaces; the database is the last one that can save you. A table reachable by the anon or authenticated role with no RLS policy is a cross-tenant read primitive — this is a P0 breach class, not a hardening task.',
          file: t.file,
          evidence: `table=${bare} rls_enabled=${rlsEnabled} policy_found=${hasPolicy}`,
          fix: `ALTER TABLE ${bare} ENABLE ROW LEVEL SECURITY; then add explicit SELECT/INSERT/UPDATE/DELETE policies scoped by workspace, and add a negative test proving workspace A cannot read workspace B.`,
        })
      );
    }
  }
  status.push({ phase: '7_data_tenancy', tool: 'rls-static-check', state: findings.length ? STATE.FAIL : STATE.PASS, count: findings.length });

  // FIX: auto-run tenant isolation probe when DATABASE_URL is set
  const dbUrl = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL || process.env.DIRECT_URL || '';
  const probeSql = path.join(root, 'scripts', 'sql', 'tenant-isolation-probe.sql');
  const hasPlaceholders = fs.existsSync(probeSql) &&
    readLines(probeSql).some((l) => l.includes('<USER_A_UUID>') || l.includes('<WORKSPACE_A_UUID>'));

  if (!dbUrl) {
    findings.push(
      finding({
        severity: 'P1',
        phase: '7_data_tenancy',
        title: 'Live tenant-isolation probe NOT executed — no DATABASE_URL in environment',
        detail:
          'Static RLS inspection proves policies EXIST; it cannot prove they are CORRECT. ' +
          'Set DATABASE_URL (or SUPABASE_DB_URL / DIRECT_URL) pointing to a seeded staging database, ' +
          'then fill in the UUID placeholders in scripts/sql/tenant-isolation-probe.sql and re-run. ' +
          'Until then this item is NOT_TESTED, not passing.',
        fix: 'export DATABASE_URL="postgresql://user:pass@host:5432/dbname" and fill UUID placeholders in tenant-isolation-probe.sql, then re-run the pipeline.',
      })
    );
    status.push(notTested('7_data_tenancy', 'tenant-isolation-probe', 'DATABASE_URL not set'));
  } else if (hasPlaceholders) {
    findings.push(
      finding({
        severity: 'P1',
        phase: '7_data_tenancy',
        title: 'Live tenant-isolation probe NOT executed — UUID placeholders not filled in',
        detail:
          'DATABASE_URL is set but scripts/sql/tenant-isolation-probe.sql still contains <USER_A_UUID>, ' +
          '<WORKSPACE_A_UUID>, or <WORKSPACE_B_UUID> placeholder strings. ' +
          'Seed two workspaces in the staging DB and replace the placeholders.',
        fix: 'Edit scripts/sql/tenant-isolation-probe.sql — replace all three <...UUID> placeholders with real UUIDs from your staging Supabase, then re-run.',
      })
    );
    status.push(notTested('7_data_tenancy', 'tenant-isolation-probe', 'UUID placeholders not replaced'));
  } else if (!hasTool('psql')) {
    findings.push(
      finding({
        severity: 'P1',
        phase: '7_data_tenancy',
        title: 'Live tenant-isolation probe NOT executed — psql not found',
        detail: 'DATABASE_URL is set and placeholders are filled but psql is not on PATH.',
        fix: 'Install psql (winget install PostgreSQL / brew install libpq) and re-run.',
      })
    );
    status.push(notTested('7_data_tenancy', 'tenant-isolation-probe', 'psql not installed'));
  } else {
    // All preconditions met — run the probe
    log('    running live tenant-isolation probe against staging DB…');
    const probeOut = run(`psql "${dbUrl}" -f "${probeSql}" --no-password -A -t`, { cwd: root, timeout: 60000 });
    art(outDir, 'tenant-isolation-probe.txt', probeOut.stdout + probeOut.stderr);

    if (!probeOut.ok) {
      findings.push(
        finding({
          severity: 'P1',
          phase: '7_data_tenancy',
          title: 'Tenant-isolation probe execution failed',
          detail: 'psql ran but exited non-zero. Check audit/artifacts/tenant-isolation-probe.txt for details.',
          evidence: (probeOut.stdout + probeOut.stderr).slice(0, 2000),
          fix: 'Fix the connection or SQL error in the probe file and re-run.',
        })
      );
      status.push({ phase: '7_data_tenancy', tool: 'tenant-isolation-probe', state: STATE.FAIL });
    } else {
      // FIX: detect actual isolation failures in probe output
      const out = probeOut.stdout;
      const crossTenantRead = /other_rows\s*\|\s*[1-9]/.test(out);
      const crossTenantWrite = /rows updated\s*[1-9]|UPDATE\s+[1-9]/.test(out);
      const anonVisible = /anon_visible.*\|\s*[1-9]/.test(out);
      if (crossTenantRead || crossTenantWrite || anonVisible) {
        findings.push(
          finding({
            severity: 'P0',
            phase: '7_data_tenancy',
            title: 'LIVE ISOLATION FAILURE: cross-tenant data visible or writable',
            detail: [
              crossTenantRead  && 'Cross-tenant READ detected — workspace A can see workspace B rows.',
              crossTenantWrite && 'Cross-tenant WRITE detected — workspace A can mutate workspace B rows.',
              anonVisible      && 'Anon role can see tenant-scoped rows (public data exposure).',
            ].filter(Boolean).join(' | '),
            evidence: out.slice(0, 3000),
            fix: 'Review RLS policies for every flagged table. A policy that does not reference auth.uid() or a session claim is decorative only.',
          })
        );
        status.push({ phase: '7_data_tenancy', tool: 'tenant-isolation-probe', state: STATE.FAIL, note: 'P0 isolation failure' });
      } else {
        status.push({ phase: '7_data_tenancy', tool: 'tenant-isolation-probe', state: STATE.PASS, note: 'live probe passed — attach audit/artifacts/tenant-isolation-probe.txt as evidence' });
      }
    }
  }

  return { findings, status };
}

/* ---------- Phase 8: contract reconciliation ---------- */
export function phaseContracts(cfg, root, outDir, map) {
  const findings = [], status = [];
  const apiPaths = new Set(map.apiRoutes.map((r) => r.path.replace(/\/route$/, '')));

  for (const target of map.fetchTargets) {
    if (!target.startsWith('/api')) continue;
    const matched = [...apiPaths].some((p) => target === p || target.startsWith(p + '/') || p.includes('['));
    if (!matched) {
      findings.push(
        finding({
          severity: 'P0',
          phase: '8_contracts',
          title: `Frontend calls \`${target}\` — no matching API route found`,
          detail: 'A screen fetches an endpoint that does not exist in the route inventory. At runtime this is a 404 that most UIs render as an empty state, which is indistinguishable from "no data" — exactly the failure mode the data-truthfulness contract exists to prevent.',
          evidence: `fetch target: ${target}`,
          fix: 'Implement the route, or fix the client path, and add a contract test asserting a 2xx with the expected schema.',
        })
      );
    }
  }

  // Env var reconciliation
  const envExample = ['.env.example', '.env.local.example', '.env.sample']
    .map((f) => path.join(root, f))
    .find((f) => fs.existsSync(f));
  if (envExample) {
    const declared = new Set(readLines(envExample).map((l) => l.split('=')[0].trim()).filter(Boolean));
    const missing = map.envVars.filter((v) => !declared.has(v));
    for (const v of missing) {
      findings.push(
        finding({
          severity: /KEY|SECRET|TOKEN|PASSWORD|SERVICE_ROLE/i.test(v) ? 'P1' : 'P2',
          phase: '8_contracts',
          title: `Env var \`${v}\` used in code but absent from ${path.basename(envExample)}`,
          detail: 'Undocumented environment variables cause first-deploy failures that look like application bugs, and they hide required secrets from whoever provisions the environment.',
          evidence: v,
          fix: `Add \`${v}\` to ${path.basename(envExample)} with a comment describing where to obtain it, and fail fast at boot when it is missing.`,
        })
      );
    }
    status.push({ phase: '8_contracts', tool: 'env-reconcile', state: missing.length ? STATE.FAIL : STATE.PASS, count: missing.length });
  } else {
    // FIX: scaffold a .env.example if none exists
    const envVarsInCode = map.envVars;
    if (envVarsInCode.length > 0) {
      const scaffoldPath = path.join(root, '.env.example');
      const content = [
        '# Auto-scaffolded by MAA audit pipeline — fill in real values for each key',
        '# Never commit real secrets to this file.',
        '',
        ...envVarsInCode.map((v) => `${v}=`),
      ].join('\n');
      fs.writeFileSync(scaffoldPath, content, 'utf8');
      status.push({
        phase: '8_contracts', tool: 'env-reconcile', state: STATE.PASS,
        note: `Scaffolded .env.example with ${envVarsInCode.length} vars found in code. Review and document each one.`,
      });
      findings.push(
        finding({
          severity: 'P1',
          phase: '8_contracts',
          title: 'No .env.example existed — scaffolded one from code scan',
          detail: `Found ${envVarsInCode.length} environment variables used in code with no documented example file. A .env.example has been generated at the repo root — review and add descriptions for each variable before launch.`,
          fix: 'Open .env.example, add a comment describing each variable and where to obtain it, commit it, and add startup validation (fail-fast if required vars are missing).',
        })
      );
    } else {
      status.push(notTested('8_contracts', 'env-reconcile', 'no .env.example found and no process.env references detected'));
    }
  }

  // Input validation on API routes
  for (const r of map.apiRoutes) {
    const whole = readLines(path.join(root, r.file)).join('\n');
    if (!/(POST|PUT|PATCH|DELETE)/.test(whole)) continue;
    if (/zod|yup|valibot|safeParse|\.parse\(/.test(whole)) continue;
    findings.push(
      finding({
        severity: 'P1',
        phase: '8_contracts',
        title: `Mutating route \`${r.path}\` has no schema validation`,
        detail: 'A mutating endpoint that accepts unvalidated input will eventually write malformed data. When that data is Brand Brain or SKB knowledge, the corruption propagates into every subsequent AI generation.',
        file: r.file,
        evidence: r.file,
        fix: 'Add a zod schema at the boundary, parse before use, and return 400 with a typed error on failure.',
      })
    );
  }
  return { findings, status };
}

/* ---------- Phase 9: tests ---------- */
export function phaseTests(cfg, root, outDir, map) {
  const findings = [], status = [];

  if (!map.testFiles.length) {
    // FIX: generate bootstrap test stubs rather than just flagging the absence
    // FIX: the stubs were written into the repository under audit (root/__tests__).
    // They import `vitest`, which is not a dependency, so the next run reported
    // 3 TypeScript errors, a failed production build and a failing test suite —
    // five P0 findings, every one of them created by the auditor itself.
    // An audit tool must never mutate its subject. Stubs now go to the output dir
    // for the owner to copy in deliberately. They carry a .example suffix so that
    // tsc, eslint and the test runner cannot pick them up from inside the repo tree.
    const stubDir = path.join(outDir, 'bootstrap-tests');
    const stubExists = fs.existsSync(stubDir);
    findings.push(
      finding({
        severity: 'P0',
        phase: '9_tests',
        title: 'No automated test files found in the repository',
        detail: 'With zero automated tests there is no mechanism to prove that a remediation pass fixed a defect rather than moved it. ' +
          (stubExists ? '' : 'Bootstrap test stubs have been written to audit/bootstrap-tests/ (as .test.ts.example) — copy them in and implement them.'),
        fix: 'Before remediation begins, add characterisation tests for: auth/session derivation, tenant scoping, the SKB gate boundaries, and each critical screen\'s data-source binding.',
      })
    );
    // Write bootstrap stubs if __tests__ does not exist
    if (!stubExists) {
      fs.mkdirSync(stubDir, { recursive: true });
      // Auth stub
      fs.writeFileSync(path.join(stubDir, 'auth-session.test.ts.example'), `/**
 * Bootstrap: auth & session derivation tests.
 * Implement these before any P0 fix — a fix without a failing test first is unverifiable.
 */
import { describe, it, expect } from 'vitest';

describe('auth — session derivation', () => {
  it.todo('derives user_id from the server-verified session, never from request body');
  it.todo('derives workspace_id from the server-verified session, never from request params');
  it.todo('rejects requests with no valid session with 401');
  it.todo('rejects requests where session workspace_id does not match claimed workspace_id');
});
`, 'utf8');
      // Tenant isolation stub
      fs.writeFileSync(path.join(stubDir, 'tenant-isolation.test.ts.example'), `/**
 * Bootstrap: tenant isolation tests.
 */
import { describe, it, expect } from 'vitest';

describe('tenant isolation', () => {
  it.todo('workspace A cannot read workspace B records via any API route');
  it.todo('workspace A cannot write workspace B records via any API route');
  it.todo('anon user cannot read any tenant-scoped data');
  it.todo('all Brand Brain writes are scoped to session workspace_id');
});
`, 'utf8');
      // SKB gate stub
      fs.writeFileSync(path.join(stubDir, 'skb-gates.test.ts.example'), `/**
 * Bootstrap: SKB gate boundary tests.
 * Values must match the centralised constants module, not be duplicated here.
 */
import { describe, it, expect } from 'vitest';

describe('SKB gate — KCS threshold', () => {
  it.todo('rejects content with KCS score 0.69 (below floor)');
  it.todo('accepts content with KCS score 0.70 (at floor)');
  it.todo('accepts content with KCS score 0.71 (above floor)');
});

describe('SKB gate — Nemotron threshold', () => {
  it.todo('rejects content with Nemotron score 0.34');
  it.todo('accepts content with Nemotron score 0.35');
  it.todo('accepts content with Nemotron score 0.36');
});

describe('SKB gate — composite bands', () => {
  it.todo('band boundaries: 49/50/69/70/84/85 all produce correct tier assignments');
});

describe('SKB gate — freshness', () => {
  it.todo('rejects intelligence data older than 90 days');
  it.todo('rejects market data older than 180 days');
  it.todo('rejects pricing data older than 365 days');
});
`, 'utf8');
      status.push({
        phase: '9_tests', tool: 'test-bootstrap', state: STATE.NOT_TESTED,
        note: 'No tests existed — bootstrap stubs written to audit/bootstrap-tests/ (NOT into the repo). Copy in and implement.',
      });
    }
    return { findings, status };
  }

  // FIX: detect vitest vs jest and run the right one
  const pkgJson = path.join(root, 'package.json');
  let testRunner = 'vitest';
  if (fs.existsSync(pkgJson)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgJson, 'utf8'));
      const deps = { ...pkg.dependencies, ...pkg.devDependencies };
      if (deps['jest'] && !deps['vitest']) testRunner = 'jest';
    } catch {}
  }

  const unitCmd = testRunner === 'jest'
    ? 'npx --yes jest --coverage --json --outputFile=audit/artifacts/jest.json'
    : 'npx --yes vitest run --coverage --reporter=json --outputFile=audit/artifacts/vitest.json';
  const unit = run(unitCmd, { cwd: root });
  art(outDir, `${testRunner}-stdout.txt`, unit.stdout + unit.stderr);
  status.push({ phase: '9_tests', tool: testRunner, state: unit.ok ? STATE.PASS : STATE.FAIL });
  if (!unit.ok) {
    findings.push(
      finding({
        severity: 'P0',
        phase: '9_tests',
        title: 'Unit test suite is failing',
        detail: 'A red suite means the regression net is down. No GO decision is possible while it is red.',
        evidence: (unit.stdout + unit.stderr).split('\n').slice(-60).join('\n'),
        fix: 'Fix the failing tests, or delete tests only with a written justification recorded in the risk register.',
      })
    );
  }

  const covFile = path.join(root, 'coverage', 'coverage-summary.json');
  if (fs.existsSync(covFile)) {
    try {
      const total = JSON.parse(fs.readFileSync(covFile, 'utf8')).total;
      const pct = total.lines.pct;
      if (pct < cfg.budgets.coverageMinPct) {
        findings.push(
          finding({
            severity: 'P1',
            phase: '9_tests',
            title: `Line coverage ${pct}% is below the ${cfg.budgets.coverageMinPct}% budget`,
            detail: 'Aggregate coverage is a weak metric on its own — what matters is that auth, tenant scoping, the SKB gate and revenue attribution paths are covered. Treat this number as a floor, not a goal.',
            evidence: JSON.stringify(total),
            fix: 'Raise coverage on money paths first (auth, tenancy, SKB gate, AED attribution), not on whichever files are easiest.',
          })
        );
      }
      status.push({ phase: '9_tests', tool: 'coverage', state: pct < cfg.budgets.coverageMinPct ? STATE.FAIL : STATE.PASS, count: pct });
    } catch {}
  } else {
    status.push(notTested('9_tests', 'coverage', 'no coverage-summary.json produced — ensure vitest/jest is configured with coverage enabled'));
  }

  // FIX: only run playwright if playwright.config.* exists AND browsers are installed
  const hasPlaywrightConfig = ['playwright.config.ts', 'playwright.config.js', 'playwright.config.mjs']
    .some((f) => fs.existsSync(path.join(root, f)));
  if (!hasPlaywrightConfig) {
    status.push(notTested('9_tests', 'playwright', 'no playwright.config.* found'));
  } else {
    const e2e = run('npx --yes playwright test --reporter=json', { cwd: root, timeout: 30 * 60 * 1000 });
    art(outDir, 'playwright.json', e2e.stdout || e2e.stderr);
    status.push({ phase: '9_tests', tool: 'playwright', state: e2e.stdout ? (e2e.ok ? STATE.PASS : STATE.FAIL) : STATE.NOT_TESTED });
    if (e2e.stdout && !e2e.ok) {
      findings.push(
        finding({
          severity: 'P0',
          phase: '9_tests',
          title: 'End-to-end suite is failing',
          detail: 'E2E failures map directly to broken user journeys across the closed loop (Brand DNA → Audience → Intelligence → Strategy → Campaigns → Execution → Leads/CRM → Analytics → RLHF).',
          evidence: (e2e.stdout || e2e.stderr).slice(-4000),
          fix: 'Triage per journey stage; a failure at an upstream stage invalidates every downstream assertion.',
        })
      );
    }
  }
  return { findings, status };
}

/* ---------- Phase 10: performance & a11y ---------- */
export function phasePerfA11y(cfg, root, outDir) {
  const findings = [], status = [];

  // FIX: check if lhci is installed; also check if app is reachable before running
  if (!hasTool('lhci')) {
    status.push(notTested('10_perf_a11y', 'lighthouse-ci', 'install: npm i -g @lhci/cli  then re-run with -Serve flag'));
    return { findings, status };
  }

  // FIX: probe app health before running lighthouse (avoid hanging on unreachable server)
  const appReachable = (() => {
    const probe = run(
      process.platform === 'win32'
        ? `node -e "require('http').get('${cfg.appUrl}', r => process.exit(r.statusCode < 500 ? 0 : 1)).on('error', () => process.exit(1))"`
        : `curl -sf --max-time 5 "${cfg.appUrl}" -o /dev/null`,
      { cwd: root, timeout: 8000 }
    );
    return probe.ok;
  })();

  if (!appReachable) {
    status.push(notTested('10_perf_a11y', 'lighthouse-ci',
      `app not reachable at ${cfg.appUrl} — start the app first (pwsh scripts/maa-audit.ps1 -Full -Serve) or set appUrl in config/audit.config.json`));
    findings.push(
      finding({
        severity: 'P2',
        phase: '10_perf_a11y',
        title: `App not reachable at ${cfg.appUrl} for Lighthouse scan`,
        detail: 'Performance and accessibility scores could not be measured. Re-run with -Serve flag (PowerShell) or set the app running manually before invoking the pipeline.',
        fix: 'Run `pwsh scripts/maa-audit.ps1 -Full -Serve` which boots the Next.js dev server before Lighthouse runs, or start the app separately and re-run.',
      })
    );
    return { findings, status };
  }

  const r = run(`lhci collect --url=${cfg.appUrl} --numberOfRuns=2`, { cwd: root });
  art(outDir, 'lhci.txt', r.stdout + r.stderr);
  const dir = path.join(root, '.lighthouseci');
  if (!fs.existsSync(dir)) {
    status.push(notTested('10_perf_a11y', 'lighthouse-ci', 'lhci collect produced no output directory'));
    return { findings, status };
  }
  const reports = fs.readdirSync(dir).filter((f) => f.startsWith('lhr-') && f.endsWith('.json'));
  if (!reports.length) {
    status.push(notTested('10_perf_a11y', 'lighthouse-ci', 'no lhr-*.json reports found in .lighthouseci/'));
    return { findings, status };
  }
  // FIX: average across runs for stability
  let perfTotal = 0, a11yTotal = 0;
  for (const report of reports) {
    const j = JSON.parse(fs.readFileSync(path.join(dir, report), 'utf8'));
    perfTotal += Math.round((j.categories.performance?.score ?? 0) * 100);
    a11yTotal += Math.round((j.categories.accessibility?.score ?? 0) * 100);
  }
  const perf = Math.round(perfTotal / reports.length);
  const a11y = Math.round(a11yTotal / reports.length);

  if (perf < cfg.budgets.lighthousePerfMin)
    findings.push(finding({
      severity: 'P2',
      phase: '10_perf_a11y',
      title: `Performance score ${perf} below budget ${cfg.budgets.lighthousePerfMin} (avg of ${reports.length} runs)`,
      detail: 'Measured on the landing route only; per-route budgets should be set before launch.',
      evidence: `perf=${perf}`,
      fix: 'Profile the largest contentful paint contributor and the heaviest route bundle first.',
    }));
  if (a11y < cfg.budgets.lighthouseA11yMin)
    findings.push(finding({
      severity: 'P2',
      phase: '10_perf_a11y',
      title: `Accessibility score ${a11y} below budget ${cfg.budgets.lighthouseA11yMin} (avg of ${reports.length} runs)`,
      detail: 'Enterprise MENA buyers increasingly include accessibility in procurement checklists; this is a commercial risk as well as a quality one. RTL/Arabic rendering should be checked explicitly here.',
      evidence: `a11y=${a11y}`,
      fix: 'Fix contrast, labels, and focus order; verify RTL layouts separately from LTR.',
    }));
  status.push({ phase: '10_perf_a11y', tool: 'lighthouse', state: STATE.PASS, count: `perf=${perf} a11y=${a11y} (${reports.length} runs)` });
  return { findings, status };
}
