import { prisma } from '@/lib/db';
import { sendReminderEmail } from '@/lib/email';
import { getUserEntitlement } from '@/lib/entitlement';
import { absoluteUrl } from '@/lib/utils';
import { formatEventDateTime } from '@/lib/format';
import { log } from '@/lib/logger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BATCH_SIZE = 100;

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return process.env.NODE_ENV !== 'production';
  const header = request.headers.get('authorization') ?? '';
  return header === `Bearer ${secret}`;
}

export async function GET(request: Request) {
  if (!authorized(request)) {
    return Response.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  const now = new Date();
  const reminders = await prisma.reminder.findMany({
    where: {
      sentAt: null,
      remindAt: { lte: now },
      event: { startAt: { gt: now } },
    },
    select: {
      id: true,
      remindAt: true,
      channel: true,
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          emailReminders: true,
          subscription: {
            select: {
              status: true,
              currentPeriodEnd: true,
              cancelAtPeriodEnd: true,
              priceId: true,
            },
          },
        },
      },
      event: {
        select: {
          id: true,
          slug: true,
          title: true,
          startAt: true,
          timezone: true,
          isVip: true,
          venue: { select: { name: true, city: true } },
        },
      },
    },
    orderBy: { remindAt: 'asc' },
    take: BATCH_SIZE,
  });

  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const reminder of reminders) {
    const entitlement = getUserEntitlement(reminder.user.subscription);

    if (
      !entitlement.isPremium ||
      !reminder.user.emailReminders ||
      reminder.user.subscription === null
    ) {
      // The membership lapsed or email reminders are off. Consume the queued
      // reminder so we do not send a stale notification later.
      await prisma.reminder
        .update({ where: { id: reminder.id }, data: { sentAt: now } })
        .catch(() => undefined);
      skipped += 1;
      continue;
    }

    if (reminder.channel !== 'EMAIL') {
      // Push delivery is handled by the installed PWA; the email channel is
      // the server-side fallback. Mark as handled to avoid a hot loop.
      await prisma.reminder
        .update({ where: { id: reminder.id }, data: { sentAt: now } })
        .catch(() => undefined);
      skipped += 1;
      continue;
    }

    const ok = await sendReminderEmail({
      to: reminder.user.email,
      name: reminder.user.name,
      eventTitle: reminder.event.title,
      eventUrl: absoluteUrl(`/events/${reminder.event.slug}`),
      startLabel: formatEventDateTime(reminder.event.startAt, reminder.event.timezone),
      venue: `${reminder.event.venue.name}, ${reminder.event.venue.city}`,
    }).catch((error) => {
      log('error', 'reminder.email_exception', { reminderId: reminder.id, error });
      return false;
    });

    if (ok) {
      await prisma.reminder.update({ where: { id: reminder.id }, data: { sentAt: new Date() } });
      sent += 1;
    } else {
      failed += 1;
    }
  }

  return Response.json(
    { processed: reminders.length, sent, skipped, failed },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function POST(request: Request) {
  return GET(request);
}
