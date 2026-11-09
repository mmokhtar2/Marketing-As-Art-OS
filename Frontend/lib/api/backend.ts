'use client';

import { MAA_CONSTANTS } from '@/lib/supabase';
import { authedFetch } from '@/lib/api/authedFetch';
import { isNotComputedBody, extractErrorMessage, GENERATION_FAILED_MESSAGE } from '@/lib/api/generation';

/**
 * Typed backend calls for MAA screens.
 *
 * WHY THIS EXISTS: `apiFetch` was defined inline inside individual page files
 * (see app/(dashboard)/intelligence/page.tsx), so every screen that needed a
 * backend call re-declared the same retry/auth/error logic. That is the same
 * duplication the shared-component rule exists to prevent, one layer down.
 * Screens import from here instead.
 *
 * Retry policy is deliberate: a 4xx is a request the backend has already
 * judged — repeating it verbatim cannot change the answer and only burns the
 * user's time. Only network failures and 5xx (a genuinely transient server or
 * upstream-model condition) are retried.
 */

const BACKEND = MAA_CONSTANTS.BACKEND_URL;

export class BackendError extends Error {
  /** HTTP status, or 0 when the request never reached the server. */
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'BackendError';
    this.status = status;
  }

  /** True when the server was reached and explicitly refused the request. */
  get isClientError(): boolean {
    return this.status >= 400 && this.status < 500;
  }

  /** True when the backend is up but the underlying capability is unavailable. */
  get isUnavailable(): boolean {
    return this.status === 503;
  }
}

async function request<T>(path: string, init: RequestInit, retries: number): Promise<T> {
  let lastErr: BackendError = new BackendError('Request never completed', 0);

  for (let attempt = 0; attempt <= retries; attempt++) {
    // An externally-aborted signal (the caller cancelled, or a newer request
    // superseded this one) ends the retry loop instead of being swallowed
    // and retried — Part C4, cancel support.
    if (init.signal?.aborted) {
      const abortErr = new Error('Aborted');
      abortErr.name = 'AbortError';
      throw abortErr;
    }

    let res: Response;
    try {
      res = await authedFetch(`${BACKEND}${path}`, init);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') throw err;
      // Network-level failure — the request never reached the server.
      lastErr = new BackendError(
        err instanceof Error ? err.message : 'Network request failed',
        0,
      );
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
        continue;
      }
      throw lastErr;
    }

    const body = await res.json().catch(() => ({}));

    // Honest-failure contract (Part C4): some generation endpoints answer
    // HTTP 200 with an explicit `{ success: false, disclosure: "NOT COMPUTED" }`
    // body rather than raising. Treat that the same as a server error so
    // callers never render it as a successful, merely-empty result.
    if (res.ok && !isNotComputedBody(body)) return body as T;

    const message = res.ok
      ? extractErrorMessage(body, GENERATION_FAILED_MESSAGE)
      : extractErrorMessage(body, `HTTP ${res.status}`);
    const err = new BackendError(message, res.ok ? 200 : res.status);

    // A client refusal (4xx) or an honest "not computed" 200 is final;
    // retrying verbatim cannot change the answer.
    if (err.isClientError || res.ok) throw err;

    lastErr = err;
    if (attempt < retries) await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
  }

  throw lastErr;
}

export function backendGet<T>(path: string, retries = 1, signal?: AbortSignal): Promise<T> {
  return request<T>(path, { method: 'GET', signal }, retries);
}

export function backendPost<T>(path: string, body?: object, retries = 1, signal?: AbortSignal): Promise<T> {
  return request<T>(
    path,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body ?? {}),
      signal,
    },
    retries,
  );
}

/**
 * Human-readable reason a panel has no data.
 *
 * Screens use this instead of printing a raw error string, so that "the
 * capability does not exist yet" and "the request failed" stay visibly
 * different states — collapsing them would let an outage read as an
 * architectural gap, or worse, as an empty-but-successful result.
 */
export function describeBackendError(err: unknown): string {
  if (err instanceof BackendError) {
    if (err.status === 0) return 'Could not reach the backend.';
    if (err.status === 401) return 'Session expired — sign in again to load this.';
    if (err.isUnavailable) return err.message;
    return err.message;
  }
  return err instanceof Error ? err.message : 'Unknown error.';
}
