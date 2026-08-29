import fs from 'node:fs';
import path from 'node:path';
import { walk, readLines, rel, run, hasTool, writeFileSafe } from './util.mjs';

const CODE_EXTS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.sql', '.py'];

/**
 * Phase 1 — read the repo and produce a structural map.
 * Every later phase is scoped by what this returns, so it must be
 * derived from the code, never from documentation.
 */
export function buildArchitectureMap(cfg, root) {
  const files = walk(root, CODE_EXTS);
  const map = {
    generatedAt: new Date().toISOString(),
    fileCount: files.length,
    routes: [],        // Next.js app/pages routes
    apiRoutes: [],     // server handlers
    pages: [],         // user-facing screens
    aiCallSites: [],   // NVIDIA / model invocations
    dbObjects: [],     // tables/policies referenced in SQL
    envVars: new Set(),
    fetchTargets: new Set(),
    orchestratorFiles: [],
    testFiles: [],
    migrations: [],
  };

  for (const f of files) {
    const r = rel(root, f);
    const lines = readLines(f);
    const text = lines.join('\n');

    if (/\.(test|spec)\.[tj]sx?$/.test(r) || /(^|\/)(tests?|e2e|__tests__)\//.test(r)) {
      map.testFiles.push(r);
    }

    // Route discovery (Next.js app router + pages router)
    const m = r.match(/^(?:src\/)?app\/(.*)\/(page|route)\.[tj]sx?$/);
    if (m) {
      const urlPath = '/' + m[1].replace(/\(.*?\)\//g, '').replace(/\/?$/, '');
      const entry = { path: urlPath || '/', file: r, kind: m[2] };
      map.routes.push(entry);
      (m[2] === 'route' ? map.apiRoutes : map.pages).push(entry);
    }
    const pm = r.match(/^(?:src\/)?pages\/(api\/)?(.*)\.[tj]sx?$/);
    if (pm && !/_app|_document/.test(r)) {
      const entry = { path: '/' + pm[2].replace(/\/index$/, ''), file: r, kind: pm[1] ? 'route' : 'page' };
      map.routes.push(entry);
      (pm[1] ? map.apiRoutes : map.pages).push(entry);
    }

    // AI call sites
    // FIX: a model NAME is data, not an invocation. Display labels, routing maps,
    // useState defaults and comments were all being recorded as "AI call sites",
    // which then drove G4 orchestration-bypass findings (including P0s) against
    // files that make no model call at all. Require evidence of an outbound call.
    const MAKES_MODEL_CALL =
      /integrate\.api\.nvidia\.com|api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis|new OpenAI\(|openai\.chat\.completions\.create|anthropic\.messages\.create|getGenerativeModel/i;
    const fileMakesModelCall = MAKES_MODEL_CALL.test(text);
    lines.forEach((ln, i) => {
      if (MAKES_MODEL_CALL.test(ln) || (fileMakesModelCall && /meta\/llama-3|nemotron|nvidia\/nemo/i.test(ln))) {
        map.aiCallSites.push({ file: r, line: i + 1, snippet: ln.trim().slice(0, 200) });
      }
      const env = ln.match(/process\.env\.([A-Z0-9_]+)/g);
      if (env) env.forEach((e) => map.envVars.add(e.replace('process.env.', '')));
      const fetches = ln.match(/(?:fetch|axios\.[a-z]+)\(\s*[`'"]([^`'"]+)[`'"]/g);
      if (fetches) {
        fetches.forEach((x) => {
          const t = x.match(/[`'"]([^`'"]+)[`'"]/);
          if (t && t[1].startsWith('/')) map.fetchTargets.add(t[1].split('?')[0]);
        });
      }
    });

    if (cfg.orchestratorModulePatterns.some((p) => r.toLowerCase().includes(p))) {
      map.orchestratorFiles.push(r);
    }

    if (path.extname(f) === '.sql') {
      if (/migration|supabase\/migrations/i.test(r)) map.migrations.push(r);
      const tables = text.match(/(?:create\s+table(?:\s+if\s+not\s+exists)?|alter\s+table)\s+([`"\w.]+)/gi) || [];
      tables.forEach((t) => {
        const name = t.split(/\s+/).pop().replace(/["`]/g, '');
        map.dbObjects.push({ table: name, file: r, rls: /enable\s+row\s+level\s+security/i.test(text) });
      });
    }
  }

  map.envVars = [...map.envVars].sort();
  map.fetchTargets = [...map.fetchTargets].sort();
  return map;
}

export function renderArchitectureMap(map, cfg) {
  const dedupe = (arr, k) => [...new Map(arr.map((x) => [x[k], x])).values()];
  const pages = dedupe(map.pages, 'path').sort((a, b) => a.path.localeCompare(b.path));
  const apis = dedupe(map.apiRoutes, 'path').sort((a, b) => a.path.localeCompare(b.path));
  const tables = dedupe(map.dbObjects, 'table');

  return `# MAA OS — Architecture Map (derived from code)

Generated: ${map.generatedAt}
Files scanned: ${map.fileCount}

## Summary

| Dimension | Count |
|---|---|
| User-facing pages | ${pages.length} |
| API routes | ${apis.length} |
| AI call sites | ${map.aiCallSites.length} |
| Orchestrator modules | ${map.orchestratorFiles.length} |
| DB tables in migrations | ${tables.length} |
| Migrations | ${map.migrations.length} |
| Test files | ${map.testFiles.length} |
| Env vars referenced | ${map.envVars.length} |

## Pages

| Path | File |
|---|---|
${pages.map((p) => `| \`${p.path}\` | \`${p.file}\` |`).join('\n') || '| _none found_ | |'}

## API routes

| Path | File |
|---|---|
${apis.map((p) => `| \`${p.path}\` | \`${p.file}\` |`).join('\n') || '| _none found_ | |'}

## Database objects

| Table | RLS enabled in same file | Source |
|---|---|---|
${tables.map((t) => `| \`${t.table}\` | ${t.rls ? 'yes' : '**no**'} | \`${t.file}\` |`).join('\n') || '| _none found_ | | |'}

## AI call sites (must route through orchestrator + SKB gate)

${map.aiCallSites.slice(0, 60).map((c) => `- \`${c.file}:${c.line}\``).join('\n') || '_none found_'}

## Environment variables referenced in code

${map.envVars.map((e) => `- \`${e}\``).join('\n') || '_none_'}
`;
}

export function moduleGraph(root, outDir) {
  const results = {};
  if (hasTool('npx')) {
    results.madge = run(`npx --yes madge --circular --extensions ts,tsx,js,jsx .`, { cwd: root });
    results.depcruise = run(
      `npx --yes dependency-cruiser --no-config --output-type json ${['app', 'src', 'lib', 'components'].join(' ')}`,
      { cwd: root }
    );
    writeFileSafe(path.join(outDir, 'artifacts', 'madge-circular.txt'), results.madge.stdout + results.madge.stderr);
    writeFileSafe(path.join(outDir, 'artifacts', 'depcruise.json'), results.depcruise.stdout || '{}');
  }
  return results;
}
