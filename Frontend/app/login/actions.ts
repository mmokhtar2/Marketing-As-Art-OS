'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '../../lib/api/supabase/server';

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

  let url =
    process.env.NEXT_PUBLIC_SITE_URL ??
    process.env.NEXT_PUBLIC_APP_URL ??
    process.env.NEXT_PUBLIC_VERCEL_URL ??
    'http://localhost:3000';
  url = url.includes('http') ? url : `https://${url}`;
  url = url.endsWith('/') ? url.slice(0, -1) : url;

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

  let url =
    process.env.NEXT_PUBLIC_SITE_URL ??
    process.env.NEXT_PUBLIC_APP_URL ??
    process.env.NEXT_PUBLIC_VERCEL_URL ??
    'http://localhost:3000';
  url = url.includes('http') ? url : `https://${url}`;
  url = url.endsWith('/') ? url.slice(0, -1) : url;

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { early_access: true },
      emailRedirectTo: `${url}/auth/callback?next=/auth/signup/brand-dna`,
    },
  });

  if (error) {
    redirect(`/login?earlyAccess=1&error=${encodeURIComponent(error.message)}`);
  }

  if (!data.session) {
    redirect(
      `/login?earlyAccess=1&error=${encodeURIComponent("Check your email to confirm your account, then you'll be taken directly to Brand DNA setup.")}`
    );
  }

  revalidatePath('/', 'layout');
  redirect('/auth/signup/brand-dna');
}
edirect('/auth/signup/brand-dna');
}