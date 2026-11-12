// app/auth/callback/route.ts
// Handles PKCE code exchange (OAuth) AND email OTP token verification (email links).

import { createServerClient } from '@supabase/ssr'
import { type EmailOtpType } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

export async function GET(request: Request) {
  const requestUrl = new URL(request.url)
  const code = requestUrl.searchParams.get('code')
  const token_hash = requestUrl.searchParams.get('token_hash')
  const type = requestUrl.searchParams.get('type') as EmailOtpType | null
  const rawNext = requestUrl.searchParams.get('next') ?? '/dashboard'

  // Extract relative path from `next` parameter even if passed as a full URL
  let safeNext = '/dashboard'
  try {
    if (rawNext.startsWith('http')) {
      safeNext = new URL(rawNext).pathname
    } else if (rawNext.startsWith('/')) {
      safeNext = rawNext
    }
  } catch {
    safeNext = '/dashboard'
  }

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
            // setAll called from a read-only context
          }
        },
      },
    }
  )

  // 1. OAuth PKCE Exchange
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (error) {
      console.error('[auth/callback] exchangeCodeForSession error:', error.message)
      return NextResponse.redirect(
        `${requestUrl.origin}/login?error=${encodeURIComponent('Authentication failed. Please try again.')}`
      )
    }
    // W2: a brand-new account created through Google/Microsoft/LinkedIn/Slack
    // with a personal address is refused by the server (and removed). An
    // existing user, and any company-domain account, passes. If the backend
    // cannot be reached nobody is locked out: the provider-side hook is the
    // hard guard for new accounts.
    try {
      const { data: sessionData } = await supabase.auth.getSession()
      const token = sessionData.session?.access_token
      if (token) {
        const backend = (process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com').replace(/\/$/, '')
        const check = await fetch(`${backend}/api/auth/social-check`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        })
        if (check.status === 403) {
          const body = await check.json().catch(() => null)
          await supabase.auth.signOut()
          const message = body?.detail?.message || 'Please use your work email.'
          return NextResponse.redirect(`${requestUrl.origin}/login?error=${encodeURIComponent(message)}`)
        }
      }
    } catch (e) {
      console.error('[auth/callback] social-check unavailable')
    }
    return NextResponse.redirect(`${requestUrl.origin}${safeNext}`)
  }

  // 2. Email Confirmation OTP Verification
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

  // Fallback if neither code nor token_hash present
  console.warn('[auth/callback] No code or token_hash parameter received')
  return NextResponse.redirect(
    `${requestUrl.origin}/login?error=${encodeURIComponent('Invalid authentication link. Please try again.')}`
  )
}