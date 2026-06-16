import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

export default async function proxy(request: NextRequest) {
  // Always serve the Coming Soon root page — skip all auth logic
  if (request.nextUrl.pathname === '/') {
    return NextResponse.next();
  }

  // =========================
  // 🔁 BACKEND PROXY (UNCHANGED LOGIC)
  // =========================
  if (
    request.nextUrl.pathname.startsWith('/api/') ||
    request.nextUrl.pathname.startsWith('/v1/')
  ) {
    const backendUrl =
      process.env.NEXT_PUBLIC_BACKEND_URL || 'http://127.0.0.1:8000';

    const targetUrl = new URL(
      request.nextUrl.pathname + request.nextUrl.search,
      backendUrl
    );

    return NextResponse.rewrite(targetUrl);
  }

  // =========================
  // 🔐 SUPABASE SESSION HANDLING
  // =========================
  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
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
            response.cookies.set(name, value, options);
          });
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Redirect unauthenticated users away from protected routes
  const PROTECTED_SEGMENTS = [
    '/dashboard',
    '/intelligence',
    '/strategy-engine',
    '/war-room',
    '/vision-lab',
    '/automation',
    '/live-stream',
    '/crm',
    '/leads',
    '/whatsapp-inbox',
    '/auth/signup/plan-selection',
  ];
  const isProtected = PROTECTED_SEGMENTS.some(
    (seg) =>
      request.nextUrl.pathname === seg ||
      request.nextUrl.pathname.startsWith(seg + '/')
  );

  if (!user && isProtected) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.searchParams.set('next', request.nextUrl.pathname);
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon\\.ico|robots\\.txt|sitemap\\.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js)$).*)',
  ],
};
