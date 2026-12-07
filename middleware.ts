import NextAuth from 'next-auth';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { authConfig } from '@/auth.config';

const { auth } = NextAuth(authConfig);

const PROTECTED_PREFIXES = ['/dashboard', '/reminders', '/vip', '/offline', '/account', '/admin'];
const NOINDEX_PREFIXES = ['/dashboard', '/reminders', '/vip', '/offline', '/account', '/admin', '/events'];

function makeNonce() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function cspFor(nonce: string) {
  const dev = process.env.NODE_ENV !== 'production';
  const scriptSrc = dev
    ? `'self' 'unsafe-eval' 'unsafe-inline' https://js.stripe.com`
    : `'self' 'nonce-${nonce}' 'strict-dynamic' https://js.stripe.com`;
  const connectSrc = dev
    ? `'self' ws: wss: https://api.stripe.com https://*.stripe.com`
    : `'self' https://api.stripe.com https://*.stripe.com`;

  return [
    `default-src 'self'`,
    `script-src ${scriptSrc}`,
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' data: blob: https://images.unsplash.com https://images.pexels.com https://s1.ticketm.net https://media.ticketmaster.com https://img.evbuc.com https://cdn.evbuc.com https://seatgeek.com https://media.seatgeek.com https://assets.devfolio.co`,
    `font-src 'self' data:`,
    `connect-src ${connectSrc}`,
    `frame-src https://js.stripe.com https://hooks.stripe.com`,
    `worker-src 'self' blob:`,
    `manifest-src 'self'`,
    `media-src 'self'`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self' https://checkout.stripe.com`,
    `frame-ancestors 'none'`,
    ...(dev ? [] : [`upgrade-insecure-requests`]),
  ].join('; ');
}

function canonicalOrigin(fallback: string) {
  const configured = process.env.NEXT_PUBLIC_APP_URL;
  if (!configured) return fallback;
  try {
    return new URL(configured).origin;
  } catch {
    return fallback;
  }
}

function withSecurityHeaders(response: NextResponse, csp: string, nonce: string) {
  response.headers.set('Content-Security-Policy', csp);
  response.headers.set('x-nonce', nonce);
  return response;
}

export default auth((request) => {
  const { nextUrl } = request;
  const pathname = nextUrl.pathname;
  const nonce = makeNonce();
  const csp = cspFor(nonce);

  const needsAuth = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
  const needsAuthForRsvp = /^\/events\/[^/]+\/rsvp\/?$/.test(pathname);

  const origin = canonicalOrigin(nextUrl.origin);

  if ((needsAuth || needsAuthForRsvp) && !request.auth?.user?.id) {
    const loginUrl = new URL('/login', origin);
    loginUrl.searchParams.set('next', `${pathname}${nextUrl.search}`);
    return withSecurityHeaders(NextResponse.redirect(loginUrl), csp, nonce);
  }

  if (pathname.startsWith('/admin') && request.auth?.user?.role !== 'ADMIN') {
    const dashboardUrl = new URL('/dashboard?error=forbidden', origin);
    return withSecurityHeaders(NextResponse.redirect(dashboardUrl), csp, nonce);
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  withSecurityHeaders(response, csp, nonce);
  response.headers.set('Cross-Origin-Opener-Policy', 'same-origin');

  if (NOINDEX_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  }

  return response;
}) as (request: NextRequest) => ReturnType<typeof NextResponse.next>;

export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image|favicon.ico|icons|manifest.webmanifest|sw.js|offline-fallback.html|og.png).*)',
  ],
};
