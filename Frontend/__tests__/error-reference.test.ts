import { describe, expect, it, vi } from 'vitest';
import { FRIENDLY_MESSAGE, FriendlyApiError, friendlyMessage } from '@/lib/friendlyError';

describe('error reference', () => {
  it('shows the server reference, and never the technical text', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const out = friendlyMessage(new FriendlyApiError(502, true, 'stack trace here', 'unknown_cause', 'ab12<cd'));
    expect(out).toBe(`${FRIENDLY_MESSAGE} Reference: ab12cd`);
  });
});
