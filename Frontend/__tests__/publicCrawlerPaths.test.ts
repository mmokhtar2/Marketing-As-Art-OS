/**
 * Defect D-robots-sitemap-login-page: a signed-out request for /robots.txt or
 * /sitemap.xml was redirected to /login, so crawlers and platform reviewers
 * received the sign-in page. Both paths must be in the middleware's exact
 * public list. Read from source, like ciLint.test.ts: middleware.ts cannot be
 * imported here without the Next.js server runtime.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const SRC = fs.readFileSync(path.resolve(__dirname, '../middleware.ts'), 'utf8');

/** The entries of the EXACT_PUBLIC_PATHS array literal. */
function exactPublicPaths(src: string): string[] {
  const m = src.match(/const EXACT_PUBLIC_PATHS = \[([\s\S]*?)\n\];/);
  if (!m) return [];
  return [...m[1].matchAll(/^\s*'([^']+)',/gm)].map((x) => x[1]);
}

describe('middleware public paths', () => {
  const paths = exactPublicPaths(SRC);

  it('finds the exact public list', () => {
    expect(paths).toContain('/');
  });

  it.each(['/robots.txt', '/sitemap.xml'])('%s is public for signed-out crawlers', (p) => {
    expect(paths).toContain(p);
  });

  it('still keeps product routes out of the public list', () => {
    for (const p of ['/dashboard', '/admin', '/war-room', '/settings']) {
      expect(paths).not.toContain(p);
    }
  });
});
