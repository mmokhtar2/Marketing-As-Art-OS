'use client';

import { MAA_CONSTANTS } from '@/lib/supabase';
import { authedFetch } from '@/lib/api/authedFetch';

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
    let res: Response;
    try {
      res = await authedFetch(`${BACKEND}${path}`, init);
    } catch (err) {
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

    if (res.ok) return (await res.json()) as T;

    const body = (await res.json().catch(() => ({}))) as { detail?: string };
    const err = new BackendError(body.detail ?? `HTTP ${res.status}`, res.status);

    // A refusal is final; retrying it changes nothing.
    if (err.isClientError) throw err;

    lastErr = err;
    if (attempt < retries) await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
  }

  throw lastErr;
}

export function backendGet<T>(path: string, retries = 1): Promise<T> {
  return request<T>(path, { method: 'GET' }, retries);
}

export function backendPost<T>(path: string, body?: object, retries = 1): Promise<T> {
  return request<T>(
    path,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body ?? {}),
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
