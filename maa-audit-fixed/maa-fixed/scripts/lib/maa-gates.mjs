import fs from 'node:fs';
import path from 'node:path';
import { walk, readLines, rel, finding } from './util.mjs';

export function runMaaGates(cfg, root, map) {
  const out = [];
  const EXTS = ['.ts', '.tsx', '.js', '.jsx', '.sql'];
  // FIX: the gates previously walked only repoRoot, silently ignoring cfg.sourceGlobs.
  // Any source outside the Next.js app (the Python backend, the SQL migrations) was
  // therefore never scanned, and gates that depend on it could never pass.
  const globs = Array.isArray(cfg.sourceGlobs) && cfg.sourceGlobs.length ? cfg.sourceGlobs : ['.'];
  const seen = new Set();
  const src = [];
  for (const g of globs) {
    const dir = path.resolve(root, g);
    if (!fs.existsSync(dir)) continue;
    for (const f of walk(dir, EXTS)) if (!seen.has(f)) { seen.add(f); src.push(f); }
  }

  out.push(...g1_dataTruthfulness(cfg, root, src, map));
  out.push(...g2_chipVocabulary(cfg, root, src));
  out.push(...g3_clientTrustedIdentity(cfg, root, map));
  out.push(...g4_orchestrationBypass(cfg, root, map));
  out.push(...g5_thresholdCentralisation(cfg, root, src));
  out.push(...g6_brandBrainWrites(cfg, root, src));
  out.push(...g7_legacySchema(cfg, root, src));
  out.push(...g8_freshnessGuards(cfg, root, src));
  return out;
}

