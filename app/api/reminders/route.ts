import { headers } from 'next/headers';
import { prisma } from '@/lib/db';
import {
  assertSameOrigin,
  errorResponse,
  noStoreJson,
  requireApiPremium,
  ApiError,
} from '@/lib/guards';
import { reminderSchema } from '@/lib/validation';
import { checkRateLimit, clientIpFromHeaders, RATE_LIMITS } from '@/lib/rate-limit';
import { audit } from '@/lib/audit';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const { user } = await requireApiPremium('reminders');

    const headerList = await headers();
    const ip = clientIpFromHeaders(headerList);
    const limit = await checkRateLimit({ key: `reminder:user:${user.id}`, ...RATE_LIMITS.reminderUser });
    if (!limit.allowed) {
      throw new ApiError(429, 'rate_limited', 'Too many reminder changes. Try again shortly.');
    }

    const body = await request.json().catch(() => ({}));
    const parsed = reminderSchema.safeParse(body);
    if (!parsed.success) {
      throw new ApiError(400, 'validation_error', 'Choose an event and a future reminder time.');
    }

    const event = await prisma.event.findFirst({
      where: { id: parsed.data.eventId, isPublished: true },
      select: { id: true, startAt: true, isVip: true, title: true },
    });
    if (!event) throw new ApiError(404, 'not_found', 'Event not found.');
    if (event.startAt.getTime() <= Date.now()) {
      throw new ApiError(409, 'event_past', 'This event has already started.');
    }
    if (parsed.data.remindAt.getTime() >= event.startAt.getTime()) {
      throw new ApiError(400, 'reminder_after_event', 'Choose a reminder time before the event starts.');
    }

    const rsvp = await prisma.rsvp.findUnique({
      where: { userId_eventId: { userId: user.id, eventId: event.id } },
      select: { status: true },
    });
    if (!rsvp || rsvp.status !== 'GOING') {
      throw new ApiError(409, 'rsvp_required', 'RSVP to this event before adding a reminder.');
    }

    const reminder = await prisma.reminder.upsert({
      where: {
        userId_eventId_channel: {
          userId: user.id,
          eventId: event.id,
          channel: parsed.data.channel,
        },
      },
      update: { remindAt: parsed.data.remindAt, sentAt: null },
      create: {
        userId: user.id,
        eventId: event.id,
        remindAt: parsed.data.remindAt,
        channel: parsed.data.channel,
      },
      select: { id: true, remindAt: true, channel: true, eventId: true },
    });

    await audit({
      actorUserId: user.id,
      action: 'reminder.created',
      targetType: 'event',
      targetId: event.id,
      ip,
      userAgent: headerList.get('user-agent'),
      metadata: { channel: parsed.data.channel, reminderId: reminder.id },
    });

    return noStoreJson({ reminder });
  } catch (error) {
    return errorResponse(error);
  }
}
