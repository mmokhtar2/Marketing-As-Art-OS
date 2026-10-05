/**
 * T10: lint is a blocking CI step. `npm run lint` exits 0 today (0 errors),
 * so the lint step must fail the build again the moment an error appears:
 * no `continue-on-error` on it.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const CI = path.resolve(__dirname, '../../.github/workflows/ci.yml');

/** The YAML block of the step whose `name:` is `Lint`, up to the next step. */
function lintStep(yaml: string): string {
  const lines = yaml.split(/\r?\n/);
  const start = lines.findIndex((l) => /^\s*- name:\s*Lint\s*$/.test(l));
  if (start < 0) return '';
  const indent = lines[start].indexOf('-');
  const out = [lines[start]];
  for (const l of lines.slice(start + 1)) {
    if (l.trim() && l.indexOf('-') === indent && /^\s*- /.test(l)) break;
    out.push(l);
  }
  return out.join('\n');
}

describe('CI lint step', () => {
  const step = lintStep(fs.readFileSync(CI, 'utf8'));

  it('exists and runs npm run lint', () => {
    expect(step).toMatch(/run:\s*npm run lint/);
  });

  it('is blocking: no continue-on-error', () => {
    expect(step).not.toMatch(/continue-on-error/);
  });
});
