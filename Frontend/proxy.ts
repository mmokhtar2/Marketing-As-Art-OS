import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

// Correct Next.js default export convention for middleware/proxy
export default async function proxy(request: NextRequest) {
  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  })

  // 1. BACKEND PROXY LOGIC (AI AI Render Engine)
  // FIXED: Changed bitwise '|' to logical '||'
  if (
    request.nextUrl.pathname.startsWith('/api/') || 
    request.nextUrl.pathname.startsWith('/v1/')
  ) {
    // FIXED: Changed bitwise '|' to logical '||'
    const backendUrl = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://127.0.0.1:8000';
    
    const targetUrl = new URL(
      request.nextUrl.pathname + request.nextUrl.search,
      backendUrl
    );

    // FIXED: Ensure targetUrl is passed correctly as a URL object or string
    return NextResponse.rewrite(targetUrl);
  }

  // 2. SUPABASE AUTH SESSION LOGIC
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          // Sync cookies to the request for immediate access
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          // Re-generate response to include session headers
          response = NextResponse.next({ request })
          // Set cookies on the final response to persist the session
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // Critical: Refreshes the session to prevent the "Login Loop"
  await supabase.auth.getUser()

  return response
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}