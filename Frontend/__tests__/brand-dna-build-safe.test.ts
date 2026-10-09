/**
 * T37 — app/brand-dna/page.tsx must not construct its own Supabase client
 * at module scope.
 *
 * Before the fix, the page called
 *   createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
 * directly at module scope, with non-null assertions and no fallback. So
 * simply *importing/evaluating* the module with those two env vars unset
 * threw `Error: supabaseUrl is required.` at module evaluation — exactly
 * what `next build` hit prerendering/exporting `/brand-dna` with no
 * .env.local set (see docs/tracker/founder-inputs/defects/D-build-brand-dna.md).
 * Every other route imports the shared, fallback-aware `supabase` client
 * from lib/supabase.ts instead, so only this one route failed the build.
 *
 * This test reproduces the defect at the unit level (no full `next build`
 * needed): it deletes both env vars and imports the page module, which must
 * not throw. It fails on the pre-fix code and passes once the page imports
 * the shared client instead of building its own.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

describe('/brand-dna — module evaluation does not require Supabase env vars', () => {
  const ORIGINAL_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const ORIGINAL_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  });

  afterEach(() => {
    if (ORIGINAL_URL !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = ORIGINAL_URL;
    else delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (ORIGINAL_KEY !== undefined) process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = ORIGINAL_KEY;
    else delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  });

  it('imports without throwing when NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY are unset', async () => {
    let caught: unknown;
    try {
      await import('@/app/brand-dna/page');
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeUndefined();
  }, 15000);

  it('does not build its own Supabase client — it imports the shared one from lib/supabase', () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, '../app/brand-dna/page.tsx'),
      'utf8',
    );
    expect(src).not.toMatch(/from ['"]@supabase\/ssr['"]/);
    expect(src).toMatch(/import\s*\{\s*supabase\s*\}\s*from\s*['"]@\/lib\/supabase['"]/);
  });
});
