import { describe, it, expect } from 'vitest';
import { classifyConfirmError, FAILURE_MESSAGES } from '@/lib/auth/confirmReason';

describe('classifyConfirmError', () => {
  it('classifies an expired-token error by code', () => {
    expect(classifyConfirmError('otp_expired', 'Token has expired or is invalid')).toBe('expired');
  });

  it('classifies an "already confirmed" message as already_used even without a matching code', () => {
    expect(classifyConfirmError(undefined, 'Email link is already confirmed')).toBe('already_used');
  });

  it('classifies a consumed-token message as already_used', () => {
    expect(classifyConfirmError(null, 'This token has already been consumed')).toBe('already_used');
  });

  it('falls back to invalid for an unrecognised error', () => {
    expect(classifyConfirmError('validation_failed', 'Malformed request')).toBe('invalid');
  });

  it('falls back to invalid when there is no code or message at all', () => {
    expect(classifyConfirmError(null, null)).toBe('invalid');
  });
});

describe('FAILURE_MESSAGES', () => {
  it('gives every reason its own distinct, non-empty message', () => {
    const values = Object.values(FAILURE_MESSAGES);
    expect(new Set(values).size).toBe(values.length);
    for (const message of values) {
      expect(message.length).toBeGreaterThan(10);
    }
  });
});
