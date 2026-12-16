// Missing figures get a friendly empty state: no "NOT ..." or "NO DATA" wording in anything a visitor reads.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const BANNED = /\bnot (reported|computed|connected)\b|\bno data\b/i;
const sources = (dir: string): string[] =>
  (fs.readdirSync(path.join(ROOT, dir), { recursive: true }) as string[])
    .filter((f) => /\.tsx$/.test(f)).map((f) => path.join(dir, f));

/** The source with comments removed: what is left can reach the screen. */
const code = (file: string) =>
  fs.readFileSync(path.join(ROOT, file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');

describe('visible wording', () => {
  it('has no NOT / NO DATA wording', () => {
    const found = [...sources('app'), ...sources('components')]
      .filter((f) => !f.includes('design-system'))
      .flatMap((f) => code(f).split('\n').filter((line) => BANNED.test(line)).map((line) => `${f}: ${line.trim()}`));
    expect(found).toEqual([]);
  });
});
