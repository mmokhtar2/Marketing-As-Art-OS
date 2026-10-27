'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { createClient } from '../../lib/api/supabase/server';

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