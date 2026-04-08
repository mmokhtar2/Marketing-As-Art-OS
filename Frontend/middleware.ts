import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  // Pure passthrough. 
  // try/catch ensures that even if Vercel has an internal glitch, 
  // your site doesn't show a 500 error.
  try {
    return NextResponse.next();
  } catch (e) {
    return NextResponse.next();
  }
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * 1. /api (backend calls)
     * 2. /_next (Next.js internals)
     * 3. /static (physical files)
     * 4. All files with extensions (.png, .svg, etc.)
     */
    '/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)',
  ],
};