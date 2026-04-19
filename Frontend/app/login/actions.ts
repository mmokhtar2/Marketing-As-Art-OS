'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '../../lib/api/supabase/server';

const getURL = () => {
  // Uses the key you added in the screenshot as the highest priority
  let url = 
    process.env.NEXT_PUBLIC_APP_URL??
    process.env.NEXT_PUBLIC_SITE_URL?? 
    process.env.NEXT_PUBLIC_VERCEL_URL?? 
    'http://localhost:3000';
    
  url = url.includes('http')? url : `https://${url}`;
  return url.endsWith('/')? url.slice(0, -1) : url;
};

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

  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${getURL()}/auth/callback?next=/auth/signup/plan-selection`,
    },
  });

  if (error) {
    redirect(`/login?error=${encodeURIComponent(error.message)}`);
  }

  redirect('/auth/signup/plan-selection');
}

export async function signInWithOAuth(
  provider: 'google' | 'linkedin_oidc' | 'azure' | 'slack',
  nextUrl: string = '/dashboard'
) {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: `${getURL()}/auth/callback?next=${nextUrl}`,
      skipBrowserRedirect: false,
    },
  });

  if (error) {
    redirect(`/login?error=${encodeURIComponent(error.message)}`);
  }

  if (data.url) redirect(data.url);
}