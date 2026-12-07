import 'server-only';
import crypto from 'node:crypto';
import { prisma } from '@/lib/db';
import { getEnv } from '@/lib/env';
import { log } from '@/lib/logger';

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  limit: number;
  resetAt: Date;
  retryAfterSeconds: number;
  degraded?: boolean;
};

type Options = {
  key: string;
  limit: number;
  windowSeconds: number;
};

/** Hash an identifier (IP, email) before storing it — privacy by design. */
export function hashIdentity(value: string): string {
  const salt = getEnv().RATE_LIMIT_SALT;
  return crypto.createHash('sha256').update(`${salt}:${value}`).digest('hex').slice(0, 40);
}

export function clientIpFromHeaders(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]?.trim() || 'unknown';
  return headers.get('x-real-ip')?.trim() || 'unknown';
}

/**
 * Postgres-backed fixed-window limiter.
 *
 * Fails closed: if the limiter cannot be evaluated (DB outage), the caller is
 * denied rather than allowed. Reads/writes are a single atomic upsert, so
 * concurrent requests cannot bypass the window.
 */
export async function checkRateLimit({ key, limit, windowSeconds }: Options): Promise<RateLimitResult> {
  const now = Date.now();
  const expiresAt = new Date(now + windowSeconds * 1000);

  try {
    const rows = await prisma.$queryRaw<Array<{ count: number; expiresAt: Date }>>`
      INSERT INTO "RateLimit" ("key", "count", "expiresAt", "updatedAt")
      VALUES (${key}, 1, ${expiresAt}, NOW())
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE
          WHEN "RateLimit"."expiresAt" <= NOW() THEN 1
          ELSE "RateLimit"."count" + 1
        END,
        "expiresAt" = CASE
          WHEN "RateLimit"."expiresAt" <= NOW() THEN ${expiresAt}
          ELSE "RateLimit"."expiresAt"
        END,
        "updatedAt" = NOW()
      RETURNING "count", "expiresAt"
    `;

    const row = rows[0];
    if (!row) throw new Error('Rate limiter returned no row');
    const count = Number(row.count);
    const resetAt = new Date(row.expiresAt);
    const allowed = count <= limit;

    // Opportunistic cleanup; never block the request on it.
    if (Math.random() < 0.01) {
      void prisma.rateLimit
        .deleteMany({ where: { expiresAt: { lt: new Date(now - 60_000) } } })
        .catch(() => undefined);
    }

    return {
      allowed,
      remaining: Math.max(0, limit - count),
      limit,
      resetAt,
      retryAfterSeconds: Math.max(1, Math.ceil((resetAt.getTime() - now) / 1000)),
    };
  } catch (error) {
    log('error', 'rate_limit.unavailable', { error, keyPrefix: key.split(':').slice(0, 2).join(':') });
    return {
      allowed: false,
      remaining: 0,
      limit,
      resetAt: new Date(now + 60_000),
      retryAfterSeconds: 60,
      degraded: true,
    };
  }
}

export const RATE_LIMITS = {
  loginIp: { limit: 20, windowSeconds: 15 * 60 },
  loginAccount: { limit: 8, windowSeconds: 15 * 60 },
  signupIp: { limit: 5, windowSeconds: 60 * 60 },
  passwordResetIp: { limit: 5, windowSeconds: 60 * 60 },
  passwordResetAccount: { limit: 3, windowSeconds: 60 * 60 },
  resendVerification: { limit: 3, windowSeconds: 60 * 60 },
  rsvpUser: { limit: 12, windowSeconds: 60 },
  rsvpIp: { limit: 30, windowSeconds: 60 },
  reminderUser: { limit: 20, windowSeconds: 60 * 60 },
  checkoutUser: { limit: 6, windowSeconds: 10 * 60 },
  portalUser: { limit: 6, windowSeconds: 10 * 60 },
  upiSubmitUser: { limit: 6, windowSeconds: 60 * 60 },
  upiSubmitIp: { limit: 12, windowSeconds: 60 * 60 },
  upiReviewUser: { limit: 30, windowSeconds: 60 },
  upiReviewIp: { limit: 60, windowSeconds: 60 },
  exportUser: { limit: 3, windowSeconds: 60 * 60 },
  searchIp: { limit: 60, windowSeconds: 60 },
  locationSearchIp: { limit: 40, windowSeconds: 60 },
  webhookIp: { limit: 120, windowSeconds: 60 },
  adminMutation: { limit: 30, windowSeconds: 60 },
  sourceSyncUser: { limit: 6, windowSeconds: 10 * 60 },
  sourceSyncIp: { limit: 12, windowSeconds: 10 * 60 },
} as const;
