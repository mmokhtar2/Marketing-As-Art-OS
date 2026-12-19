import { supabase } from '@/lib/supabase';

/**
 * Authenticated backend calls.
 *
 * WHY THIS EXISTS (pre-launch security fix):
 * A pre-launch audit found 45 of the backend's 122 endpoints had no
 * `Depends(get_current_user)` — including every AI-compute route and the
 * OpenAI-compatible Neural OS API. Production returned HTTP 422 (body
 * validation) rather than 401 for an unauthenticated request, meaning anyone
 * on the internet could invoke them and consume the account's model budget,
 * with plan-tier gating [F99] bypassed entirely.
 *
 * The backend now requires a verified Supabase bearer token on those routes.
 * Every frontend call to them must therefore send one. Auth headers were
 * previously applied ad-hoc in a handful of files and omitted in most, so
 * this module is the single place that logic lives.
 *
 * `getAuthHeaders()` returns {} when there is no session rather than throwing,
 * so a caller on a public screen degrades to the backend's own 401 handling
 * instead of crashing the render.
 */
export async function getAuthHeaders(): Promise<Record<string, string>> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

/** Waits between attempts while a sleeping or briefly overloaded backend comes back. */
export const RETRY_DELAYS_MS = [2000, 5000, 10000];

/** Reads are repeated on a network error or 502/503/504. Writes never are: they can charge. */
export async function fetchReadWithRetry(input: string, init: RequestInit): Promise<Response> {
  const isRead = (init.method ?? 'GET').toUpperCase() === 'GET';
  for (let attempt = 0; ; attempt++) {
    const last = !isRead || attempt >= RETRY_DELAYS_MS.length || init.signal?.aborted;
    try {
      const res = await fetch(input, init);
      if (last || ![502, 503, 504].includes(res.status)) return res;
    } catch (err) {
      if (last) throw err;
    }
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[attempt]));
  }
}

/**
 * fetch() with the caller's Supabase bearer token attached.
 *
 * When the server refuses a call for a PLAN reason (402 limit / expired early
 * access, 403 not in plan, 429 rate limit) this raises a window event carrying
 * the server's explanation, so one banner can tell the user what happened and
 * where to upgrade — instead of every screen failing silently in its own way.
 * The response is returned untouched; callers keep their own error handling.
 */
export async function authedFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const auth = await getAuthHeaders();
  const request = { ...init, headers: { ...(init.headers as Record<string, string> | undefined), ...auth } };
  const res = await fetchReadWithRetry(input, request);
  if ((res.status === 402 || res.status === 403 || res.status === 429) && typeof window !== 'undefined') {
    res
      .clone()
      .json()
      .then((body: unknown) => {
        const detail = (body as { detail?: { error?: string } })?.detail;
        if (detail && typeof detail === 'object' && typeof detail.error === 'string') {
          window.dispatchEvent(new CustomEvent('maa:access-denied', { detail }));
        }
      })
      .catch(() => { /* not JSON — nothing to surface */ });
  }
  return res;
}
