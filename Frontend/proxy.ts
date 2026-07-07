import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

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
