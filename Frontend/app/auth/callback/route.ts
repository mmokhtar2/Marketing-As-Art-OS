// app/auth/callback/route.ts
// Handles the PKCE code exchange or email OTP token confirmation after Supabase redirects back.
// Flow: Google/Email Link → here → /dashboard / brand-dna / plan-selection (or ?next=)

import { createServerClient } from '@supabase/ssr'
import { type EmailOtpType } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

export async function GET(request: Request) {
  const requestUrl = new URL(request.url)
  const code = requestUrl.searchParams.get('code')
  const token_hash = requestUrl.searchParams.get('token_hash')
  const type = requestUrl.searchParams.get('type') as EmailOtpType | null
  const next = requestUrl.searchParams.get('next') ?? '/dashboard'

  // Sanitise `next` — only allow relative paths to prevent open-redirect attacks
  const safeNext = next.startsWith('/') ? next : '/dashboard'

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

  // 1. Handle OAuth Code Exchange
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code)

    if (error) {
      console.error('[auth/callback] exchangeCodeForSession error:', error.message)
      return NextResponse.redirect(
        `${requestUrl.origin}/login?error=${encodeURIComponent('Authentication failed. Please try again.')}`
      )
    }

    return NextResponse.redirect(`${requestUrl.origin}${safeNext}`)
  }

  // 2. Handle Email Confirmation Link Verification (token_hash + type)
  if (token_hash && type) {
    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash,
    })

    if (error) {
      console.error('[auth/callback] verifyOtp error:', error.message)
      return NextResponse.redirect(
        `${requestUrl.origin}/login?error=${encodeURIComponent('Email confirmation failed or link expired. Please sign in again.')}`
      )
    }

    return NextResponse.redirect(`${requestUrl.origin}${safeNext}`)
  }

  // No code or token_hash present — redirect to login
  console.warn('[auth/callback] No code or token_hash parameter received')
  return NextResponse.redirect(
    `${requestUrl.origin}/login?error=${encodeURIComponent('Invalid authentication link. Please try again.')}`
  )
}