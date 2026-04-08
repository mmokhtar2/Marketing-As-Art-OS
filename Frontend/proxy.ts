import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export default function proxy(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith('/api/') || request.nextUrl.pathname.startsWith('/v1/')) {
    
    // Uses your Render URL, falls back to local for your machine
    const backendUrl = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://127.0.0.1:8000';
    
    const targetUrl = new URL(
      request.nextUrl.pathname + request.nextUrl.search,
      backendUrl
    );

    return NextResponse.rewrite(targetUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/api/:path*', '/v1/:path*'], 
};