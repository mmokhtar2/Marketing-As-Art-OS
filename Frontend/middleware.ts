import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  // 1. Identify where the frontend is trying to send data
  // Adjust the '.startsWith' string if your FastAPI endpoints use a different prefix
  if (request.nextUrl.pathname.startsWith('/api/') || request.nextUrl.pathname.startsWith('/v1/')) {
    
    // 2. The Magic Switch: Uses localhost for your machine, and the live URL for Vercel
    const backendUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000';
    
    // 3. Construct the exact route
    const targetUrl = new URL(
      request.nextUrl.pathname + request.nextUrl.search,
      backendUrl
    );

    // 4. Silently rewrite the request to the correct backend
    return NextResponse.rewrite(targetUrl);
  }

  // Allow all other frontend page loads to proceed normally
  return NextResponse.next();
}

// Ensure the middleware only runs on API routes, saving performance on static pages
export const config = {
  matcher: ['/api/:path*', '/v1/:path*'], 
};