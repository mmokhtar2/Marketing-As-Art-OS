import { NextResponse } from 'next/server';
import { createClient } from '@/lib/api/supabase/server';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  
  // Use 'next' parameter if available, else default to War Room dashboard
  const next = searchParams.get('next')?? '/dashboard';

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    
    if (!error) {
      // Success: Redirect using a verified relative path
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  // Failure: Return to login with error state
  return NextResponse.redirect(`${origin}/login?error=Authentication%20failed`);
}