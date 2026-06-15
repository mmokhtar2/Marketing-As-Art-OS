import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function middleware(request: NextRequest) {
  // Always serve the Coming Soon root page — skip all auth logic
  if (request.nextUrl.pathname === '/') {
    return NextResponse.next()
  }

  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // Refresh the session — this keeps the access token alive automatically.
  // IMPORTANT: Do not call supabase.auth.getUser() anywhere else between here
  // and returning supabaseResponse, or the session cookie chain breaks.
  const {
    data: { user },
  } = await supabase.auth.getUser()

  // Redirect unauthenticated users away from protected routes
  // NOTE: The (dashboard) route group resolves to root-level paths like
  //   /intelligence, /strategy-engine, /war-room, /vision-lab, /automation,
  //   /live-stream, /crm, /leads, /whatsapp-inbox — NOT /dashboard/*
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
  ]
  const isProtected = PROTECTED_SEGMENTS.some(seg =>
    request.nextUrl.pathname === seg ||
    request.nextUrl.pathname.startsWith(seg + '/')
  )

  if (!user && isProtected) {
    const loginUrl = request.nextUrl.clone()
    loginUrl.pathname = '/login'
    loginUrl.searchParams.set('next', request.nextUrl.pathname)
    return NextResponse.redirect(loginUrl)
  }

  // Always return supabaseResponse so the refreshed session cookies propagate
  return supabaseResponse
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization)
     * - favicon.ico, robots.txt, sitemap.xml
     * - public asset file extensions
     */
    '/((?!_next/static|_next/image|favicon\\.ico|robots\\.txt|sitemap\\.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js)$).*)',
  ],
}
