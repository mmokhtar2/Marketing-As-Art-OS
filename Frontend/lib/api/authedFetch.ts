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

/** fetch() with the caller's Supabase bearer token attached. */
export async function authedFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const auth = await getAuthHeaders();
  return fetch(input, { ...init, headers: { ...(init.headers as Record<string, string> | undefined), ...auth } });
}