/* ---------------- G1: no fabricated numbers on screen ---------------- */
function g1_dataTruthfulness(cfg, root, src, map) {
  const out = [];
  const chips = cfg.disclosureChipStates;
  const pageFiles = src.filter((f) => f.endsWith('.tsx'));

  for (const f of pageFiles) {
    const r = rel(root, f);
    const lines = readLines(f);
    const whole = lines.join('\n');
    const isCritical = cfg.criticalScreens.some((s) => r.includes(s.replace(/^\//, '')));
    const hasChip = chips.some((c) => whole.includes(c));

    lines.forEach((ln, i) => {
      // FIX: tighter regex to reduce Tailwind false-positives:
      // - require the number to be preceded by JSX open (> or {) WITH optional whitespace
      // - exclude lines that are purely className/style attributes
      // - exclude Tailwind numeric class patterns like w-87, h-32, gap-4, p-8, z-50
      // - exclude lines containing only CSS-like numeric values

      // Skip lines that are clearly CSS/style-only
      if (/(className|style|strokeWidth|stroke-width|d=|viewBox|xmlns|transform|cx|cy|rx|ry|r=)\s*=/.test(ln)) return;
      // Skip lines that are Tailwind class strings (contain multiple class tokens)
      if (/["'`][a-z]+-\d+\s/.test(ln)) return;
      // Skip commented lines
      if (/^\s*(\/\/|\*|\/\*)/.test(ln)) return;
      // FIX: styling and markup lines are never governance thresholds.
      if (/className|classname|style=|rgba?\(|hsla?\(|#[0-9a-f]{3,8}\b/i.test(ln)) return;
      // FIX: CSS inside template literals ("@keyframes … { opacity: 0.35; }")
      // also matched the `:` assignment context. A CSS declaration is not a
      // governance threshold.
      if (/\b(opacity|transform|translate|scale|rotate|stroke[a-z-]*|fill[a-z-]*|flex[a-z-]*|top|right|bottom|left|width|height|margin|padding|gap|font[a-z-]*|line-height|letter-spacing|z-index|duration|delay|border[a-z-]*|inset|blur|filter|grid[a-z-]*)\s*:/i.test(ln)) return;
      // Skip import/export lines
      if (/^\s*(import|export)\s/.test(ln)) return;

      // Match: a plausible business metric rendered in JSX
      // Comma-formatted numbers like {1,234} or {AED 45,000} or {87%} or {4.2x}
      const commaNum = /[>{]\s*(?:AED\s*)?\d{1,3}(?:,\d{3})+(?:\.\d+)?\s*[%x]?\s*[<}]/.test(ln);
      // Percentage: {87%} but NOT inside a string like "w-87" or CSS like "opacity: 87%"
      const pctNum = /[>{]\s*\d{1,3}(?:\.\d+)?\s*%\s*[<}]/.test(ln) &&
                     !/(opacity|width|height|flex|gap|padding|margin|z-index)\s*:\s*\d/.test(ln);

      if (!commaNum && !pctNum) return;

      // FIX: also skip if the line contains a data binding variable reference
      // (e.g. {data.count} or {metric?.value} — these are live bindings, not literals)
      if (/\{[a-zA-Z_$][a-zA-Z0-9_$.?]*\s*(?:\+|-|\*|\/|&&|\|\|)/.test(ln)) return;
      if (/\{[a-zA-Z_$][a-zA-Z0-9_$.?\[\]]*\}/.test(ln) && !/\{\s*\d/.test(ln)) return;

      out.push(
        finding({
          severity: isCritical || !hasChip ? 'P0' : 'P1',
          phase: '11_maa_gates',
          gate: 'G1 data-truthfulness',
          title: 'Hardcoded plausible metric rendered without a disclosure chip',
          detail:
            `\`${r}:${i + 1}\` renders a specific, plausible-looking value with no traceable data binding and no disclosure chip in the file. ` +
            `The platform contract requires an em dash plus exactly one of: ${chips.join(' · ')}.` +
            (isCritical ? ' This is one of the frontend-complete / backend-unconnected Intelligence screens, so the risk of shipping fabricated data to a user is immediate.' : ''),
          file: r,
          line: i + 1,
          evidence: ln.trim().slice(0, 200),
          fix: `Replace the literal with a real binding, or render \`—\` plus the correct chip state for this screen's connection status.`,
        })
      );
    });
  }
  return out.slice(0, 200);
}

/* ---------------- G2: chip vocabulary is locked at 5 states ---------------- */
function g2_chipVocabulary(cfg, root, src) {
  const out = [];
  const allowed = new Set(cfg.disclosureChipStates);
  // FIX: also match chip={...} and chipState="..." patterns, not just chip= alone
  const chipLike = /(?:chip|badge|disclosure|chipState|chipLabel|status)\w*\s*[=:]\s*[`'"]([A-Z][A-Z ]{3,})[`'"]/g;
  for (const f of src.filter((x) => /\.(tsx?|jsx?)$/.test(x))) {
    const r = rel(root, f);
    const lines = readLines(f);
    lines.forEach((ln, i) => {
      let m;
      // Reset lastIndex between lines
      chipLike.lastIndex = 0;
      while ((m = chipLike.exec(ln))) {
        const candidate = m[1].trim();
        if (!allowed.has(candidate)) {
          out.push(
            finding({
              severity: 'P0',
              phase: '11_maa_gates',
              gate: 'G2 chip vocabulary',
              title: `Non-contract disclosure state "${candidate}"`,
              detail: 'The disclosure-chip vocabulary is fixed at exactly five states. A sixth wording breaks the data-truthfulness contract and silently reintroduces ambiguous UI.',
              file: r,
              line: i + 1,
              evidence: ln.trim().slice(0, 200),
              fix: `Map this to one of: ${cfg.disclosureChipStates.join(' · ')}, or remove it.`,
            })
          );
        }
      }
    });
  }
  return out;
}

/* ---------------- G3: never trust client-supplied identity ---------------- */
function g3_clientTrustedIdentity(cfg, root, map) {
  const out = [];
  const idFields = cfg.identityFields;

  for (const route of map.apiRoutes) {
    const abs = path.join(root, route.file);
    const lines = readLines(abs);
    const whole = lines.join('\n');

    // FIX: broaden session-check detection — include more auth patterns
    const hasSessionCheck = [
      'getUser(', 'auth.getUser', 'getSession(', 'verifyJWT', 'requireAuth',
      'createServerClient', 'currentUser(', 'validateSession', 'withAuth',
      'getServerSession', 'authMiddleware', 'protectedProcedure',
      'auth()', '.protect(', 'clerkClient',
    ].some((pat) => whole.includes(pat));

    lines.forEach((ln, i) => {
      // FIX: skip lines that are comments, type annotations, or import statements
      if (/^\s*(\/\/|\*|\/\*|import|export\s+type|interface|type\s+\w)/.test(ln)) return;

      const fromClient = idFields.some((fld) => {
        // Reading identity FROM client-controlled source
        const clientSources = [
          `body.${fld}`, `body['${fld}']`, `body["${fld}"]`,
          `params.${fld}`, `params['${fld}']`, `params["${fld}"]`,
          `query.${fld}`, `searchParams.get('${fld}')`, `searchParams.get("${fld}")`,
          `req.query.${fld}`, `req.body.${fld}`, `req.params.${fld}`,
          // destructured from body/query
        ];
        // Also catch: const { user_id } = body  or  const { userId } = req.query
        const destructurePattern = new RegExp(
          `(?:const|let|var)\\s*\\{[^}]*\\b${fld}\\b[^}]*\\}\\s*=\\s*(?:body|req\\.body|params|req\\.query|searchParams|query)`,
          'i'
        );
        return clientSources.some((s) => ln.includes(s)) || destructurePattern.test(ln);
      });

      if (!fromClient) return;

      out.push(
        finding({
          severity: 'P0',
          phase: '11_maa_gates',
          gate: 'G3 client-trusted identity',
          title: 'API route derives tenant/user identity from client-controlled input',
          detail:
            `\`${route.file}:${i + 1}\` reads an identity field from the request rather than the verified session` +
            (hasSessionCheck
              ? ', even though a session check is present in this file — verify the session result is actually used to scope the query below'
              : ' and this file contains no visible session verification pattern') +
            '. This is an auth-bypass / cross-tenant read primitive. This exact pattern has already been found and fixed twice in this codebase.',
          file: route.file,
          line: i + 1,
          evidence: ln.trim().slice(0, 200),
          fix: 'Derive identity exclusively from the server-verified session, then use it to scope every query. Never accept it as a parameter.',
        })
      );
    });
  }
  return out;
}

/* ---------------- G4: all model calls go through the orchestrator ---------------- */
function g4_orchestrationBypass(cfg, root, map) {
  const out = [];
  const isOrchestrator = (f) => cfg.orchestratorModulePatterns.some((p) => f.toLowerCase().includes(p));

  // FIX: also scan for OpenAI/Anthropic SDK calls that bypass NVIDIA orchestrator
  const bypassPatterns = [
    // NVIDIA direct
    { re: /integrate\.api\.nvidia\.com/, label: 'NVIDIA direct API call' },
    { re: /meta\/llama-3|nemotron|nvidia\/nemo/i, label: 'NVIDIA model string direct' },
    // Generic LLM SDKs that could bypass the orchestrator
    { re: /new OpenAI\(|openai\.chat\.completions\.create/i, label: 'OpenAI SDK direct call' },
    { re: /new Anthropic\(|anthropic\.messages\.create/i, label: 'Anthropic SDK direct call' },
    { re: /GoogleGenerativeAI|genai\.getGenerativeModel/i, label: 'Google AI direct call' },
    // Raw fetch to any known model endpoint
    { re: /fetch\([`'"]https:\/\/(?:api\.openai|api\.anthropic|generativelanguage\.googleapis)/i, label: 'Raw fetch to LLM endpoint' },
  ];

  for (const c of map.aiCallSites) {
    if (isOrchestrator(c.file)) continue;
    const filePath = path.join(root, c.file);
    const whole = readLines(filePath).join('\n');
    const skipsSkb = !/skb|validat|gate|kcs|nemotron/i.test(whole);
    const isTestFile = /\.(test|spec)\.[tj]sx?$/.test(c.file) || /(tests?|__tests__|e2e)\//.test(c.file);
    if (isTestFile) continue; // test mocks are expected to reference model strings directly

    out.push(
      finding({
        severity: skipsSkb ? 'P0' : 'P1',
        phase: '11_maa_gates',
        gate: 'G4 orchestration bypass',
        title: `Direct model invocation outside the orchestrator: ${c.file}`,
        detail:
          `\`${c.file}:${c.line}\` calls a model endpoint directly rather than routing through the 17-model orchestrator` +
          (skipsSkb
            ? ', and the file shows no reference to the SKB validation gate — so generation can reach a user without KCS/Nemotron scoring at all.'
            : '. The SKB gate is referenced nearby, but the bypass still breaks model-routing governance and cost attribution.'),
        file: c.file,
        line: c.line,
        evidence: c.snippet,
        fix: 'Route the call through the orchestrator module so the 3-phase SKB gate (Authority Validation → Constrained Generation → Decision Validation) always applies.',
      })
    );
  }

  // FIX: also scan ALL source files for bypass patterns, not just detected ai call sites
  const srcFiles = walk(root, ['.ts', '.tsx', '.js', '.jsx', '.mjs']);
  for (const f of srcFiles) {
    const r = rel(root, f);
    if (isOrchestrator(r)) continue;
    if (/\.(test|spec)\.[tj]sx?$/.test(r) || /(tests?|__tests__|e2e)\//.test(r)) continue;
    // Skip if already found in aiCallSites
    if (map.aiCallSites.some((c) => c.file === r)) continue;

    const lines = readLines(f);
    const whole0 = lines.join('\n');
    // FIX: a model NAME appearing in a file is data, not a call. Display labels,
    // routing maps, useState defaults and comments were all being reported — and
    // scored P0 whenever the file happened not to contain the word "nemotron".
    // Only a file that actually performs an outbound model call can bypass the
    // orchestrator, so require one before reporting anything from this sweep.
    const MAKES_CALL = /integrate\.api\.nvidia\.com|api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis|new OpenAI\(|openai\.chat\.completions\.create|anthropic\.messages\.create|getGenerativeModel/i;
    if (!MAKES_CALL.test(whole0)) continue;
    lines.forEach((ln, i) => {
      for (const { re, label } of bypassPatterns) {
        if (re.test(ln)) {
          const whole = lines.join('\n');
          const skipsSkb = !/skb|validat|gate|kcs|nemotron/i.test(whole);
          out.push(
            finding({
              severity: skipsSkb ? 'P0' : 'P1',
              phase: '11_maa_gates',
              gate: 'G4 orchestration bypass',
              title: `Direct model invocation (${label}) outside the orchestrator`,
              detail: `\`${r}:${i + 1}\` — ${label}. All model calls must route through the orchestrator and SKB gate.`,
              file: r,
              line: i + 1,
              evidence: ln.trim().slice(0, 200),
              fix: 'Route through the orchestrator module. The orchestrator handles model selection, SKB gate enforcement, and cost attribution.',
            })
          );
        }
      }
    });
  }

  return out;
}

/* ---------------- G5: thresholds defined once ---------------- */
function g5_thresholdCentralisation(cfg, root, src) {
  const out = [];
  const targets = {
    // FIX: a bare number matches Tailwind classes (`amber-500`), HTTP statuses,
    // opacity values and pixel sizes. "NeMo eligibility 500" was reported across
    // 122 locations, none of them a threshold. Require comparison/assignment context.
    'KCS floor 0.70': /[<>=:]\s*0\.7(0)?\b|\b0\.7(0)?\s*[<>=]/,
    'Nemotron floor 0.35': /[<>=:]\s*0\.35\b|\b0\.35\s*[<>=]/,
    'Drift ceiling 15%': /\bdrift\w*\s*[<>=!]{1,2}\s*15\b|\b15\s*\/\s*100\b/i,
    'Hot-lead 75': /\bscore\w*\s*[<>=]{1,2}\s*75\b/i,
    'Persona cap 5': /persona\w*\s*[<>=]{1,2}\s*5\b/i,
    'NeMo eligibility 500': /(?:example|sample|training|nemo|eligib)\w*\s*[<>=:]{1,3}\s*500\b|[<>=]\s*500\b/i,
  };
  const hits = {};
  for (const f of src.filter((x) => /\.(tsx?|jsx?)$/.test(x))) {
    const r = rel(root, f);
    // FIX: skip test files from threshold duplication check (test boundary values are expected)
    if (/\.(test|spec)\.[tj]sx?$/.test(r) || /(tests?|__tests__)\//.test(r)) continue;
    readLines(f).forEach((ln, i) => {
      // FIX: skip comment-only lines from duplication counting
      if (/^\s*(\/\/|\*|\/\*)/.test(ln)) return;
      // FIX: styling and markup lines are never governance thresholds.
      if (/className|classname|style=|rgba?\(|hsla?\(|#[0-9a-f]{3,8}\b/i.test(ln)) return;
      // FIX: CSS inside template literals ("@keyframes … { opacity: 0.35; }")
      // also matched the `:` assignment context. A CSS declaration is not a
      // governance threshold.
      if (/\b(opacity|transform|translate|scale|rotate|stroke[a-z-]*|fill[a-z-]*|flex[a-z-]*|top|right|bottom|left|width|height|margin|padding|gap|font[a-z-]*|line-height|letter-spacing|z-index|duration|delay|border[a-z-]*|inset|blur|filter|grid[a-z-]*)\s*:/i.test(ln)) return;
      for (const [name, re] of Object.entries(targets)) {
        if (re.test(ln)) (hits[name] ||= []).push({ file: r, line: i + 1, snippet: ln.trim().slice(0, 160) });
      }
    });
  }
  for (const [name, locs] of Object.entries(hits)) {
    const constFiles = locs.filter((l) => /const|config|threshold|schema|constants/i.test(l.file));
    if (locs.length > 1 && constFiles.length !== locs.length) {
      out.push(
        finding({
          severity: 'P1',
          phase: '11_maa_gates',
          gate: 'G5 threshold centralisation',
          title: `SKB threshold "${name}" is duplicated across ${locs.length} locations`,
          detail:
            'A governance threshold that exists in more than one place will eventually diverge, and a divergent gate is worse than no gate — it passes content that a reviewer believes was scored. Boundary tests should also exist at the exact values on either side.',
          file: locs[0].file,
          line: locs[0].line,
          evidence: locs.map((l) => `${l.file}:${l.line}`).join(', '),
          fix: 'Move to a single exported constants module and import everywhere. Add boundary tests at the value, value−ε and value+ε.',
        })
      );
    }
  }

  // Missing boundary tests
  const testText = src
    .filter((f) => /\.(test|spec)\./.test(f))
    .map((f) => readLines(f).join('\n'))
    .join('\n');
  const boundaries = [
    ['KCS', ['0.69', '0.70', '0.71']],
    ['Nemotron', ['0.34', '0.35', '0.36']],
    ['Composite bands', ['49', '50', '69', '70', '84', '85']],
    ['Drift', ['14', '15', '16']],
    ['Hot lead', ['74', '75']],
    ['Persona cap', ['5', '6']],
    ['NeMo eligibility', ['499', '500']],
  ];
  for (const [name, vals] of boundaries) {
    const missing = vals.filter((v) => !testText.includes(v));
    if (missing.length) {
      out.push(
        finding({
          severity: 'P1',
          phase: '11_maa_gates',
          gate: 'G5 boundary tests',
          title: `No boundary tests found for ${name}`,
          detail: `Values not present in any test file: ${missing.join(', ')}. Thresholds fail at their edges, not in the middle — an untested boundary is an untested gate.`,
          fix: `Add table-driven tests asserting behaviour at exactly ${vals.join(' / ')}.`,
        })
      );
    }
  }
  return out;
}

/* ---------------- G6: Brand Brain write path ---------------- */
function g6_brandBrainWrites(cfg, root, src) {
  const out = [];
  for (const f of src.filter((x) => /\.(tsx?|jsx?)$/.test(x))) {
    const r = rel(root, f);
    const lines = readLines(f);
    lines.forEach((ln, i) => {
      if (!/brand[_-]?(brain|dna)/i.test(ln)) return;
      if (!/(insert|update|upsert|delete|write|set)\b/i.test(ln)) return;
      // FIX: skip comment lines
      if (/^\s*(\/\/|\*|\/\*)/.test(ln)) return;
      // FIX: styling and markup lines are never governance thresholds.
      if (/className|classname|style=|rgba?\(|hsla?\(|#[0-9a-f]{3,8}\b/i.test(ln)) return;
      // FIX: CSS inside template literals ("@keyframes … { opacity: 0.35; }")
      // also matched the `:` assignment context. A CSS declaration is not a
      // governance threshold.
      if (/\b(opacity|transform|translate|scale|rotate|stroke[a-z-]*|fill[a-z-]*|flex[a-z-]*|top|right|bottom|left|width|height|margin|padding|gap|font[a-z-]*|line-height|letter-spacing|z-index|duration|delay|border[a-z-]*|inset|blur|filter|grid[a-z-]*)\s*:/i.test(ln)) return;
      const ctx = lines.slice(Math.max(0, i - 12), i + 12).join('\n');
      const scoped = /workspace_id|workspaceId|tenant_id|tenantId/.test(ctx);
      const validated = /zod|\.parse\(|safeParse|schema\./i.test(ctx);
      if (scoped && validated) return;
      out.push(
        finding({
          severity: 'P0',
          phase: '11_maa_gates',
          gate: 'G6 Brand Brain integrity',
          title: `Brand Brain write is ${!scoped ? 'not workspace-scoped' : ''}${!scoped && !validated ? ' and ' : ''}${!validated ? 'not schema-validated' : ''}`,
          detail:
            'The Brand Brain is injected into every AI call across the whole page surface. A single unvalidated or mis-scoped write corrupts every downstream generation for that workspace — and an unscoped write can corrupt another tenant entirely.',
          file: r,
          line: i + 1,
          evidence: ln.trim().slice(0, 200),
          fix: 'Wrap every Brand Brain mutation in a schema validation (zod) and an explicit workspace scope derived from the session. Add a write-path integration test asserting rejection of both violations.',
        })
      );
    });
  }
  return out;
}

/* ---------------- G7: known legacy schema defects ---------------- */
function g7_legacySchema(cfg, root, src) {
  const out = [];
  const sql = src.filter((f) => f.endsWith('.sql'));
  const allSql = sql.map((f) => ({ r: rel(root, f), lines: readLines(f) }));
  for (const table of cfg.legacySchemaDefects.pascalCaseTables) {
    for (const { r, lines } of allSql) {
      lines.forEach((ln, i) => {
        // FIX: skip comment lines in SQL
        if (/^\s*--/.test(ln)) return;
        // FIX: the bare word-match hit ordinary English inside seeded string
        // literals ("Competitors are the whole category…") and reported it as a
        // PascalCase table reference. Require an actual SQL identifier position.
        const ddl = new RegExp(
          `(?:from|join|into|update|table|references|truncate|alter|drop)\\s+(?:if\\s+not\\s+exists\\s+)?(?:"?public"?\\.)?"?${table}"?\\b`,
          'i'
        );
        if (ddl.test(ln) && !new RegExp(`\\b${table.toLowerCase()}\\b`).test(ln)) {
          out.push(
            finding({
              severity: 'P1',
              phase: '11_maa_gates',
              gate: 'G7 legacy schema drift',
              title: `PascalCase legacy table \`${table}\` still referenced`,
              detail: 'Postgres folds unquoted identifiers to lowercase, so PascalCase tables require quoting everywhere and break silently where quoting is inconsistent. This is a known open defect from the earlier 20-phase audit.',
              file: r,
              line: i + 1,
              evidence: ln.trim().slice(0, 200),
              fix: `Migrate to snake_case \`${table.toLowerCase()}\` with a compatibility view during cutover, then drop the view.`,
            })
          );
        }
      });
    }
  }
  const allSqlText = allSql.map((x) => x.lines.join('\n')).join('\n');
  for (const col of cfg.legacySchemaDefects.requiredColumns) {
    const [tbl, c] = col.split('.');
    if (!new RegExp(`${tbl}[\\s\\S]{0,4000}\\b${c}\\b`, 'i').test(allSqlText)) {
      out.push(
        finding({
          severity: 'P1',
          phase: '11_maa_gates',
          gate: 'G7 legacy schema drift',
          title: `Required column \`${col}\` not found in any migration`,
          detail: 'Known open defect from the earlier audit. Code paths that read this column will fail at runtime rather than at build time.',
          fix: `Add a migration creating \`${col}\` with an explicit default and backfill, plus a NOT NULL constraint once backfilled.`,
        })
      );
    }
  }
  return out;
}

/* ---------------- G8: freshness guards exist on read paths ---------------- */
function g8_freshnessGuards(cfg, root, src) {
  const out = [];
  // FIX: search only TypeScript/JS files, not SQL (SQL doesn't enforce freshness in app logic)
  const appText = src
    .filter((f) => /\.(tsx?|jsx?)$/.test(f))
    .map((f) => readLines(f).join('\n'))
    .join('\n');
  for (const [kind, days] of Object.entries(cfg.skbThresholds.freshnessDays)) {
    // FIX: look for the number in context of time/freshness/age checks, not bare number
    const contextual = new RegExp(`(?:fresh|stale|age|expir|days?|ttl)[^\\n]{0,80}\\b${days}\\b|\\b${days}\\b[^\\n]{0,80}(?:day|hour|fresh|stale|expir|age)`, 'i');
    if (!contextual.test(appText)) {
      out.push(
        finding({
          severity: 'P1',
          phase: '11_maa_gates',
          gate: 'G8 freshness enforcement',
          title: `No freshness guard found for ${kind} data (${days} days)`,
          detail: `The architecture states ${kind} data is only valid for ${days} days. If the boundary is not enforced on the read path, stale knowledge silently feeds live strategy generation and the SKB scores will look healthy while the underlying evidence is expired.`,
          fix: `Enforce the ${days}-day boundary at read time and surface expired knowledge as an Insufficient-Knowledge Path (IKP) result rather than degraded output.`,
        })
      );
    }
  }
  return out;
}
