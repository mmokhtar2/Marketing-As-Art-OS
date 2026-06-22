// middleware.ts — MAA OS route protection
// Runs on every request (Edge runtime). Checks for a valid Supabase session
// and redirects unauthenticated users to /login for any protected route.

import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

// Routes that don't require authentication
const PUBLIC_PATHS = [
  '/',
  '/login',
  '/marketing',
  '/privacy',
  '/terms',
  '/pending-review',
]

// Prefixes that are always public (auth flow, API, Next internals, static)
const PUBLIC_PREFIXES = [
  '/auth/',       // /auth/callback, /auth/signup/**
  '/api/',        // API routes
  '/_next/',      // Next.js internals
  '/favicon',
  '/public/',
]

function isPublic(pathname: string): boolean {
  if (PUBLIC_PATHS.includes(pathname)) return true
  if (PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))) return true
  // Static file extensions
  if (/\.(ico|png|jpg|jpeg|svg|webp|gif|css|js|woff|woff2|ttf|map)$/.test(pathname)) return true
  return false
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  // Always allow public paths through without touching cookies
  if (isPublic(pathname)) {
    return NextResponse.next()
  }

  // Build a mutable response so @supabase/ssr can set/refresh cookies
  let response = NextResponse.next({
    request: { headers: request.headers },
  })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          // Write updated cookies onto the outgoing response
          cookiesToSet.forEach(({ name, value, options }) => {
            request.cookies.set(name, value)
            response.cookies.set(name, value, options)
          })
        },
      },
    }
  )

  // getUser() is the recommended way — it validates the JWT server-side
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    // Redirect to login, preserving the intended destination
    const loginUrl = request.nextUrl.clone()
    loginUrl.pathname = '/login'
    loginUrl.searchParams.set('next', pathname)
    return NextResponse.redirect(loginUrl)
  }

  return response
}

export const config = {
  // Run on all paths except Next.js internals and static files
  // (the isPublic() check inside the function handles the rest)
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
}
