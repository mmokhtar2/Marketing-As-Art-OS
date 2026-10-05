/**
 * T01 — the `next` redirect sanitiser shared by /auth/confirm and
 * /auth/callback. The open-redirect cases here (`https://evil.example`,
 * `//evil.example`) are exactly what the task's validation check requires.
 */
import { describe, it, expect } from 'vitest';
import { sanitizeNextPath, DEFAULT_REDIRECT } from '@/lib/auth/safeRedirect';

const ORIGIN = 'https://www.marketingasart.art';

describe('sanitizeNextPath', () => {
  it('keeps a plain relative path', () => {
    expect(sanitizeNextPath('/plan-selection', ORIGIN)).toBe('/plan-selection');
  });

  it('keeps a relative path with a query string and hash', () => {
    expect(sanitizeNextPath('/brand-dna?step=2#top', ORIGIN)).toBe('/brand-dna?step=2#top');
  });

  it('falls back to the default when next is missing', () => {
    expect(sanitizeNextPath(null, ORIGIN)).toBe(DEFAULT_REDIRECT);
    expect(sanitizeNextPath(undefined, ORIGIN)).toBe(DEFAULT_REDIRECT);
    expect(sanitizeNextPath('', ORIGIN)).toBe(DEFAULT_REDIRECT);
  });

  it('replaces a different-origin absolute URL with the default path', () => {
    expect(sanitizeNextPath('https://evil.example', ORIGIN)).toBe(DEFAULT_REDIRECT);
    expect(sanitizeNextPath('https://evil.example/dashboard', ORIGIN)).toBe(DEFAULT_REDIRECT);
  });

  it('replaces a protocol-relative URL with the default path', () => {
    expect(sanitizeNextPath('//evil.example', ORIGIN)).toBe(DEFAULT_REDIRECT);
    expect(sanitizeNextPath('//evil.example/dashboard', ORIGIN)).toBe(DEFAULT_REDIRECT);
  });

  it('replaces a backslash-variant protocol-relative URL with the default path', () => {
    expect(sanitizeNextPath('/\\evil.example', ORIGIN)).toBe(DEFAULT_REDIRECT);
  });

  it('reduces a same-origin absolute URL (as Supabase\'s {{ .RedirectTo }} sends it) to its path', () => {
    expect(sanitizeNextPath(`${ORIGIN}/plan-selection`, ORIGIN)).toBe('/plan-selection');
  });

  it('falls back on unparseable input', () => {
    expect(sanitizeNextPath('http://[::1', ORIGIN)).toBe(DEFAULT_REDIRECT);
  });

  it('honours a caller-supplied fallback', () => {
    expect(sanitizeNextPath('https://evil.example', ORIGIN, '/login')).toBe('/login');
  });
});
