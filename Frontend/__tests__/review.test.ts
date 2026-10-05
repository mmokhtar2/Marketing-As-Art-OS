import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ MAA_CONSTANTS: { BACKEND_URL: 'https://backend.invalid' }, supabase: {} }));
vi.mock('@/lib/api/authedFetch', () => ({ authedFetch: vi.fn() }));

import { afterOnboarding, isHeld, WAITING_PATH } from '@/lib/review';
import { waitedLabel } from '@/components/admin/ReviewQueue';

describe('review mode routing (T03)', () => {
  it('holds onboarding and pending accounts, not active ones', () => {
    expect(isHeld('onboarding')).toBe(true);
    expect(isHeld('pending_review')).toBe(true);
    expect(isHeld('active')).toBe(false);
    expect(isHeld(null)).toBe(false);
  });

  it('after the connection step, only an active account goes on to build its workspace', () => {
    expect(afterOnboarding('active')).toBe('/initialize');
    expect(afterOnboarding('pending_review')).toBe(WAITING_PATH);
    // The server could not report a state: the waiting screen reads it again.
    expect(afterOnboarding(null)).toBe(WAITING_PATH);
    expect(afterOnboarding(undefined)).toBe(WAITING_PATH);
  });

  it('shows a missing wait time as not available, never as zero', () => {
    expect(waitedLabel(null)).toBe('not available');
    expect(waitedLabel(0.4)).toBe('under 1 hour');
    expect(waitedLabel(13.7)).toBe('13 h');
    expect(waitedLabel(50)).toBe('2 d 2 h');
  });
});
