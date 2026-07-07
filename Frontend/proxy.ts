import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { ROUTE_FEATURE_MAP, TIER_COOKIE, tierRank } from '@/lib/entitlements';

// ── TEMP: Set to true to bypass all auth checks (for testing) ────────────────
const BYPASS_AUTH = true;
// ─────────────────────────────────────────────────────────────────────────────

// Routes that never require authentication
const PUBLIC_PATHS = [
  '/',
  '/login',
  '/marketing',
  '/privacy',
  '/terms',
  '/pending-review',
];

// Prefixes that are always public
const PUBLIC_PREFIXES = [
  '/auth/',      // /auth/callback, /auth/signup/**
  '/api/',       // API routes
  '/_next/',     // Next.js internals
  '/favicon',
  '/public/',
];

function isPublic(pathname: string): boolean {
  if (PUBLIC_PATHS.includes(pathname)) return true;
  if (PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))) return true;
  if (/\.(ico|png|jpg|jpeg|svg|webp|gif|css|js|woff|woff2|ttf|map)$/.test(pathname)) return true;
  return false;
}

/**
 * MAA OS — tier gate (Day 1, step 1.5 | WS1), merged into proxy.ts because
 * Next.js 16 only allows one edge-runtime entry point (proxy.ts), not both
 * middleware.ts and proxy.ts.
 *
 * Reads the maa_tier cookie (set by EntitlementsProvider after login) and
 * redirects users below a route's required tier to /upgrade?feature=…
 *
 * NOTE: UX-layer gate only — the FastAPI entitlements dependency returns
 * structured 402/403 server-side, which is the enforcement authority.
 * No cookie → pass through (fresh logins settle client-side; data stays
 * protected by the backend).
 */
const FEATURE_MIN_TIER: Record<string, string> = {
  intelligence: 'creator',
  market_opportunity: 'growth',
  forecast: 'growth',
  automation: 'growth',
  crm_sync: 'growth',
  landing_pages: 'creator',
  evolution: 'creator',
  live_stream: 'creator',
};

function tierGateRedirect(request: NextRequest): NextResponse | null {
  const { pathname } = request.nextUrl;

  const routeKey = Object.keys(ROUTE_FEATURE_MAP).find(
    (r) => pathname === r || pathname.startsWith(`${r}/`)
  );
  if (!routeKey) return null;

  const tier = request.cookies.get(TIER_COOKIE)?.value;
  if (!tier) return null; // no signal — client + backend gates decide

  const feature = ROUTE_FEATURE_MAP[routeKey];
  const minTier = FEATURE_MIN_TIER[feature];
  if (!minTier || tierRank(tier) >= tierRank(minTier)) return null;

  const url = request.nextUrl.clone();
  url.pathname = '/upgrade';
  url.searchParams.set('feature', feature);
  url.searchParams.set('required_tier', minTier);
  url.searchParams.set('from', pathname);
  return NextResponse.redirect(url);
}

export default async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // ── Backend proxy ────────────────────────────────────────────────────────
  if (pathname.startsWith('/api/') || pathname.startsWith('/v1/')) {
    const backendUrl = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://127.0.0.1:8000';
    const targetUrl = new URL(pathname + request.nextUrl.search, backendUrl);
    return NextResponse.rewrite(targetUrl);
  }

  // ── Public paths — skip auth entirely ────────────────────────────────────
  if (isPublic(pathname)) {
    return NextResponse.next();
  }

  // ── Entitlements tier gate (applies regardless of auth bypass state) ────
  const gated = tierGateRedirect(request);
  if (gated) return gated;

  // ── TEMP: Skip auth check when BYPASS_AUTH is true ──────────────────────
  if (BYPASS_AUTH) return NextResponse.next();

  // ── All other paths: require a valid Supabase session ───────────────────
  let response = NextResponse.next({
    request: { headers: request.headers },
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            request.cookies.set(name, value);
            response.cookies.set(name, value, options);
          });
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.searchParams.set('next', pathname);
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon\\.ico|robots\\.txt|sitemap\\.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js)$).*)',
  ],
};
