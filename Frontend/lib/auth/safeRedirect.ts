/**
 * Shared "next" redirect sanitiser for every auth flow that accepts a
 * caller-supplied destination (`/auth/confirm`, `/auth/callback`).
 *
 * `next` arrives as a query parameter on a page anyone can link to, so it is
 * fully attacker-controllable — exactly like the CRM OAuth `state` parameter
 * in lib/validation/crm-callback.ts. The one and only invariant that keeps it
 * safe is: the browser must never be sent to a different origin.
 *
 * A naive `next.startsWith('/')` check (the one `app/auth/callback/route.ts`
 * used before this fix) is not enough: `//evil.example` and `/\evil.example`
 * both start with a slash-like character and both resolve, in a browser, to
 * `https://evil.example` — a classic protocol-relative open redirect.
 *
 * Resolving `next` against the real origin with the `URL` constructor and
 * then checking `.origin` handles every case correctly in one place:
 *   - a plain relative path ("/dashboard")            -> kept, as-is
 *   - a same-origin absolute URL (from `{{ .RedirectTo }}`
 *     in a Supabase email template, which is always a
 *     full URL, never a bare path)                     -> reduced to its path
 *   - a protocol-relative URL ("//evil.example")        -> rejected
 *   - a different-origin absolute URL ("https://evil…") -> rejected
 *   - a backslash variant ("/\evil.example")             -> rejected
 *   - garbage that `URL` cannot parse at all             -> rejected
 */

export const DEFAULT_REDIRECT = '/dashboard';

export function sanitizeNextPath(
  next: string | null | undefined,
  origin: string,
  fallback: string = DEFAULT_REDIRECT
): string {
  if (!next) return fallback;

  // Backslashes are browser-normalised to forward slashes before a URL is
  // ever resolved, so "/\evil.example" behaves exactly like "//evil.example".
  // The URL constructor on some platforms already does this, but reject it
  // explicitly rather than depend on that.
  if (next.startsWith('/\\') || next.startsWith('\\\\')) return fallback;

  let resolved: URL;
  try {
    resolved = new URL(next, origin);
  } catch {
    return fallback;
  }

  let base: URL;
  try {
    base = new URL(origin);
  } catch {
    return fallback;
  }

  if (resolved.origin !== base.origin) return fallback;

  const path = `${resolved.pathname}${resolved.search}${resolved.hash}`;
  return path.startsWith('/') ? path : fallback;
}

// Signup asks Supabase to return to /auth/callback?next=<page>. The token is already
// verified here, so go to <page> itself; the callback would find nothing to exchange.
export function afterConfirm(next: string | null, origin: string): string {
  const path = sanitizeNextPath(next, origin);
  if (!path.startsWith('/auth/callback')) return path;
  return sanitizeNextPath(new URL(path, origin).searchParams.get('next'), origin);
}
