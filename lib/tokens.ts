import 'server-only';
import crypto from 'node:crypto';
import { prisma } from '@/lib/db';
import { log } from '@/lib/logger';
import type { EmailTokenType } from '@prisma/client';

// Verification links are often opened hours later (especially on a phone), so
// they live longer than password-reset links.
const TOKEN_TTL_MINUTES: Record<EmailTokenType, number> = {
  VERIFY_EMAIL: 60 * 24,
  RESET_PASSWORD: 60,
};

function hashToken(raw: string) {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

/** Create a single-use, hashed-at-rest email token. Returns the raw token. */
export async function createEmailToken(
  userId: string,
  type: EmailTokenType,
  ttlMinutes = TOKEN_TTL_MINUTES[type] ?? 30,
): Promise<string> {
  const raw = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(raw);
  const expiresAt = new Date(Date.now() + ttlMinutes * 60_000);

  // Password resets invalidate older links. Verification links do not: a user
  // may click an older email after requesting a resend, and it should still work.
  if (type === 'RESET_PASSWORD') {
    await prisma.emailToken.updateMany({
      where: { userId, type, usedAt: null },
      data: { usedAt: new Date() },
    });
  }

  await prisma.emailToken.create({
    data: { userId, type, tokenHash, expiresAt },
  });

  return raw;
}

/**
 * Atomically consume a token. Returns the user id or null.
 * Single-use is enforced with a conditional update so concurrent requests
 * cannot both redeem the same token.
 */
export async function consumeEmailToken(raw: string, type: EmailTokenType): Promise<string | null> {
  if (!raw || raw.length < 20 || raw.length > 200) return null;
  const tokenHash = hashToken(raw);

  try {
    const token = await prisma.emailToken.findUnique({
      where: { tokenHash },
      select: { id: true, userId: true, type: true, expiresAt: true, usedAt: true },
    });

    if (!token || token.type !== type || token.usedAt || token.expiresAt.getTime() < Date.now()) {
      return null;
    }

    const consumed = await prisma.emailToken.updateMany({
      where: { id: token.id, usedAt: null, expiresAt: { gt: new Date() } },
      data: { usedAt: new Date() },
    });

    if (consumed.count !== 1) return null;
    return token.userId;
  } catch (error) {
    log('error', 'email_token.consume_failed', { error, type });
    return null;
  }
}
