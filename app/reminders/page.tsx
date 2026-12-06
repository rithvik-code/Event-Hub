import type { Metadata } from 'next';
import { Bell, Info } from 'lucide-react';
import { ReminderManager } from '@/components/reminder-manager';
import { prisma } from '@/lib/db';
import { requirePremiumPage } from '@/lib/guards';

export const metadata: Metadata = {
  title: 'Reminders',
  robots: { index: false, follow: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function RemindersPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const { user } = await requirePremiumPage('reminders', '/reminders');
  const now = new Date();

  const [goingRows, reminderRows] = await Promise.all([
    prisma.rsvp.findMany({
      where: { userId: user.id, status: 'GOING', event: { startAt: { gte: now } } },
      select: {
        event: {
          select: { id: true, slug: true, title: true, startAt: true, endAt: true, timezone: true },
        },
      },
      orderBy: { event: { startAt: 'asc' } },
      take: 50,
    }),
    prisma.reminder.findMany({
      where: { userId: user.id, sentAt: null, remindAt: { gte: new Date(now.getTime() - 86_400_000) } },
      select: {
        id: true,
        remindAt: true,
        channel: true,
        event: { select: { id: true, slug: true, title: true, startAt: true, timezone: true } },
      },
      orderBy: { remindAt: 'asc' },
      take: 100,
    }),
  ]);

  const events = goingRows.map((row) => ({
    id: row.event.id,
    slug: row.event.slug,
    title: row.event.title,
    startAt: row.event.startAt.toISOString(),
    endAt: row.event.endAt.toISOString(),
    timezone: row.event.timezone,
  }));

  const reminders = reminderRows.map((row) => ({
    id: row.id,
    remindAt: row.remindAt.toISOString(),
    channel: row.channel,
    event: {
      id: row.event.id,
      slug: row.event.slug,
      title: row.event.title,
      startAt: row.event.startAt.toISOString(),
      timezone: row.event.timezone,
    },
  }));

  return (
    <div className="container-page py-10 sm:py-12">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Reminders</p>
        <h1 className="mt-2 text-3xl sm:text-4xl">A gentle nudge, not a nag.</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
          Choose when and how to be reminded. Reminders are tied to events you are going to, and are
          delivered only while your membership is active.
        </p>
      </div>

      <div className="mt-5 flex items-start gap-2 rounded-xl border border-primary/15 bg-primary-soft/40 p-3 text-xs leading-5 text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0 text-primary" />
        Reminders are processed every few minutes. Email is sent to {user.email}. Push reminders
        appear in the installed app when notifications are allowed.
      </div>

      <div className="mt-8">
        <ReminderManager
          events={events}
          reminders={reminders}
          preselectedSlug={first(params.event)}
        />
      </div>

      <div className="mt-10 flex items-start gap-3 rounded-2xl border bg-card p-5">
        <Bell className="mt-0.5 size-5 shrink-0 text-primary" />
        <div>
          <h2 className="text-sm font-semibold">Why reminders are Premium</h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            Email delivery, queueing, retries, and push subscriptions cost real money. Premium keeps
            the browsing side free for everyone and pays for the delivery layer.
          </p>
        </div>
      </div>
    </div>
  );
}
