import type { Metadata } from 'next';
import Link from 'next/link';
import {
  BarChart3,
  CalendarDays,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe2,
  Pencil,
  Plus,
  Shield,
  Star,
  Users,
  Wallet,
} from 'lucide-react';
import { AdminDeleteEvent } from '@/components/admin-delete-event';
import { togglePublishAction } from '@/app/actions/admin';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { getAdminEvents } from '@/lib/events';
import { prisma } from '@/lib/db';
import { requireAdminPage } from '@/lib/guards';
import { formatEventDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Admin',
  robots: { index: false, follow: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function AdminPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const admin = await requireAdminPage();
  const now = new Date();

  const [
    events,
    totalEvents,
    publishedEvents,
    vipEvents,
    upcomingEvents,
    users,
    premiums,
    pendingUpi,
    going,
    reminders,
    ingestedEvents,
    sourceCount,
    logs,
  ] = await Promise.all([
    getAdminEvents(),
    prisma.event.count(),
    prisma.event.count({ where: { isPublished: true } }),
    prisma.event.count({ where: { isVip: true } }),
    prisma.event.count({ where: { startAt: { gte: now }, isPublished: true } }),
    prisma.user.count(),
    prisma.subscription.count({ where: { status: { in: ['active', 'trialing', 'past_due'] } } }),
    prisma.manualPayment.count({ where: { status: 'PENDING' } }),
    prisma.rsvp.count({ where: { status: 'GOING' } }),
    prisma.reminder.count({ where: { sentAt: null } }),
    prisma.event.count({ where: { sourceId: { not: null } } }),
    prisma.eventSource.count(),
    prisma.auditLog.findMany({
      select: { id: true, action: true, targetType: true, createdAt: true, actor: { select: { email: true } } },
      orderBy: { createdAt: 'desc' },
      take: 8,
    }),
  ]);

  const created = first(params.created) === '1';
  const saved = first(params.saved) === '1';
  const deleted = first(params.deleted) === '1';
  const error = first(params.error);

  return (
    <div className="container-page py-10 sm:py-12">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-primary">
            <Shield className="size-3.5" /> Admin
          </p>
          <h1 className="mt-2 text-3xl sm:text-4xl">Operations</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Signed in as {admin.email}. Every mutation is written to the audit log.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 self-start">
          <Link
            href="/admin/intelligence"
            className={cn(buttonVariants({ variant: 'outline' }), 'gap-2')}
          >
            <BarChart3 className="size-4" /> Intelligence
          </Link>
          <Link
            href="/admin/sources"
            className={cn(buttonVariants({ variant: 'outline' }), 'gap-2')}
          >
            <Globe2 className="size-4" /> Event sources
            {sourceCount ? (
              <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                {sourceCount}
              </Badge>
            ) : null}
          </Link>
          <Link
            href="/admin/payments"
            className={cn(buttonVariants({ variant: 'outline' }), 'gap-2')}
          >
            <Wallet className="size-4" /> UPI payments
            {pendingUpi ? (
              <Badge variant="warning" className="px-1.5 py-0 text-[10px]">
                {pendingUpi}
              </Badge>
            ) : null}
          </Link>
          <Link href="/admin/events/new" className={cn(buttonVariants(), 'gap-2')}>
            <Plus className="size-4" /> New event
          </Link>
        </div>
      </div>

      {created ? <Notice tone="success">Event created.</Notice> : null}
      {saved ? <Notice tone="success">Changes saved.</Notice> : null}
      {deleted ? <Notice tone="success">Event deleted.</Notice> : null}
      {error ? <Notice tone="danger">That action could not be completed ({error}).</Notice> : null}

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat icon={<CalendarDays className="size-4" />} label="Published events" value={publishedEvents} hint={`${totalEvents} total`} />
        <Stat icon={<CheckCircle2 className="size-4" />} label="Upcoming public" value={upcomingEvents} hint="next 60 days+" />
        <Stat icon={<Star className="size-4" />} label="VIP events" value={vipEvents} hint="members-only" />
        <Stat icon={<Users className="size-4" />} label="Accounts" value={users} hint={`${premiums} premium`} />
        <Stat icon={<BarChart3 className="size-4" />} label="Going RSVPs" value={going} hint="all events" />
        <Stat icon={<CalendarDays className="size-4" />} label="Queued reminders" value={reminders} hint="unsent" />
        <Stat icon={<Wallet className="size-4" />} label="UPI pending" value={pendingUpi} hint="needs review" />
        <Stat icon={<Globe2 className="size-4" />} label="Imported events" value={ingestedEvents} hint={`${sourceCount} source${sourceCount === 1 ? '' : 's'}`} />
      </div>

      <section className="mt-8" aria-labelledby="events-heading">
        <div className="flex items-center justify-between">
          <h2 id="events-heading" className="text-xl">
            Events
          </h2>
          <span className="text-xs text-muted-foreground">{events.length} shown</span>
        </div>

        <div className="mt-4 overflow-hidden rounded-2xl border bg-card shadow-soft">
          <div className="hidden grid-cols-[2.2fr_1.1fr_0.7fr_0.7fr_auto] gap-3 border-b bg-secondary/50 px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground lg:grid">
            <span>Event</span>
            <span>When</span>
            <span>RSVPs</span>
            <span>Status</span>
            <span className="text-right">Actions</span>
          </div>
          <div className="divide-y">
            {events.map((event) => (
              <div
                key={event.id}
                className="grid gap-2 px-4 py-3 lg:grid-cols-[2.2fr_1.1fr_0.7fr_0.7fr_auto] lg:items-center"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="size-2 shrink-0 rounded-full"
                      style={{ backgroundColor: event.category.color }}
                      aria-hidden
                    />
                    <Link
                      href={`/events/${event.slug}`}
                      className="truncate text-sm font-medium hover:text-primary"
                    >
                      {event.title}
                    </Link>
                    {event.isVip ? (
                      <Badge variant="vip" className="shrink-0 px-1.5 py-0 text-[10px]">
                        VIP
                      </Badge>
                    ) : null}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {event.category.name} · {event.venue.name}, {event.venue.city}
                  </p>
                </div>
                <p className="text-xs text-muted-foreground">
                  {formatEventDateTime(event.startAt, event.timezone)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {event._count.rsrvs}
                  {event.capacity ? ` / ${event.capacity}` : ''}
                </p>
                <div>
                  <Badge variant={event.isPublished ? 'success' : 'secondary'}>
                    {event.isPublished ? 'Published' : 'Draft'}
                  </Badge>
                </div>
                <div className="flex items-center justify-end gap-1">
                  <form action={togglePublishAction}>
                    <input type="hidden" name="eventId" value={event.id} />
                    <input type="hidden" name="publish" value={event.isPublished ? 'false' : 'true'} />
                    <Button
                      type="submit"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={event.isPublished ? `Unpublish ${event.title}` : `Publish ${event.title}`}
                      title={event.isPublished ? 'Unpublish' : 'Publish'}
                    >
                      {event.isPublished ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </Button>
                  </form>
                  <Link
                    href={`/admin/events/${event.id}/edit`}
                    className={cn(buttonVariants({ variant: 'ghost', size: 'icon-sm' }))}
                    aria-label={`Edit ${event.title}`}
                  >
                    <Pencil className="size-4" />
                  </Link>
                  <AdminDeleteEvent eventId={event.id} title={event.title} />
                </div>
              </div>
            ))}
            {!events.length ? (
              <p className="px-4 py-10 text-center text-sm text-muted-foreground">
                No events yet. Create the first one.
              </p>
            ) : null}
          </div>
        </div>
      </section>

      <section className="mt-8" aria-labelledby="audit-heading">
        <h2 id="audit-heading" className="text-xl">
          Recent activity
        </h2>
        <div className="mt-3 divide-y rounded-2xl border bg-card">
          {logs.length ? (
            logs.map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                <span className="font-mono text-xs text-muted-foreground">{log.action}</span>
                <span className="text-xs text-muted-foreground">
                  {log.actor?.email ?? 'system'} · {log.targetType} ·{' '}
                  {formatEventDateTime(log.createdAt)}
                </span>
              </div>
            ))
          ) : (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">No activity yet.</p>
          )}
        </div>
      </section>
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
  hint,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  hint?: string;
}) {
  return (
    <div className="rounded-2xl border bg-card p-4 shadow-soft">
      <div className="flex items-center justify-between">
        <span className="flex size-8 items-center justify-center rounded-lg bg-primary-soft text-primary">{icon}</span>
        {hint ? <span className="text-[10px] text-muted-foreground">{hint}</span> : null}
      </div>
      <p className="mt-3 text-2xl font-semibold">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

function Notice({ tone, children }: { tone: 'success' | 'danger'; children: React.ReactNode }) {
  const classes =
    tone === 'success'
      ? 'border-success/20 bg-success-soft/60 text-success'
      : 'border-danger/20 bg-danger-soft/60 text-danger';
  return <div className={`mt-4 rounded-xl border p-3 text-sm ${classes}`}>{children}</div>;
}
