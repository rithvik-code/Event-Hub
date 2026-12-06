import { headers } from 'next/headers';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import {
  assertSameOrigin,
  errorResponse,
  noStoreJson,
  requireApiPremium,
  ApiError,
} from '@/lib/guards';
import { clientIpFromHeaders } from '@/lib/rate-limit';
import { audit } from '@/lib/audit';

export const runtime = 'nodejs';

const schema = z.object({ eventId: z.string().cuid() });

async function resolveEvent(userId: string, eventId: string) {
  const event = await prisma.event.findFirst({
    where: { id: eventId, isPublished: true },
    select: { id: true, isVip: true, title: true },
  });
  if (!event) throw new ApiError(404, 'not_found', 'Event not found.');
  return event;
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const { user } = await requireApiPremium('schedule');
    const parsed = schema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) throw new ApiError(400, 'validation_error', 'Invalid event.');

    const event = await resolveEvent(user.id, parsed.data.eventId);

    await prisma.savedEvent.upsert({
      where: { userId_eventId: { userId: user.id, eventId: event.id } },
      update: {},
      create: { userId: user.id, eventId: event.id },
    });

    const headerList = await headers();
    await audit({
      actorUserId: user.id,
      action: 'event.saved',
      targetType: 'event',
      targetId: event.id,
      ip: clientIpFromHeaders(headerList),
      userAgent: headerList.get('user-agent'),
    });

    return noStoreJson({ saved: true });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const { user } = await requireApiPremium('schedule');
    const parsed = schema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) throw new ApiError(400, 'validation_error', 'Invalid event.');

    const event = await resolveEvent(user.id, parsed.data.eventId);

    await prisma.savedEvent.deleteMany({ where: { userId: user.id, eventId: event.id } });

    const headerList = await headers();
    await audit({
      actorUserId: user.id,
      action: 'event.unsaved',
      targetType: 'event',
      targetId: event.id,
      ip: clientIpFromHeaders(headerList),
      userAgent: headerList.get('user-agent'),
    });

    return noStoreJson({ saved: false });
  } catch (error) {
    return errorResponse(error);
  }
}
