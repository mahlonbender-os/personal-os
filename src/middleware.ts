import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { isAllowedEmail } from '@/lib/allowedEmails';

// Gate API routes only. Page routes stay on their existing session checks
// so the Google sign-in screen is not redirected by middleware.
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (!pathname.startsWith('/api/')) {
    const headers = new Headers(request.headers);
    headers.set('x-pathname', pathname);
    return NextResponse.next({ request: { headers } });
  }

  // NextAuth, Health Auto Export, and Vercel Cron each authenticate themselves.
  if (
    pathname === '/api/auth' ||
    pathname.startsWith('/api/auth/') ||
    pathname === '/api/ingest/health' ||
    pathname === '/api/cron' ||
    pathname.startsWith('/api/cron/')
  ) {
    return NextResponse.next();
  }

  const token = await getToken({
    req: request,
    secret: process.env.NEXTAUTH_SECRET,
  });

  if (!token || !isAllowedEmail(typeof token.email === 'string' ? token.email : null)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)'],
};
