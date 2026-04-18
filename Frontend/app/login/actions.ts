'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '../../lib/api/supabase/server' 

/**
 * Handle Email & Password Login
 */
export async function login(formData: FormData) {
  const supabase = await createClient()
  const email = formData.get('email') as string
  const password = formData.get('password') as string

  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  })

  if (error) {
    redirect(`/login?error=${encodeURIComponent(error.message)}`)
  }

  revalidatePath('/', 'layout')
  redirect('/dashboard')
}

/**
 * Handle New User Registration
 */
export async function signup(formData: FormData) {
  const supabase = await createClient()
  const email = formData.get('email') as string
  const password = formData.get('password') as string

  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      // Points to callback to handle the handshake
      emailRedirectTo: `${process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'}/auth/callback?next=/dashboard`,
    },
  })

  if (error) {
    redirect(`/login?error=${encodeURIComponent(error.message)}`)
  }

  // FIX: Redirect to dashboard directly to avoid the login loop.
  // If confirmation is required, Supabase will handle the restrictions via session.
  redirect('/dashboard') 
}

/**
 * Handle OAuth Logins (Google, LinkedIn, Slack, Azure)
 */
export async function signInWithOAuth(provider: 'google' | 'linkedin_oidc' | 'slack' | 'azure') {
  const supabase = await createClient()
  
  const { data, error } = await supabase.auth.signInWithOAuth({
    // Typecast as any to bypass provider union strictness if necessary
    provider: provider as any, 
    options: {
      // Crucial: ?next=/dashboard tells the callback where to go after success
      redirectTo: `${process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'}/auth/callback?next=/dashboard`,
    },
  })

  if (error) {
    redirect(`/login?error=${encodeURIComponent(error.message)}`)
  }

  if (data.url) {
    redirect(data.url)
  }
}