import { headers } from 'next/headers';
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

type Params = Promise<{ id: string }>;

export async function DELETE(request: Request, { params }: { params: Params }) {
  try {
    assertSameOrigin(request);
    const { user } = await requireApiPremium('reminders');
    const { id } = await params;

    const reminder = await prisma.reminder.findFirst({
      where: { id, userId: user.id },
      select: { id: true, eventId: true },
    });
    if (!reminder) throw new ApiError(404, 'not_found', 'Reminder not found.');

    await prisma.reminder.delete({ where: { id: reminder.id } });

    const headerList = await headers();
    await audit({
      actorUserId: user.id,
      action: 'reminder.deleted',
      targetType: 'event',
      targetId: reminder.eventId,
      ip: clientIpFromHeaders(headerList),
      userAgent: headerList.get('user-agent'),
      metadata: { reminderId: reminder.id },
    });

    return noStoreJson({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
