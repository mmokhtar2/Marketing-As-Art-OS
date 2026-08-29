import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const STATE = {
  PASS: 'PASS',
  FAIL: 'FAIL',
  NOT_TESTED: 'NOT_TESTED',
  NOT_APPLICABLE: 'NOT_APPLICABLE',
};

export function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
  return p;
}

export function writeFileSafe(p, content) {
  ensureDir(path.dirname(p));
  fs.writeFileSync(p, content, 'utf8');
  return p;
}

export function hasTool(cmd) {
  try {
    execSync(process.platform === 'win32' ? `where ${cmd}` : `command -v ${cmd}`, {
      stdio: 'ignore',
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Run a command, never throw. Returns {ok, code, stdout, stderr, ms}.
 * Fail-open collection: a broken tool must not abort the pipeline.
 */
export function run(cmd, { cwd = process.cwd(), timeout = 15 * 60 * 1000 } = {}) {
  const started = Date.now();
  try {
    const stdout = execSync(cmd, {
      cwd,
      timeout,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 64 * 1024 * 1024,
      windowsHide: true,
    });
    return { ok: true, code: 0, stdout, stderr: '', ms: Date.now() - started };
  } catch (e) {
    return {
      ok: false,
      code: e.status ?? -1,
      stdout: e.stdout?.toString() ?? '',
      stderr: e.stderr?.toString() ?? String(e.message ?? e),
      ms: Date.now() - started,
    };
  }
}

const SKIP_DIRS = new Set([
  'node_modules', '.next', '.git', 'dist', 'build', 'coverage',
  '.turbo', '.vercel', 'audit', 'out', '.venv', '__pycache__',
  '_to_delete', 'FINAL UI Marketing as Art platform design',
  'final Marketing as Art platform design', 'design-export',
]);

export function walk(root, exts = null, acc = []) {
  let entries;
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return acc;
  }
  for (const e of entries) {
    if (e.name.startsWith('.') && e.name !== '.env.example') continue;
    const full = path.join(root, e.name);
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name)) continue;
      walk(full, exts, acc);
    } else if (!exts || exts.includes(path.extname(e.name))) {
      acc.push(full);
    }
  }
  return acc;
}

export function readLines(file) {
  try {
    return fs.readFileSync(file, 'utf8').split(/\r?\n/);
  } catch {
    return [];
  }
}

let counters = {};
export function resetIds() {
  counters = {};
}

/** Stable, sortable finding IDs: MAA-P0-001 */
export function makeId(severity) {
  counters[severity] = (counters[severity] ?? 0) + 1;
  return `MAA-${severity}-${String(counters[severity]).padStart(3, '0')}`;
}

export function finding({
  severity,
  phase,
  title,
  detail,
  file = null,
  line = null,
  evidence = null,
  fix = null,
  gate = null,
}) {
  return {
    id: makeId(severity),
    severity,
    phase,
    gate,
    title,
    detail,
    file,
    line,
    evidence,
    fix,
    status: 'OPEN',
  };
}

export function rel(root, p) {
  return path.relative(root, p).split(path.sep).join('/');
}

export function log(msg) {
  process.stdout.write(`${msg}\n`);
}
