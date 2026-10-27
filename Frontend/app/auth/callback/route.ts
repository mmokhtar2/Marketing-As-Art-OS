// app/auth/confirm/route.ts
// Handles Supabase email confirmation links (token_hash + type=signup)
// and redirects the user to their target onboarding step (e.g. /brand-dna or /plan-selection).

import { type EmailOtpType } from '@supabase/supabase-js'
import { type NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url)
  const token_hash = requestUrl.searchParams.get('token_hash')
  const type = requestUrl.searchParams.get('type') as EmailOtpType | null
  const next = requestUrl.searchParams.get('next') ?? '/brand-dna'

  // Sanitize `next` to ensure it's a relative path starting with '/'
  const safeNext = next.startsWith('/') ? next : '/brand-dna'

  if (token_hash && type) {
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
              // cookies().set can throw from read-only contexts; middleware handles session refresh
            }
          },
        },
      }
    )

    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash,
    })

    if (!error) {
      // Successfully verified and session cookies set — redirect to target onboarding page
      return NextResponse.redirect(`${requestUrl.origin}${safeNext}`)
    } else {
      console.error('[auth/confirm] verifyOtp error:', error.message)
      return NextResponse.redirect(
        `${requestUrl.origin}/login?error=${encodeURIComponent('Email confirmation failed or link expired. Please sign in again.')}`
      )
    }
  }

  // Missing parameters fallback
  console.warn('[auth/confirm] Missing token_hash or type parameters')
  return NextResponse.redirect(
    `${requestUrl.origin}/login?error=${encodeURIComponent('Invalid confirmation link. Please try again.')}`
  )
}