'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { createClient } from '../../lib/api/supabase/server';

async function getSiteUrl(): Promise<string> {
  try {
    const hdrs = await headers();
    const host = hdrs.get('host');
    const proto = hdrs.get('x-forwarded-proto') ?? 'https';
    if (host) return `${proto}://${host}`;
  } catch {}
  const url =
    process.env.NEXT_PUBLIC_SITE_URL ??
    process.env.NEXT_PUBLIC_APP_URL ??
    process.env.NEXT_PUBLIC_VERCEL_URL ??
    'http://localhost:3000';
  return url.includes('http') ? url.replace(/\/$/, '') : `https://${url}`;
}

export async function login(formData: FormData) {
  const supabase = await createClient();
  const email = formData.get('email') as string;
  const password = formData.get('password') as string;

  const { error } = await supabase.auth.signInWithPassword({ email, password });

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

  const url = await getSiteUrl();

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${url}/auth/callback?next=/auth/signup/plan-selection`,
    },
  });

  if (error) {
    redirect(`/login?error=${encodeURIComponent(error.message)}`);
  }

  // If email confirmation is enabled, data.session is null until the user confirms.
  // Redirect them back to login with an informational message instead of plan-selection.
  if (!data.session) {
    redirect(
      `/login?error=${encodeURIComponent('Check your email to confirm your account before continuing.')}`
    );
  }

  revalidatePath('/', 'layout');
  redirect('/auth/signup/plan-selection');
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
      emailRedirectTo: `${url}/auth/callback?next=/auth/signup/brand-dna`,
    },
  });

  // If the user already exists, sign them in directly instead of failing
  if (error && (error.message.toLowerCase().includes('already') || error.message.toLowerCase().includes('registered'))) {
    const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({ email, password });
    if (signInError) {
      redirect(`/login?earlyAccess=1&error=${encodeURIComponent(signInError.message)}`);
    }
    if (signInData.session) {
      revalidatePath('/', 'layout');
      redirect('/auth/signup/brand-dna');
    }
  }

  if (error) {
    redirect(`/login?earlyAccess=1&error=${encodeURIComponent(error.message)}`);
  }

  // Session exists — email confirmation is OFF (or auto-confirmed). Go straight to Brand DNA.
  if (data.session) {
    revalidatePath('/', 'layout');
    redirect('/auth/signup/brand-dna');
  }

  // No session — email confirmation is ON. Sign them in now so they don't need to click a link.
  // This works if they just created the account (password is fresh).
  const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({ email, password });
  if (!signInError && signInData.session) {
    revalidatePath('/', 'layout');
    redirect('/auth/signup/brand-dna');
  }

  // Fallback — confirmation email was sent, direct them to a clear waiting page
  redirect(`/auth/verify-email?next=/auth/signup/brand-dna&email=${encodeURIComponent(email)}`);
}