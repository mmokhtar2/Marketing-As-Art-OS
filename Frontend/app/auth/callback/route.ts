import { NextResponse } from 'next/server';
import { createClient } from '@/lib/api/supabase/server';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  // Next destination after login
  const next = searchParams.get('next') ?? '/dashboard';

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    
    if (!error) {
      // Successful authentication
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  // Fallback for failed authentication
  return NextResponse.redirect(`${origin}/login?error=Authentication%20failed`);
}