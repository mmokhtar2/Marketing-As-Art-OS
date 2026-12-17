import { describe, expect, it } from 'vitest';
import { afterConfirm } from '@/lib/auth/safeRedirect';

describe('afterConfirm', () => {
  const origin = 'https://www.biaaai.com';
  it('goes to the page signup asked for, not to the callback', () => {
    expect(afterConfirm(`${origin}/auth/callback?next=/plan-selection`, origin)).toBe('/plan-selection');
  });
  it('never leaves the site', () => {
    expect(afterConfirm(`${origin}/auth/callback?next=//evil.example`, origin)).toBe('/dashboard');
    expect(afterConfirm('https://evil.example/x', origin)).toBe('/dashboard');
  });
});
