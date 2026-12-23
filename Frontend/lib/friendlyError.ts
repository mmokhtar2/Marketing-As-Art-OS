/**
 * Shared "no user-visible errors" helpers for the engine pages.
 *
 * Users see either a sentence written for them (UserMessageError), a typed cause
 * with its next step and a support reference (CAUSE_MESSAGES), or FRIENDLY_MESSAGE.
 * Raw status text and JSON never reach the UI; technical detail goes to the console. Transient failures
 * (5xx, 408/425/429, timeouts, network drops, quality-gate 422s that the backend
 * marks retryable) are retried once silently before anything is shown.
 */

export const FRIENDLY_MESSAGE =
  "We couldn't finish that just now. This is usually temporary — please try again.";

/** An error whose message is written for the customer and may be shown as is. */
export class UserMessageError extends Error {}

/** Failure causes the backend names in `detail.error`, each with what happened and what to do next. */
export const CAUSE_MESSAGES: Record<string, string> = {
  provider_capacity: 'The AI providers are at capacity right now. Nothing was charged. Try again in a few minutes.',
  quota_exceeded: "You have used all of this month's runs for this feature on your plan. Nothing was charged.",
  atu_budget_exceeded: "Your monthly AI budget (ATU) is used up. Nothing was charged.",
  provider_timeout: 'The AI providers took too long to answer. Nothing was charged. Please try again.',
  quota_exhausted: "Today's AI provider quota is used up. Nothing was charged. Try again later.",
  input_too_long: 'One of your entries is too long, so nothing was run or charged. Shorten the brand name or other fields and try again.',
  vision_unavailable: 'The AI image readers did not answer this time. Nothing was charged. Generate your DNA now, or scan the file again later.',
  bad_output: 'The model returned an unusable answer, so nothing was saved or charged. Please run it again.',
};

export class FriendlyApiError extends Error {
  status: number;
  retryable: boolean;
  code?: string;
  ref?: string;
  constructor(status: number, retryable: boolean, technical: string, code?: string, ref?: string) {
    super(technical);
    this.name = 'FriendlyApiError';
    this.status = status;
    this.retryable = retryable;
    this.code = code;
    this.ref = ref;
  }
}

/** Build an error from a non-OK Response; the body goes to the console, never the UI. */
export async function errorFromResponse(res: Response, label = 'request'): Promise<FriendlyApiError> {
  let body: any = null;
  try { body = await res.json(); } catch { /* not JSON */ }
  const detail = body?.detail;
  const flagged = typeof detail === 'object' && detail !== null && detail.retry === true;
  // A provider_timeout already used the whole request window: retrying silently would double the wait.
  // vision_unavailable: the backend already tried every image provider.
  const retryable = !['provider_timeout', 'input_too_long', 'vision_unavailable'].includes(detail?.error) &&
    (flagged || res.status >= 500 || [408, 409, 422, 425, 429].includes(res.status));
  const technical = `${label} failed: ${res.status} ${typeof detail === 'string' ? detail : JSON.stringify(detail ?? '')}`;
  return new FriendlyApiError(res.status, retryable, technical, detail?.error, detail?.correlation_id);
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

/** The only source of the text a page renders for a failure. */
export function friendlyMessage(e: unknown, fallback = FRIENDLY_MESSAGE): string {
  if (e) console.error('[engine] failed:', (e as any)?.message ?? e);
  if (e instanceof UserMessageError) return e.message;
  if (!(e instanceof FriendlyApiError)) return fallback;
  const sentence = e.code && Object.hasOwn(CAUSE_MESSAGES, e.code) ? CAUSE_MESSAGES[e.code] : fallback;
  // The reference lets support find the server log line; it carries no technical detail.
  const ref = e.ref?.replace(/[^\w-]/g, '').slice(0, 24);
  return ref ? `${sentence} Reference: ${ref}` : sentence;
}

/**
 * A backend `detail` is shown only when it is one short plain sentence written for people.
 * Objects, JSON, stack traces, status lines and long provider dumps become `fallback`.
 */
export function friendlyDetail(detail: unknown, status?: number, fallback = FRIENDLY_MESSAGE): string {
  if (typeof detail === 'string') {
    const d = detail.trim();
    const technical = /[{}[\]]|traceback|exception|error code|\b(?:HTTP\s*)?[45]\d\d\b|<\/?\w+>|\bat \w+\.\w+\(|undefined|NaN|null/i.test(d);
    if (d && d.length <= 160 && !technical) return d;
  }
  if (status === 401 || status === 403) return 'You need to sign in again, or you do not have access to this. Please sign in and retry.';
  if (status === 429) return 'Too many requests just now. Please wait a minute and try again.';
  if (status && status >= 500) return FRIENDLY_MESSAGE;
  return fallback;
}
