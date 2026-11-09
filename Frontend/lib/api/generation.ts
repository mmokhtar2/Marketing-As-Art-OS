/**
 * Shared helpers for AI-generation screens (Round 2 remediation, Part C4).
 *
 * WHY THIS EXISTS: the backend's generation_gateway (Backend/app/services/
 * generation_gateway.py) never fabricates a result. When every provider
 * candidate fails it reports an honest failure, but it does so in TWO
 * different shapes depending on the endpoint:
 *
 *   1. A non-2xx response whose body is `{ detail: { message, disclosure:
 *      "NOT COMPUTED", correlation_id } }` (FastAPI's HTTPException(detail=...)
 *      wrapping) -- e.g. /api/sentiment/score, /api/automation/sequence/create.
 *   2. An HTTP 200 OK whose body is `{ success: false, disclosure: "NOT
 *      COMPUTED", ... }` -- e.g. /api/market-opportunity/analyze and
 *      /api/market-opportunity/simulate, which return structurally-valid
 *      "nothing happened" payloads rather than raising.
 *
 * A caller that only checks `!res.ok` silently swallows shape (2): the UI
 * then renders a blank/empty result instead of an honest failure, and a
 * caller that does `new Error(detail)` on shape (1) stringifies an object
 * ("[object Object]") instead of showing the real message. Every
 * generation screen should route its error handling through these helpers
 * so both shapes are always treated the same way: a clear, honest "generation
 * failed, try again" message -- never a blank result, a crash, or an
 * unhandled rejection.
 */

/** User-facing message for an honest backend failure (never fabricated). */
export const GENERATION_FAILED_MESSAGE =
  'Generation failed — no AI provider returned a usable result. Please try again.';

/**
 * True when a parsed JSON body (from either a success or error response)
 * is the backend's honest "nothing was computed" shape.
 */
export function isNotComputedBody(body: unknown): boolean {
  if (!body || typeof body !== 'object') return false;
  const b = body as Record<string, unknown>;
  if (typeof b.disclosure === 'string' && b.disclosure.toUpperCase().includes('NOT COMPUTED')) return true;
  if (b.success === false && 'disclosure' in b) return true;
  return false;
}

/**
 * Extracts a human-readable message from a backend error body, handling
 * both the string-detail shape (`{ detail: "..." }`) and the structured
 * shape (`{ detail: { message, disclosure, correlation_id } }`), plus the
 * 200-OK `{ success: false, disclosure }` shape. Falls back to `fallback`
 * (e.g. `Error ${res.status}`) when nothing usable is found.
 */
export function extractErrorMessage(body: unknown, fallback: string): string {
  if (body && typeof body === 'object') {
    const b = body as Record<string, unknown>;
    const detail = b.detail;

    if (detail && typeof detail === 'object' && !Array.isArray(detail)) {
      const d = detail as Record<string, unknown>;
      // Different endpoints name the human-readable field differently
      // (`message` for gateway failures, `error` for governance/validation
      // refusals such as /api/strategy/generate's 422) — check both rather
      // than falling through to a generic "Error 422".
      const text = (typeof d.message === 'string' && d.message.trim()) ? d.message
        : (typeof d.error === 'string' && d.error.trim()) ? d.error
        : null;
      if (text) {
        const ref = typeof d.correlation_id === 'string' ? ` (ref ${d.correlation_id})` : '';
        return `${text}${ref}`;
      }
      if (isNotComputedBody(d)) return GENERATION_FAILED_MESSAGE;
    }

    if (typeof detail === 'string' && detail.trim()) return detail;

    if (Array.isArray(detail)) {
      // FastAPI 422 validation-error shape: [{ loc, msg }, ...]
      const joined = detail
        .map((x) => (x && typeof x === 'object' ? `${((x as any).loc || []).join('.')}: ${(x as any).msg}` : String(x)))
        .filter(Boolean)
        .join('; ');
      if (joined) return joined;
    }

    if (typeof b.message === 'string' && b.message.trim()) return b.message;
    if (typeof b.error === 'string' && b.error.trim()) return b.error;
    if (isNotComputedBody(b)) return GENERATION_FAILED_MESSAGE;
  }
  return fallback;
}

/** True for both DOMException- and Error-flavoured AbortErrors across runtimes. */
export function isAbortError(err: unknown): boolean {
  if (typeof DOMException !== 'undefined' && err instanceof DOMException && err.name === 'AbortError') return true;
  return err instanceof Error && err.name === 'AbortError';
}

/**
 * Framework-agnostic guard for a single generation action: prevents a
 * double-submit (a second `start()` call while one is already in flight
 * returns `null` instead of a fresh signal) and aborts any previous
 * in-flight request when a new one legitimately starts. Kept independent
 * of React so it is unit-testable without a DOM/renderer, and so pages with
 * several independent generation actions (score, analyze, forward, ...)
 * can each own one instance.
 */
export class GenerationGuard {
  private controller: AbortController | null = null;
  private inFlight = false;

  get isInFlight(): boolean {
    return this.inFlight;
  }

  /**
   * Begins a new generation attempt. Returns the AbortSignal to pass to
   * `fetch`, or `null` if a generation is already running (the caller
   * should then do nothing — this IS the double-submit guard).
   */
  start(): AbortSignal | null {
    if (this.inFlight) return null;
    this.inFlight = true;
    this.controller = new AbortController();
    return this.controller.signal;
  }

  /** Marks the current attempt as finished (success or failure). */
  finish(): void {
    this.inFlight = false;
  }

  /** Aborts the in-flight request, if any, and clears the in-flight flag. */
  cancel(): void {
    this.controller?.abort();
    this.inFlight = false;
  }
}
