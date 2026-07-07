// app/auth/callback/route.ts
// Handles the PKCE code exchange after Supabase redirects back from Google/LinkedIn/etc.
// Flow: Google → supabase.co/auth/v1/callback → here → /dashboard (or ?next=)

import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

export async function GET(request: Request) {
  const requestUrl = new URL(request.url)
  const code = requestUrl.searchParams.get('code')
  const next = requestUrl.searchParams.get('next') ?? '/dashboard'

  // Sanitise `next` — only allow relative paths to prevent open-redirect attacks
  const safeNext = next.startsWith('/') ? next : '/dashboard'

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
      return NextResponse.redirect(
        `${requestUrl.origin}/login?error=${encodeURIComponent('Authentication failed. Please try again.')}`
      )
    }

    // Issue 3: After email confirmation or OAuth, check if user is pending approval.
    // Only block if there IS a profile with status='pending' — new users without a
    // profile yet (mid-onboarding) are allowed through to complete signup.
    const { data: { user } } = await supabase.auth.getUser()
    if (user) {
      const { data: profile } = await supabase
        .from('user_profiles')
        .select('status')
        .eq('user_id', user.id)
        .maybeSingle()

      if (profile?.status === 'pending') {
        return NextResponse.redirect(`${requestUrl.origin}/pending-review`)
      }
    }

    return NextResponse.redirect(`${requestUrl.origin}${safeNext}`)
  }

  // No code present — redirect to login
  console.warn('[auth/callback] No code parameter received')
  return NextResponse.redirect(
    `${requestUrl.origin}/login?error=${encodeURIComponent('No auth code received. Please try again.')}`
  )
}
