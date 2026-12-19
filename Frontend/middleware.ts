import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { isInspectionToken } from '@/lib/inspectionRoutes';
import { gateRedirect } from '@/lib/onboarding';

// PROJECT_IDENTITY: ftqbsvzwcwnvonyobgmn — matches Frontend/lib/supabase.ts
const supabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://ftqbsvzwcwnvonyobgmn.supabase.co';
const supabaseAnonKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ0cWJzdnp3Y3dudm9ueW9iZ21uIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMyNTY1MjUsImV4cCI6MjA4ODgzMjUyNX0.GAP2SOnyOA1zSjhWKEi-N7OqVRkJDobj7HSO3fKvzuE';

// Routes that live under the (dashboard) route group. The group segment
// itself is not part of the URL, so we protect everything that isn't an
// auth page, a public asset, or a Next.js internal path.
//
// /login is the canonical entry point (app/login/page.tsx + actions.ts) —
// real signInWithPassword/signUp, OAuth, and the plan-selection onboarding
// chain. /auth/login and the top-level /auth/signup stub are kept public
// only so they can render a client-side redirect to /login for stale
// bookmarks/links; the actual auth logic lives at /login. /auth/verify-email,
// /auth/callback, and /pending-review are real supporting states in that
// same flow and must stay reachable pre-authentication. (Note:
// /pending-review is where every account that is not yet "active" is sent;
// the founder approves it via Telegram or POST /api/admin/accounts/{id}/approve.)
//
// RECONCILED 2026-08-17 against the authoritative MAA OS architecture map:
// /plan-selection, /payment-confirm, /brand-dna, /audience,
// /swot-workspace, /ecosystem-connect are now the canonical top-level
// Acquisition + Onboarding Engine routes (moved out of /auth/signup/*,
// which was an implementation artifact). None of these pages perform
// their own session check/redirect — payment-confirm/ecosystem-connect
// call supabase.auth.getUser() only to attach a verified user id to a
// write, and treat a missing session as a failure state, not a silent
// skip. Middleware remains the ONLY real gate protecting this chain from
// being browsed pre-authentication, so all of them stay protected
// (NOT public) here.
const PUBLIC_PATHS = [
  '/login',
  '/auth/login',
  '/auth/verify-email',
  '/auth/callback',
  '/auth/confirm',
  '/brand-dna',
  '/plan-selection',
  '/pending-review',
  '/demo/ordi', // public ORDI demo: static pages of synthetic sample results
];

// Exact-match public paths (compared with ===, never as a prefix).
//
// '/' is the public marketing landing page (public/landing.html, served at
// "/" by the beforeFiles rewrite in next.config.ts). It MUST be listed here
// and NOT in PUBLIC_PATHS above: that list also matches via
// `startsWith(p + '/')`, and '/' is a prefix of every path — putting it
// there would make the entire app public and disable this middleware
// entirely. Exact match is the only safe way to open the homepage.
//
// The rest are deprecated redirect stubs for stale /auth/signup/* bookmarks.
// Each renders nothing but a client-side redirect to the canonical top-level
// route (see app/auth/signup/*/page.tsx), so they must stay public —
// otherwise a stale link would bounce an unauthenticated visitor to /login
// before the redirect stub ever runs, defeating its purpose.
const EXACT_PUBLIC_PATHS = [
  '/',
  // The company/team page (2026-09-24). It exists FOR unauthenticated
  // visitors -- the Google for Startups reviewer who asked for it is not
  // going to sign in. Without this entry the middleware bounces them to
  // /login and the page they asked for is invisible to the only people it
  // was built for.
  '/about',
  // Shareable public pages. Anyone with the URL can view these without
  // logging in or signing up.
  '/evidence-dossier',
  '/pitch-deck',
  '/our-intelligence-impact',
  '/user-guide',
  '/faq',
  // Legal documents are linked from the SIGNUP FORM — a visitor checks these
  // before creating an account, so they must be reachable pre-authentication.
  // (They previously had no route at all and 404'd; see MIGRATION_LOG.md D-010.)
  '/privacy',
  '/terms',
  // Data-deletion instructions: Meta and Google app review read this URL signed-out.
  '/data-delete',
  // Password reset. /forgot-password is for someone who cannot sign in, so it
  // must be reachable without a session. /reset-password is reached through
  // /auth/callback (which creates the session) but stays public so an expired
  // link shows its own explanation instead of a bare redirect to /login.
  '/forgot-password',
  '/reset-password',
  '/legal/privacy',
  '/legal/terms',
  '/auth/signup',
  '/auth/signup/plan-selection',
  '/auth/signup/payment-confirm',
  '/auth/signup/brand-dna',
  '/auth/signup/audience',
  '/auth/signup/swot-workspace',
  '/auth/signup/ecosystem-connect',
];

