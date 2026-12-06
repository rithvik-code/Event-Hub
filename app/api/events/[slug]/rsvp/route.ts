import { headers } from 'next/headers';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import {
  assertSameOrigin,
  errorResponse,
  noStoreJson,
  requireApiPremium,
  ApiError,
} from '@/lib/guards';
import { rsvpActionSchema } from '@/lib/validation';
import { checkRateLimit, clientIpFromHeaders, hashIdentity, RATE_LIMITS } from '@/lib/rate-limit';
import { audit } from '@/lib/audit';

export const runtime = 'nodejs';

type Params = Promise<{ slug: string }>;

export async function POST(request: Request, { params }: { params: Params }) {
  try {
    assertSameOrigin(request);
    const { slug } = await params;
    const { user } = await requireApiPremium('rsvp');

    const headerList = await headers();
    const ip = clientIpFromHeaders(headerList);
    const [userLimit, ipLimit] = await Promise.all([
      checkRateLimit({ key: `rsvp:user:${user.id}`, ...RATE_LIMITS.rsvpUser }),
      checkRateLimit({ key: `rsvp:ip:${hashIdentity(`ip:${ip}`)}`, ...RATE_LIMITS.rsvpIp }),
    ]);
    if (!userLimit.allowed || !ipLimit.allowed) {
      throw new ApiError(429, 'rate_limited', 'Slow down a moment and try again.');
    }

    const body = await request.json().catch(() => ({}));
    const parsed = rsvpActionSchema.safeParse(body);
    if (!parsed.success) {
      throw new ApiError(400, 'validation_error', 'Choose a valid RSVP action.');
    }

    const event = await prisma.event.findFirst({
      where: { slug, isPublished: true },
      select: { id: true, capacity: true, isVip: true, startAt: true, title: true },
    });
    if (!event) throw new ApiError(404, 'not_found', 'Event not found.');
    if (event.startAt.getTime() < Date.now()) {
      throw new ApiError(409, 'event_past', 'This event has already started.');
    }

    const result = await prisma.$transaction(
      async (tx) => {
        const existing = await tx.rsvp.findUnique({
          where: { userId_eventId: { userId: user.id, eventId: event.id } },
          select: { status: true },
        });

        if (parsed.data.action === 'CANCEL') {
          if (existing && existing.status === 'GOING') {
            await tx.rsvp.update({
              where: { userId_eventId: { userId: user.id, eventId: event.id } },
              data: { status: 'CANCELED' },
            });

            // Promote the earliest waitlister when a spot frees up.
            if (event.capacity !== null) {
              const goingCount = await tx.rsvp.count({
                where: { eventId: event.id, status: 'GOING' },
              });
              if (goingCount < event.capacity) {
                const next = await tx.rsvp.findFirst({
                  where: { eventId: event.id, status: 'WAITLIST' },
                  orderBy: { createdAt: 'asc' },
                  select: { id: true, userId: true },
                });
                if (next) {
                  await tx.rsvp.update({ where: { id: next.id }, data: { status: 'GOING' } });
                }
              }
            }
          } else if (existing) {
            await tx.rsvp.update({
              where: { userId_eventId: { userId: user.id, eventId: event.id } },
              data: { status: 'CANCELED' },
            });
          }
          return { status: 'CANCELED' as const, waitlisted: false };
        }

        if (existing?.status === 'GOING' || existing?.status === 'WAITLIST') {
          return { status: existing.status, waitlisted: existing.status === 'WAITLIST' };
        }

        let status: 'GOING' | 'WAITLIST' = 'GOING';
        if (event.capacity !== null) {
          const goingCount = await tx.rsvp.count({
            where: { eventId: event.id, status: 'GOING' },
          });
          if (goingCount >= event.capacity) status = 'WAITLIST';
        }

        await tx.rsvp.upsert({
          where: { userId_eventId: { userId: user.id, eventId: event.id } },
          update: { status },
          create: { userId: user.id, eventId: event.id, status },
        });

        return { status, waitlisted: status === 'WAITLIST' };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    await audit({
      actorUserId: user.id,
      action: 'rsvp.updated',
      targetType: 'event',
      targetId: event.id,
      ip,
      userAgent: headerList.get('user-agent'),
      metadata: { action: parsed.data.action, status: result.status, vip: event.isVip },
    });

    return noStoreJson(result);
  } catch (error) {
    return errorResponse(error);
  }
}
