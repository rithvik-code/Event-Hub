import { headers } from 'next/headers';
import { prisma } from '@/lib/db';
import {
  errorResponse,
  noStoreJson,
  requireApiUser,
  ApiError,
} from '@/lib/guards';
import { checkRateLimit, clientIpFromHeaders, RATE_LIMITS } from '@/lib/rate-limit';
import { audit } from '@/lib/audit';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const user = await requireApiUser();
    const limit = await checkRateLimit({ key: `export:user:${user.id}`, ...RATE_LIMITS.exportUser });
    if (!limit.allowed) {
      throw new ApiError(429, 'rate_limited', 'Data exports are limited. Try again in an hour.');
    }

    const [profile, rsrvs, reminders, saved, subscription, auditLogs] = await Promise.all([
      prisma.user.findUnique({
        where: { id: user.id },
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          emailVerifiedAt: true,
          emailReminders: true,
          productUpdates: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      prisma.rsvp.findMany({
        where: { userId: user.id },
        select: {
          status: true,
          createdAt: true,
          updatedAt: true,
          event: { select: { slug: true, title: true, startAt: true, timezone: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.reminder.findMany({
        where: { userId: user.id },
        select: {
          remindAt: true,
          channel: true,
          sentAt: true,
          createdAt: true,
          event: { select: { slug: true, title: true, startAt: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.savedEvent.findMany({
        where: { userId: user.id },
        select: {
          createdAt: true,
          event: { select: { slug: true, title: true, startAt: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.subscription.findUnique({
        where: { userId: user.id },
        select: {
          status: true,
          priceId: true,
          currentPeriodEnd: true,
          cancelAtPeriodEnd: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      prisma.auditLog.findMany({
        where: { actorUserId: user.id },
        select: { action: true, targetType: true, targetId: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 500,
      }),
    ]);

    if (!profile) throw new ApiError(404, 'not_found', 'Account not found.');

    const payload = {
      exportedAt: new Date().toISOString(),
      notice:
        'This export contains your Local-Event Hub account data. Password hashes, session tokens, OAuth tokens, and raw Stripe customer identifiers are intentionally excluded.',
      profile,
      subscription,
      rsrvs,
      reminders,
      savedEvents: saved,
      activity: auditLogs,
    };

    const headerList = await headers();
    await audit({
      actorUserId: user.id,
      action: 'account.data_exported',
      targetType: 'user',
      targetId: user.id,
      ip: clientIpFromHeaders(headerList),
      userAgent: headerList.get('user-agent'),
    });

    return noStoreJson(payload, {
      headers: {
        'Content-Disposition': `attachment; filename="local-event-hub-account-${user.id}.json"`,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