// ── Private inspection routes (unlisted, high-entropy tokens) ──────────────
//
// app/(dashboard)/[inspectionToken]/page.tsx renders the EXACT existing
// dashboard page components (see lib/inspectionRoutes.ts — the single
// source of truth for the token → product mapping, imported here and by
// that page, never duplicated).
//
// Those page components call Supabase client-side exactly as they do on
// their normal routes, so an anonymous visitor needs a REAL session for
// those calls to return real data. This does NOT bypass RLS and does NOT
// weaken auth for anything else: every other route is still gated exactly
// as before. Only requests whose first path segment matches a token in the
// registry get auto-signed-in, and only into the one dedicated inspection
// account below — normal Supabase Auth + RLS apply to that account exactly
// as to any other user, and it should be provisioned on the lowest
// (free_trial) plan tier so execution/spend-gated features stay disabled
// for it under the existing entitlements system. See the delivery report
// for what is and is not yet verified about that isolation.
const inspectionEmail = process.env.MAA_INSPECTION_ACCOUNT_EMAIL;
const inspectionPassword = process.env.MAA_INSPECTION_ACCOUNT_PASSWORD;

function firstSegment(pathname: string): string {
  return pathname.split('/').filter(Boolean)[0] ?? '';
}

function isPublicPath(pathname: string): boolean {
  // Explicitly allow these paths and any sub-paths/trailing slashes (e.g., /evidence-dossier/)
  const explicitPublicPrefixes = [
    '/evidence-dossier',
    '/pitch-deck',
    '/our-intelligence-impact',
    '/user-guide',
    '/faq',
    '/BIAA-case-studies', // public case-study pages (static, no sign-in)
  ];

  if (explicitPublicPrefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return true;
  }

  // The site serves every route with a trailing slash (next.config trailingSlash),
  // so '/privacy' arrives here as '/privacy/'. Exact-match entries must compare
  // the slash-less form or they never match and signed-out visitors (including
  // Google's OAuth reviewer) are bounced to /login.
  const exactPath = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  if (EXACT_PUBLIC_PATHS.includes(exactPath)) {
    return true;
  }
  if (PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return true;
  }
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api') ||
    pathname.startsWith('/favicon') ||
    // .html covers the landing page's own static file (/landing.html) if it
    // is ever requested directly rather than through the "/" rewrite.
    /\.(svg|png|jpg|jpeg|gif|webp|ico|css|js|map|html)$/.test(pathname)
  ) {
    return true;
  }
  return false;
}

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  let response = NextResponse.next({
    request: { headers: request.headers },
  });

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    // Without a limit a slow Supabase turned every page into Vercel's 504 (live 2026-12-19).
    global: { fetch: (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(6000) }) },
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request: { headers: request.headers } });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  // Auth unreachable is not "signed out". The page shell holds no data: row-level
  // security and the backend still check every read.
  if (!user && authError?.name === 'AuthRetryableFetchError') {
    return response;
  }

  if (user) {
    // Review gate: an account whose user_profiles.account_status is anything
    // other than "active" (onboarding, pending_review, suspended, ...) cannot
    // reach a dashboard route. It is sent to the "we're preparing your
    // dashboard" page until the founder approves it. A profile without the
    // column/value is a legacy account and counts as active. The backend
    // enforces the same rule on every API call (AccessControlMiddleware), so
    // a failed lookup here is not an open door.
    try {
      const { data: profile } = await supabase
        .from('user_profiles')
        .select('account_status')
        .eq('user_id', user.id)
        .maybeSingle();
      // `onboarding` accounts may use the onboarding steps (otherwise Brand DNA
      // -> Audience bounced them to /pending-review and they looped).
      const target = gateRedirect(profile?.account_status, pathname);
      if (target) {
        return NextResponse.redirect(new URL(target, request.url));
      }
    } catch {
      /* backend gate still applies */
    }
    // Already-authenticated visitor (e.g. our own team) browsing an
    // inspection link keeps their own real session — normal behaviour.
    return response;
  }

  const segment = firstSegment(pathname);
  if (isInspectionToken(segment)) {
    if (!inspectionEmail || !inspectionPassword) {
      // Inspection account not configured yet. Do NOT fail the request or
      // fall through to the login redirect — the route is meant to be
      // public. The page renders its normal "not signed in" empty state
      // until MAA_INSPECTION_ACCOUNT_EMAIL / _PASSWORD are set in the
      // deploy environment. This is a Partial state, not a broken build.
      return response;
    }
    const { error } = await supabase.auth.signInWithPassword({
      email: inspectionEmail,
      password: inspectionPassword,
    });
    if (error) {
      // Sign-in failed (bad credentials, account disabled, etc). Same
      // fallback as "not configured" — the route stays public and simply
      // renders its unauthenticated empty state rather than erroring.
      return response;
    }
    return response;
  }

  const loginUrl = new URL('/login', request.url);
  loginUrl.searchParams.set('redirectedFrom', pathname);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  // Protect every route except the ones excluded in isPublicPath above.
  // The (dashboard) group's pages (e.g. /dashboard, /campaigns, /settings)
  // all match this matcher since the group segment is invisible in the URL.
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};