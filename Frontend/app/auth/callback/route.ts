// app/auth/callback/route.ts
// Handles the PKCE code exchange after Supabase redirects back from Google/LinkedIn/etc.
// Flow: Google → supabase.co/auth/v1/callback → here → /dashboard (or ?next=)
//
// T01: this route is PKCE-only — `exchangeCodeForSession` needs the code
// verifier that was generated and stored in the browser that started the
// flow. That is fine for OAuth, which always completes in the same browser
// tab/session it started in. It is NOT fine for emailed sign-up/password-reset
// links, which can be opened in any browser on any device — those now go
// through app/auth/confirm/page.tsx (OTP token-hash verification) instead.
// Keep this route for Google/LinkedIn/etc. only.

import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { sanitizeNextPath } from '@/lib/auth/safeRedirect'

export async function GET(request: Request) {
  const requestUrl = new URL(request.url)
  const code = requestUrl.searchParams.get('code')
  const next = requestUrl.searchParams.get('next')

  // Sanitise `next` — only a same-origin path/URL is honoured. A naive
  // `next.startsWith('/')` check (the previous version of this line) lets
  // "//evil.example" and "/\evil.example" through, since both start with a
  // slash-like character and both resolve, in a browser, to a different
  // origin. sanitizeNextPath resolves against the real origin and checks it.
  const safeNext = sanitizeNextPath(next, requestUrl.origin)

  if (code) {
    const cookieStore = await cookies()

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return cookieStore.getAll()
          },
          setAll(cookiesToSet) {
            try {
              cookiesToSet.forEach(({ name, value, options }) =>
                cookieStore.set(name, value, options)
              )
            } catch {
              // setAll called from a read-only context (e.g. Server Component).
              // The middleware will handle session refresh instead.
            }
          },
        },
      }
    )

    const { error } = await supabase.auth.exchangeCodeForSession(code)

    if (error) {
      console.error('[auth/callback] exchangeCodeForSession error:', error.message)
      // Carry the real reason instead of a generic "Authentication failed" —
      // the previous message gave the customer nothing to act on. This is
      // still a sign-in-provider error (Google/LinkedIn/etc.), so there is no
      // customer-controlled token to leak here the way an OTP error could.
      return NextResponse.redirect(
        `${requestUrl.origin}/login?error=${encodeURIComponent(error.message)}`
      )
    }

    return NextResponse.redirect(`${requestUrl.origin}${safeNext}`)
  }

  // No code present — redirect to login
  console.warn('[auth/callback] No code parameter received')
  return NextResponse.redirect(
    `${requestUrl.origin}/login?error=${encodeURIComponent('No auth code received. Please try again.')}`
  )
}
