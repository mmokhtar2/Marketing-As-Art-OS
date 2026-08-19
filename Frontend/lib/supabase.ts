import { createBrowserClient } from '@supabase/ssr'

// PROJECT_IDENTITY: ftqbsvzwcwnvonyobgmn
// Release-readiness note (2026-08-17): these hardcoded fallbacks are this
// project's own real, public "publishable" anon key/URL (Supabase anon keys
// are RLS-protected and designed to be public) — not a leaked secret, and
// not a foreign/unintended project. They exist so local dev works without a
// .env.local. Per the final release audit, a deployment must not rely on
// this silent fallback in production: log loudly if NEXT_PUBLIC_SUPABASE_URL
// / NEXT_PUBLIC_SUPABASE_ANON_KEY aren't actually set, so a misconfigured
// Vercel environment is visible in logs instead of silently "just working"
// against the fallback project.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://ftqbsvzwcwnvonyobgmn.supabase.co'
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ0cWJzdnp3Y3dudm9ueW9iZ21uIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMyNTY1MjUsImV4cCI6MjA4ODgzMjUyNX0.GAP2SOnyOA1zSjhWKEi-N7OqVRkJDobj7HSO3fKvzuE'

if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
  // eslint-disable-next-line no-console
  console.warn(
    '[maa-config] NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY not set — ' +
    'falling back to the hardcoded default project. Set both explicitly in ' +
    'the Vercel dashboard for production deployments.'
  )
}

// Uses @supabase/ssr's browser client (not the plain @supabase/supabase-js
// createClient) so the session is persisted in cookies, not just
// localStorage. That's required for middleware.ts (which runs server-side
// and only has access to request cookies) to be able to see whether a
// user is logged in and protect (dashboard) routes. The exported `supabase`
// object has the same API surface (`.auth`, `.from`, etc.) as before, so no
// other call site needs to change.
export const supabase = createBrowserClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    flowType: 'pkce',
  },
})

export const MAA_CONSTANTS = {
  BRAND_ID: '6872580a-993d-4c3d-986c-2f95c10214a1',
  // Use env var; falls back to production backend URL — NEVER localhost in production
  BACKEND_URL: process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com',
  MAA_ACCESS_KEY: 'sb_publishable_eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ0cWJzdnp3Y3dudm9ueW9iZ21uIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMyNTY1MjUsImV4cCI6MjA4ODgzMjUyNX0.GAP2SOnyOA1zSjhWKEi-N7OqVRkJDobj7HSO3fKvzuE',
  STORAGE_BUCKET: 'maa-images'
}