'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '../../lib/api/supabase/server' 

// --- THE FIX: Auto-detects the correct URL for Vercel Production vs Local ---
const getURL = () => {
  let url =
    process?.env?.NEXT_PUBLIC_SITE_URL ?? // Tries your custom variable first
    process?.env?.NEXT_PUBLIC_VERCEL_URL ?? // Falls back to Vercel's automatic system URL
    'http://localhost:3000/' // Final fallback for local development
  
  // Ensure the URL is properly formatted
  url = url.includes('http') ? url : `https://${url}`
  url = url.charAt(url.length - 1) === '/' ? url : `${url}/`
  return url
}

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

export async function signup(formData: FormData) {
  const supabase = await createClient()
  const email = formData.get('email') as string
  const password = formData.get('password') as string

  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      // Uses the auto-detected URL to ensure the callback never fails
      emailRedirectTo: `${getURL()}auth/callback?next=/dashboard`,
    },
  })

  if (error) {
    redirect(`/login?error=${encodeURIComponent(error.message)}`)
  }

  // Redirect immediately to the dashboard to prevent the loop
  redirect('/dashboard') 
}

export async function signInWithOAuth(provider: 'google' | 'linkedin_oidc' | 'slack' | 'azure') {
  const supabase = await createClient()
  
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: provider as any, 
    options: {
      // Uses the auto-detected URL for social login redirects
      redirectTo: `${getURL()}auth/callback?next=/dashboard`,
    },
  })

  if (error) {
    redirect(`/login?error=${encodeURIComponent(error.message)}`)
  }

  if (data.url) {
    redirect(data.url)
  }
}