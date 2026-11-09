/**
 * Round 2 remediation, Part C4 — frontend generation-screen hardening.
 *
 * Covers the shared primitives every AI-generation page (Brand DNA, SWOT,
 * Audience/Intelligence, Strategy, Content Generator, Market Opportunity,
 * Sentiment, Automation) now routes through: honest-failure detection for
 * both backend error shapes, and the double-submit / abort guard.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  isNotComputedBody,
  extractErrorMessage,
  isAbortError,
  GenerationGuard,
  GENERATION_FAILED_MESSAGE,
} from '@/lib/api/generation';

describe('isNotComputedBody', () => {
  it('recognises the HTTP-200 success:false shape (e.g. /api/market-opportunity/analyze)', () => {
    expect(isNotComputedBody({ success: false, record_id: null, disclosure: 'NOT COMPUTED' })).toBe(true);
  });

  it('recognises a bare disclosure field regardless of casing', () => {
    expect(isNotComputedBody({ disclosure: 'not computed — pipeline unavailable' })).toBe(true);
  });

  it('does not flag a normal successful payload', () => {
    expect(isNotComputedBody({ success: true, strategy: { strategy_title: 'x' } })).toBe(false);
  });

  it('does not flag success:false without any disclosure field', () => {
    expect(isNotComputedBody({ success: false })).toBe(false);
  });

  it('handles non-object input without throwing', () => {
    expect(isNotComputedBody(null)).toBe(false);
    expect(isNotComputedBody(undefined)).toBe(false);
    expect(isNotComputedBody('NOT COMPUTED')).toBe(false);
    expect(isNotComputedBody(42)).toBe(false);
  });
});

describe('extractErrorMessage', () => {
  it('reads the structured detail shape used by sentiment/automation (HTTPException(detail={message, disclosure, correlation_id}))', () => {
    const body = {
      detail: {
        message: 'Sentiment analysis could not be generated — no provider returned a usable result.',
        disclosure: 'NOT COMPUTED',
        correlation_id: 'abc123',
      },
    };
    expect(extractErrorMessage(body, 'fallback')).toBe(
      'Sentiment analysis could not be generated — no provider returned a usable result. (ref abc123)',
    );
  });

  it('never stringifies the detail object as "[object Object]"', () => {
    const body = { detail: { message: 'x', disclosure: 'NOT COMPUTED' } };
    expect(extractErrorMessage(body, 'fallback')).not.toContain('[object Object]');
  });

  it('reads a plain string detail (FastAPI HTTPException(detail="..."))', () => {
    expect(extractErrorMessage({ detail: 'Brand not found' }, 'fallback')).toBe('Brand not found');
  });

  it('reads the "error" field used by /api/strategy/generate\'s 422 validation refusal', () => {
    const body = {
      detail: {
        error: 'Strategy did not pass validation and was not returned.',
        validation: 'blocked',
        reason: 'hard_gate_failure',
      },
    };
    expect(extractErrorMessage(body, 'fallback')).toBe(
      'Strategy did not pass validation and was not returned.',
    );
  });

  it('reads FastAPI 422 validation-error array details', () => {
    const body = { detail: [{ loc: ['body', 'brand_name'], msg: 'field required' }] };
    expect(extractErrorMessage(body, 'fallback')).toBe('body.brand_name: field required');
  });

  it('falls back to the honest message for a structured detail with only a disclosure', () => {
    const body = { detail: { disclosure: 'NOT COMPUTED' } };
    expect(extractErrorMessage(body, 'fallback')).toBe(GENERATION_FAILED_MESSAGE);
  });

  it('falls back to the honest message for the 200-OK success:false shape', () => {
    const body = { success: false, disclosure: 'NOT COMPUTED' };
    expect(extractErrorMessage(body, 'fallback')).toBe(GENERATION_FAILED_MESSAGE);
  });

  it('uses the given fallback when the body has nothing usable', () => {
    expect(extractErrorMessage({}, 'Error 500')).toBe('Error 500');
    expect(extractErrorMessage(null, 'Error 500')).toBe('Error 500');
  });
});

describe('isAbortError', () => {
  it('recognises a DOMException AbortError (the shape fetch() rejects with)', () => {
    expect(isAbortError(new DOMException('aborted', 'AbortError'))).toBe(true);
  });

  it('recognises an Error named AbortError', () => {
    const err = new Error('aborted');
    err.name = 'AbortError';
    expect(isAbortError(err)).toBe(true);
  });

  it('rejects an unrelated error', () => {
    expect(isAbortError(new Error('network down'))).toBe(false);
    expect(isAbortError('aborted')).toBe(false);
  });
});

describe('GenerationGuard', () => {
  it('gives a signal on the first start() and is in flight', () => {
    const guard = new GenerationGuard();
    const signal = guard.start();
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(guard.isInFlight).toBe(true);
  });

  it('refuses a second start() while the first is in flight — the double-submit guard', () => {
    const guard = new GenerationGuard();
    const first = guard.start();
    const second = guard.start();
    expect(first).not.toBeNull();
    expect(second).toBeNull();
  });

  it('allows a new start() after finish()', () => {
    const guard = new GenerationGuard();
    guard.start();
    guard.finish();
    expect(guard.isInFlight).toBe(false);
    expect(guard.start()).not.toBeNull();
  });

  it('cancel() aborts the in-flight signal and clears the in-flight flag', () => {
    const guard = new GenerationGuard();
    const signal = guard.start()!;
    const onAbort = vi.fn();
    signal.addEventListener('abort', onAbort);
    guard.cancel();
    expect(onAbort).toHaveBeenCalledTimes(1);
    expect(guard.isInFlight).toBe(false);
  });

  it('a fresh start() after cancel() returns a new, non-aborted signal', () => {
    const guard = new GenerationGuard();
    guard.start();
    guard.cancel();
    const signal = guard.start();
    expect(signal).not.toBeNull();
    expect(signal!.aborted).toBe(false);
  });
});
