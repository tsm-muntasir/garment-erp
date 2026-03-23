import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// Pages that do NOT require authentication
const PUBLIC_PATHS = ['/login', '/register'];

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Allow all public paths through without any check
  if (PUBLIC_PATHS.some((p) => pathname.startsWith(p))) {
    return NextResponse.next();
  }

  // Allow API routes through
  if (pathname.startsWith('/api')) {
    return NextResponse.next();
  }

  // Allow Next.js internals through
  if (pathname.startsWith('/_next') || pathname.startsWith('/favicon')) {
    return NextResponse.next();
  }

  // For all other pages — let the dashboard layout handle auth
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};