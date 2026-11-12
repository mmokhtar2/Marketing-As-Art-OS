'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { createClient } from '../../lib/api/supabase/server';
import { checkBusinessEmail } from '../../lib/emailPolicy';

const PRODUCTION_URL = 'https://www.marketingasart.art';

async function getSiteUrl(): Promise<string> {
  try {
    const hdrs = await headers();
    const host = hdrs.get('host');
    const proto = hdrs.get('x-forwarded-proto') ?? 'https';
    if (host) {
      const derived = `${proto}://${host}`.replace(/\/$/, '');
      if (host.includes('marketingasart.art') || host.includes('biaaai.com')) return derived;
    }
  } catch {}

  const explicit = process.env.NEXT_PUBLIC_SITE_URL ?? process.env.NEXT_PUBLIC_APP_URL;
  if (explicit && !explicit.includes('localhost') && !explicit.includes('vercel.app')) {
    return explicit.includes('http') ? explicit.replace(/\/$/, '') : `https://${explicit}`;
  }

  if (process.env.NODE_ENV === 'development') {
    return process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
  }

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

  // W2: business accounts need a work email. This runs on the server, before
  // any account, user row or confirmation email exists. If the check cannot
  // be made the signup is refused (fail closed) with a retry message.
  const policy = await checkBusinessEmail(email, 'signup');
  if (!policy.allowed) {
    redirect(`/login?error=${encodeURIComponent(policy.message ?? 'Please use your work email.')}`);
  }

  const url = await getSiteUrl();

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${url}/auth/callback?next=/plan-selection`,
    },
  });

  if (error) {
    if (
      error.message.toLowerCase().includes('already') ||
      error.message.toLowerCase().includes('registered')
    ) {
      redirect(`/login?error=${encodeURIComponent('This email is already registered. Please log in instead.')}`);
    }
    redirect(`/login?error=${encodeURIComponent(error.message)}`);
  }

  if (data.user && (data.user.identities?.length ?? 0) === 0) {
    redirect(`/login?error=${encodeURIComponent('This email is already registered. Please log in instead.')}`);
  }

  if (!data.session) {
    redirect(`/auth/verify-email?next=/plan-selection&email=${encodeURIComponent(email)}`);
  }

  revalidatePath('/', 'layout');
  redirect('/plan-selection');
}

export async function signupEarlyAccess(formData: FormData) {
  const supabase = await createClient();
  const email = formData.get('email') as string;
  const password = formData.get('password') as string;

  // W2: same server-side rule as signup(). An EXISTING user with a personal
  // address is never locked out: this form already signs such a user in, so a
  // refused address first tries a normal sign-in and only then shows the rule.
  const policy = await checkBusinessEmail(email, 'signup');
  if (!policy.allowed) {
    if (!policy.unavailable) {
      const { data: existing } = await supabase.auth.signInWithPassword({ email, password });
      if (existing?.session && existing.user) {
        revalidatePath('/', 'layout');
        redirect('/dashboard');
      }
    }
    redirect(`/login?earlyAccess=1&error=${encodeURIComponent(policy.message ?? 'Please use your work email.')}`);
  }

  const url = await getSiteUrl();

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { early_access: true },
      emailRedirectTo: `${url}/auth/callback?next=/brand-dna`,
    },
  });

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

  if (data.session) {
    revalidatePath('/', 'layout');
    redirect('/brand-dna');
  }

  redirect(`/auth/verify-email?next=/brand-dna&email=${encodeURIComponent(email)}`);
}