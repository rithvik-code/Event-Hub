import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Entitlement } from '@/lib/entitlement';
import type { SessionUser } from '@/lib/guards';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  findUnique: vi.fn(),
  entitlement: vi.fn(),
  getEnv: vi.fn(() => ({ NEXT_PUBLIC_APP_URL: 'http://localhost:3100' })),
}));

vi.mock('@/lib/auth', () => ({ auth: mocks.auth }));
vi.mock('@/lib/db', () => ({
  prisma: { user: { findUnique: mocks.findUnique } },
}));
vi.mock('@/lib/entitlement.server', () => ({
  getEntitlementForUser: mocks.entitlement,
}));
vi.mock('@/lib/env', () => ({ getEnv: mocks.getEnv }));

import {
  ApiError,
  assertSameOrigin,
  errorResponse,
  requireApiPremium,
  requireApiUser,
  requirePremiumPage,
} from '@/lib/guards';

const baseUser: SessionUser = {
  id: 'user_1',
  email: 'member@example.com',
  name: 'Member',
  role: 'USER',
  emailVerifiedAt: new Date('2026-01-01T00:00:00.000Z'),
  image: null,
  sessionVersion: 2,
  createdAt: new Date('2025-01-01T00:00:00.000Z'),
  emailReminders: true,
  productUpdates: false,
};

const premium: Entitlement = {
  isPremium: true,
  reason: 'active',
  status: 'active',
  premiumUntil: new Date('2026-12-31T00:00:00.000Z'),
  graceEndsAt: null,
  cancelAtPeriodEnd: false,
  daysRemaining: 20,
};

const free: Entitlement = {
  isPremium: false,
  reason: 'no_subscription',
  status: 'none',
  premiumUntil: null,
  graceEndsAt: null,
  cancelAtPeriodEnd: false,
  daysRemaining: null,
};

function signedIn(user: Partial<SessionUser> = {}) {
  mocks.auth.mockResolvedValue({ user: { id: 'user_1', sessionVersion: 2 } });
  mocks.findUnique.mockResolvedValue({ ...baseUser, ...user });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getEnv.mockReturnValue({ NEXT_PUBLIC_APP_URL: 'http://localhost:3100' });
  mocks.entitlement.mockResolvedValue(free);
});

describe('API guards', () => {
  it('returns 401 for anonymous API requests', async () => {
    mocks.auth.mockResolvedValue(null);
    await expect(requireApiUser()).rejects.toMatchObject({ status: 401, code: 'unauthenticated' });
  });

  it('rejects a session whose version was revoked', async () => {
    mocks.auth.mockResolvedValue({ user: { id: 'user_1', sessionVersion: 1 } });
    mocks.findUnique.mockResolvedValue({ ...baseUser, sessionVersion: 2 });
    await expect(requireApiUser()).rejects.toMatchObject({ status: 401 });
  });

  it('returns 403 for a verified free member', async () => {
    signedIn();
    await expect(requireApiPremium('vip')).rejects.toMatchObject({
      status: 403,
      code: 'premium_required',
    });
  });

  it('does not block Premium on email verification', async () => {
    signedIn({ emailVerifiedAt: null });
    mocks.entitlement.mockResolvedValue(premium);
    const result = await requireApiPremium('vip');
    expect(result.user.id).toBe('user_1');
    expect(result.entitlement.isPremium).toBe(true);
  });

  it('allows a premium member and exposes the entitlement', async () => {
    signedIn();
    mocks.entitlement.mockResolvedValue(premium);
    const result = await requireApiPremium('vip');
    expect(result.user.id).toBe('user_1');
    expect(result.entitlement.isPremium).toBe(true);
  });
});

describe('page guards', () => {
  it('redirects anonymous visitors to login with the next path', async () => {
    mocks.auth.mockResolvedValue(null);
    await expect(requirePremiumPage('vip', '/vip')).rejects.toMatchObject({
      digest: expect.stringContaining('/login?next=%2Fvip'),
    });
  });

  it('redirects free members to pricing with the feature name', async () => {
    signedIn();
    await expect(requirePremiumPage('vip', '/vip')).rejects.toMatchObject({
      digest: expect.stringContaining('/pricing?locked=vip'),
    });
  });

  it('returns the user and entitlement for premium members', async () => {
    signedIn();
    mocks.entitlement.mockResolvedValue(premium);
    await expect(requirePremiumPage('vip', '/vip')).resolves.toMatchObject({
      user: { id: 'user_1' },
      entitlement: { isPremium: true },
    });
  });
});

describe('assertSameOrigin', () => {
  it('accepts a matching origin', () => {
    const request = new Request('http://localhost:3100/api/reminders', {
      headers: { origin: 'http://localhost:3100' },
    });
    expect(() => assertSameOrigin(request)).not.toThrow();
  });

  it('rejects a cross-origin request', () => {
    const request = new Request('http://localhost:3100/api/reminders', {
      headers: { origin: 'https://evil.example' },
    });
    expect(() => assertSameOrigin(request)).toThrow(ApiError);
  });

  it('does not trust a spoofed request URL as an allowed origin', () => {
    const request = new Request('https://evil.example/api/reminders', {
      headers: { origin: 'https://evil.example' },
    });
    expect(() => assertSameOrigin(request)).toThrow(ApiError);
  });

  it('allows non-browser clients outside production', () => {
    const request = new Request('http://localhost:3100/api/reminders');
    expect(() => assertSameOrigin(request)).not.toThrow();
  });
});

describe('errorResponse', () => {
  it('serializes ApiError with its status and no-store cache header', async () => {
    const response = errorResponse(new ApiError(403, 'premium_required', 'Premium only.', { feature: 'vip' }));
    expect(response.status).toBe(403);
    expect(response.headers.get('cache-control')).toBe('no-store');
    await expect(response.json()).resolves.toEqual({
      error: 'Premium only.',
      code: 'premium_required',
      details: { feature: 'vip' },
    });
  });

  it('returns 400 for validation errors', async () => {
    const { z } = await import('zod');
    const parsed = z.object({ email: z.string().email() }).safeParse({ email: 'nope' });
    expect(parsed.success).toBe(false);
    const response = errorResponse(parsed.error);
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.code).toBe('validation_error');
  });

  it('hides internal error details', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = errorResponse(new Error('database exploded'));
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      error: 'Something went wrong. Please try again.',
      code: 'internal_error',
    });
    spy.mockRestore();
  });
});
