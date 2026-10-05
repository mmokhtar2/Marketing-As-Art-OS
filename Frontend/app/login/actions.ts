'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { createClient } from '../../lib/api/supabase/server';

// Production URL — used as the authoritative base for all email redirects.
// Supabase must have https://www.marketingasart.art on its allowed redirect list.
const PRODUCTION_URL = 'https://www.marketingasart.art';

async function getSiteUrl(): Promise<string> {
  try {
    const hdrs = await headers();
    const host = hdrs.get('host');
    const proto = hdrs.get('x-forwarded-proto') ?? 'https';
    if (host) {
      const derived = `${proto}://${host}`.replace(/\/$/, '');
      // If we're on the production domain, use it directly
      if (host.includes('marketingasart.art')) return derived;
    }
  } catch {}

  // Explicit env var (set NEXT_PUBLIC_SITE_URL=https://www.marketingasart.art in Vercel dashboard)
  const explicit = process.env.NEXT_PUBLIC_SITE_URL ?? process.env.NEXT_PUBLIC_APP_URL;
  if (explicit && !explicit.includes('localhost') && !explicit.includes('vercel.app')) {
    return explicit.includes('http') ? explicit.replace(/\/$/, '') : `https://${explicit}`;
  }

  // Development fallback
  if (process.env.NODE_ENV === 'development') {
    return process.env.NEXT_PUBLIC_SITE_URL ?? 'http://marketingasart.art';
  }

  // Production fallback — always safe to use
  return PRODUCTION_URL;
}

export async function login(formData: FormData) {
  const supabase = await createClient();
  const email = formData.get('email') as string;
  const password = formData.get('password') as string;

  const { data: signInData, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    redirect(`/login?error=${encodeURIComponent(error.message)}`);
  }

  revalidatePath('/', 'layout');
  redirect('/dashboard');
}

export async function signup(formData: FormData) {
  const supabase = await createClient();
  const email = formData.get('email') as string;
  const password = formData.get('password') as string;

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      // T01: the confirmation email links to /auth/confirm, not here — see
      // that page's header comment. This value only feeds the email
      // template's {{ .RedirectTo }} variable, which the template appends as
      // the confirm page's `next` query param (so /auth/confirm knows where
      // "today's destination" is without us hard-coding it into one shared
      // template for both signup() and signupEarlyAccess()). Supabase still
      // requires this URL to be on the project's Redirect URLs allow list.
      emailRedirectTo: `${PRODUCTION_URL}/plan-selection`,
    },
  });

  if (error) {
    // Supabase returns "User already registered" when email confirmation is OFF
    if (
      error.message.toLowerCase().includes('already') ||
      error.message.toLowerCase().includes('registered')
    ) {
      redirect(`/login?error=${encodeURIComponent('This email is already registered. Please log in instead.')}`);
    }
    redirect(`/login?error=${encodeURIComponent(error.message)}`);
  }

  // Issue 2: When email confirmation is ON, Supabase returns a fake success for
  // already-registered emails (empty identities array) to prevent enumeration.
  if (data.user && (data.user.identities?.length ?? 0) === 0) {
    redirect(`/login?error=${encodeURIComponent('This email is already registered. Please log in instead.')}`);
  }

  if (!data.session) {
    // Email confirmation is ON — user needs to verify before continuing
    redirect(`/auth/verify-email?next=/plan-selection&email=${encodeURIComponent(email)}`);
  }

  revalidatePath('/', 'layout');
  redirect('/plan-selection');
}

export async function signupEarlyAccess(formData: FormData) {
  const supabase = await createClient();
  const email = formData.get('email') as string;
  const password = formData.get('password') as string;

  const url = await getSiteUrl();

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { early_access: true },
      // T01: see the comment on the same option in signup() above.
      emailRedirectTo: `${url}/brand-dna`,
    },
  });

  // User already exists → sign them in and go to DASHBOARD (they're a returning user)
  if (error && (error.message.toLowerCase().includes('already') || error.message.toLowerCase().includes('registered'))) {
    const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({ email, password });
    if (signInError) {
      redirect(`/login?earlyAccess=1&error=${encodeURIComponent(signInError.message)}`);
    }
    if (signInData.session && signInData.user) {
      revalidatePath('/', 'layout');
      redirect('/dashboard');
    }
  }

  if (error) {
    redirect(`/login?earlyAccess=1&error=${encodeURIComponent(error.message)}`);
  }

  // Session exists — email confirmation OFF → go straight to Brand DNA (new user)
  if (data.session) {
    revalidatePath('/', 'layout');
    redirect('/brand-dna');
  }

  // No session — email confirmation ON → send the user to verify-email page
  // (DO NOT try to sign them in immediately — the email is not confirmed yet)
  redirect(`/auth/verify-email?next=/brand-dna&email=${encodeURIComponent(email)}`);
}
