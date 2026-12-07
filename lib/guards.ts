import 'server-only';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { getEntitlementForUser } from '@/lib/entitlement.server';
import type { Entitlement } from '@/lib/entitlement';
import { getEnv } from '@/lib/env';
import { log } from '@/lib/logger';

export type SessionUser = {
  id: string;
  email: string;
  name: string | null;
  role: 'USER' | 'ADMIN';
  emailVerifiedAt: Date | null;
  image: string | null;
  sessionVersion: number;
  createdAt: Date;
  emailReminders: boolean;
  productUpdates: boolean;
};

/**
 * Resolve the current user from the server-side session AND the database.
 * Rejecting stale session versions makes password resets revoke old sessions.
 */
export async function getSessionUser(): Promise<SessionUser | null> {
  try {
    const session = await auth();
    if (!session?.user?.id) return null;

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        emailVerifiedAt: true,
        image: true,
        sessionVersion: true,
        createdAt: true,
        emailReminders: true,
        productUpdates: true,
      },
    });

    if (!user) return null;
    if (user.sessionVersion !== session.user.sessionVersion) return null;
    return user;
  } catch (error) {
    log('warn', 'auth.session_resolution_failed', { error });
    return null;
  }
}

export async function getViewer() {
  const user = await getSessionUser();
  if (!user) return { user: null, entitlement: null };
  const entitlement = await getEntitlementForUser(user.id);
  return { user, entitlement };
}

/* ── Page guards (server components) ──────────────────────────────────────── */

export async function requirePageUser(nextPath: string): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  return user;
}

export async function requirePremiumPage(
  feature: string,
  nextPath: string,
): Promise<{ user: SessionUser; entitlement: Entitlement }> {
  const user = await requirePageUser(nextPath);
  const entitlement = await getEntitlementForUser(user.id);
  if (!entitlement.isPremium) redirect(`/pricing?locked=${encodeURIComponent(feature)}`);
  return { user, entitlement };
}

export async function requireAdminPage(): Promise<SessionUser> {
  const user = await requirePageUser('/admin');
  if (user.role !== 'ADMIN') redirect('/dashboard?error=forbidden');
  return user;
}

export async function requireVerifiedPage(nextPath: string): Promise<SessionUser> {
  const user = await requirePageUser(nextPath);
  if (!user.emailVerifiedAt) redirect('/account?verify=required');
  return user;
}

/* ── API guards (route handlers) ──────────────────────────────────────────── */

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function requireApiUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new ApiError(401, 'unauthenticated', 'Sign in to continue.');
  return user;
}

export async function requireApiVerified(): Promise<SessionUser> {
  const user = await requireApiUser();
  if (!user.emailVerifiedAt) {
    throw new ApiError(403, 'email_unverified', 'Verify your email address to continue.');
  }
  return user;
}

export async function requireApiPremium(
  feature: string,
): Promise<{ user: SessionUser; entitlement: Entitlement }> {
  const user = await requireApiVerified();
  const entitlement = await getEntitlementForUser(user.id);
  if (!entitlement.isPremium) {
    throw new ApiError(403, 'premium_required', 'This feature is part of Local-Event Hub Premium.', {
      feature,
    });
  }
  return { user, entitlement };
}

export async function requireApiAdmin(): Promise<SessionUser> {
  const user = await requireApiUser();
  if (user.role !== 'ADMIN') throw new ApiError(403, 'forbidden', 'Admin access required.');
  return user;
}

/**
 * CSRF / cross-origin protection for cookie-authenticated mutations.
 * Auth.js also enforces Origin on its own endpoints and Next.js does the same
 * for Server Actions; this extends the same guarantee to custom API routes.
 */
export function assertSameOriginHeaders(headerList: Headers): void {
  const origin = headerList.get('origin');
  const allowedOrigins = new Set<string>();
  try {
    // Only the configured canonical origin is trusted. Do not derive the
    // expected origin from the request Host header, which a direct client can
    // spoof.
    allowedOrigins.add(new URL(getEnv().NEXT_PUBLIC_APP_URL).origin);
  } catch {
    /* ignore invalid env */
  }

  if (!origin) {
    // Non-browser clients (server-to-server) are allowed only outside production.
    if (process.env.NODE_ENV === 'production') {
      throw new ApiError(403, 'csrf_failed', 'Request origin could not be verified.');
    }
    return;
  }

  if (!allowedOrigins.has(origin)) {
    throw new ApiError(403, 'csrf_failed', 'Request origin could not be verified.');
  }
}

export function assertSameOrigin(request: Request): void {
  assertSameOriginHeaders(request.headers);
}

/**
 * Defense-in-depth origin check for Server Actions.
 *
 * Next.js already rejects cross-origin action invocations, but payment
 * mutations are high-value enough that we verify the Origin header ourselves
 * as well. Production requires an explicit Origin header.
 */
export async function assertSameOriginAction(): Promise<void> {
  const headerList = await headers();
  assertSameOriginHeaders(headerList);
}

export function errorResponse(error: unknown): NextResponse {
  if (error instanceof ApiError) {
    return NextResponse.json(
      { error: error.message, code: error.code, ...(error.details ? { details: error.details } : {}) },
      { status: error.status, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (error instanceof z.ZodError) {
    return NextResponse.json(
      {
        error: 'Some fields need attention.',
        code: 'validation_error',
        details: error.flatten(),
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  log('error', 'api.unhandled_error', { error });
  return NextResponse.json(
    { error: 'Something went wrong. Please try again.', code: 'internal_error' },
    { status: 500, headers: { 'Cache-Control': 'no-store' } },
  );
}

export function noStoreJson(data: unknown, init: ResponseInit = {}) {
  const headers = new Headers(init.headers);
  headers.set('Cache-Control', 'no-store');
  return NextResponse.json(data, { ...init, headers });
}
