/**
 * Shared "no user-visible errors" helpers for the engine pages.
 *
 * Users only ever see FRIENDLY_MESSAGE (plain sentence, no status codes, JSON or
 * correlation ids). Technical detail goes to the console only. Transient failures
 * (5xx, 408/425/429, timeouts, network drops, quality-gate 422s that the backend
 * marks retryable) are retried once silently before anything is shown.
 */

export const FRIENDLY_MESSAGE =
  "We couldn't finish that just now. This is usually temporary — please try again.";

export class FriendlyApiError extends Error {
  status: number;
  retryable: boolean;
  constructor(status: number, retryable: boolean, technical: string) {
    super(technical);
    this.name = 'FriendlyApiError';
    this.status = status;
    this.retryable = retryable;
  }
}

/** Build an error from a non-OK Response; the body goes to the console, never the UI. */
export async function errorFromResponse(res: Response, label = 'request'): Promise<FriendlyApiError> {
  let body: any = null;
  try { body = await res.json(); } catch { /* not JSON */ }
  const detail = body?.detail;
  const flagged = typeof detail === 'object' && detail !== null && detail.retry === true;
  const retryable = flagged || res.status >= 500 || [408, 409, 422, 425, 429].includes(res.status);
  const technical = `${label} failed: ${res.status} ${typeof detail === 'string' ? detail : JSON.stringify(detail ?? '')}`;
  return new FriendlyApiError(res.status, retryable, technical);
}

export function isTransient(e: unknown): boolean {
  if (e instanceof FriendlyApiError) return e.retryable;
  // Timeouts (AbortError), network drops (TypeError) and anything unknown are worth one more try.
  return true;
}

/** Run fn; on a transient failure wait briefly and run it once more. Logs technical detail only. */
export async function withSilentRetry<T>(fn: () => Promise<T>, delayMs = 1200): Promise<T> {
  try {
    return await fn();
  } catch (first) {
    console.warn('[engine] first attempt failed, retrying once:', (first as any)?.message ?? first);
    if (!isTransient(first)) throw first;
    await new Promise(r => setTimeout(r, delayMs));
    return fn();
  }
}

/** The only string a page should ever render for a failure. */
export function friendlyMessage(e: unknown, fallback = FRIENDLY_MESSAGE): string {
  if (e) console.error('[engine] failed:', (e as any)?.message ?? e);
  return fallback;
}
