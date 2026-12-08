import type { Metadata } from 'next';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  CalendarCheck2,
  CheckCircle2,
  Clock3,
  Database,
  GitMerge,
  History,
  Radar,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { prisma } from '@/lib/db';
import { requireAdminPage } from '@/lib/guards';
import { sourceReliability } from '@/lib/ingest/verify';
import { syncAllEventSourcesAction, syncEventSourceAction, toggleEventSourceAction } from '@/app/actions/sources';
import { mergeDuplicateAction, rejectDuplicateAction, verifyEventsNowAction } from '@/app/actions/intelligence';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { formatEventDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Event intelligence',
  robots: { index: false, follow: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

const CHANGE_LABELS: Record<string, string> = {
  UPDATED: 'Listing updated',
  VERIFIED: 'Verified',
  TIME_CHANGED: 'Time changed',
  VENUE_CHANGED: 'Venue changed',
  PRICE_CHANGED: 'Price changed',
  SOLD_OUT: 'Sold out',
  CANCELLED: 'Cancelled',
  POSTPONED: 'Postponed',
  EXPIRED: 'Finished',
};

export default async function IntelligencePage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  await requireAdminPage();

  const now = new Date();
  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);
  const weekAhead = new Date(now.getTime() + 7 * 86_400_000);
  const staleCutoff = new Date(now.getTime() - 7 * 86_400_000);

  const [
    totalEvents,
    activeEvents,
    discoveredToday,
    updatedToday,
    sourceCount,
    pendingDuplicates,
    failedRuns24h,
    awaitingVerification,
    cancelledEvents,
    upcomingWeek,
    duplicates,
    failedRuns,
    changes,
    sources,
    reliability,
  ] = await Promise.all([
    prisma.event.count(),
    prisma.event.count({
      where: {
        isPublished: true,
        mergedIntoId: null,
        availability: { notIn: ['CANCELLED', 'ENDED'] },
        startAt: { gte: now },
      },
    }),
    prisma.event.count({ where: { createdAt: { gte: startOfDay } } }),
    prisma.event.count({ where: { updatedAt: { gte: startOfDay } } }),
    prisma.eventSource.count(),
    prisma.duplicateCandidate.count({ where: { status: 'PENDING' } }),
    prisma.ingestRun.count({ where: { status: 'FAILED', startedAt: { gte: new Date(now.getTime() - 86_400_000) } } }),
    prisma.event.count({
      where: {
        mergedIntoId: null,
        startAt: { gte: now },
        OR: [{ lastVerifiedAt: null }, { lastVerifiedAt: { lt: staleCutoff } }],
      },
    }),
    prisma.event.count({ where: { availability: 'CANCELLED' } }),
    prisma.event.count({
      where: { isPublished: true, mergedIntoId: null, startAt: { gte: now, lte: weekAhead } },
    }),
    prisma.duplicateCandidate.findMany({
      where: { status: 'PENDING' },
      orderBy: { confidence: 'desc' },
      take: 15,
    }),
    prisma.ingestRun.findMany({
      where: { status: 'FAILED' },
      orderBy: { startedAt: 'desc' },
      take: 8,
      select: {
        id: true,
        startedAt: true,
        error: true,
        source: { select: { name: true } },
      },
    }),
    prisma.eventChange.findMany({
      orderBy: { detectedAt: 'desc' },
      take: 12,
      select: {
        id: true,
        type: true,
        field: true,
        detectedAt: true,
        note: true,
        event: { select: { title: true, slug: true } },
      },
    }),
    prisma.eventSource.findMany({
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        kind: true,
        enabled: true,
        lastSyncedAt: true,
        lastError: true,
        _count: { select: { events: true } },
      },
    }),
    sourceReliability(),
  ]);

  const eventIds = [...new Set(duplicates.flatMap((pair) => [pair.eventId, pair.candidateId]))];
  const pairEvents = eventIds.length
    ? await prisma.event.findMany({
        where: { id: { in: eventIds } },
        select: {
          id: true,
          title: true,
          startAt: true,
          timezone: true,
          summary: true,
          venue: { select: { name: true, city: true } },
        },
      })
    : [];
  const eventById = new Map(pairEvents.map((event) => [event.id, event]));

  const reliabilityById = new Map(reliability.map((row) => [row.sourceId, row]));
  const saved = first(params.saved);
  const error = first(params.error);

  return (
    <div className="container-page py-10 sm:py-12">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-primary">
            <Radar className="size-3.5" /> Intelligence
          </p>
          <h1 className="mt-2 text-3xl sm:text-4xl">Pipeline operations</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            Discovery, classification, deduplication and verification across every connected source.
            Events are re-checked on an adaptive schedule; disappearing from one feed never marks an
            event cancelled.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 self-start">
          <form action={verifyEventsNowAction}>
            <Button type="submit" variant="outline" className="gap-2">
              <ShieldCheck className="size-4" /> Verify now
            </Button>
          </form>
          <form action={syncAllEventSourcesAction}>
            <Button type="submit" className="gap-2">
              <RefreshCw className="size-4" /> Sync all sources
            </Button>
          </form>
        </div>
      </div>

      {saved === 'merged' ? <Notice tone="success">Duplicate merged; source links preserved.</Notice> : null}
      {saved === 'rejected' ? <Notice tone="success">Marked as separate events.</Notice> : null}
      {saved === 'verified' ? (
        <Notice tone="success">
          Verification pass complete: {first(params.sources) ?? '0'} source(s) re-read,{' '}
          {first(params.expired) ?? '0'} event(s) closed out.
        </Notice>
      ) : null}
      {error ? <Notice tone="danger">That action failed ({error}).</Notice> : null}

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat icon={<Database className="size-4" />} label="Events discovered" value={totalEvents} hint={`${discoveredToday} today`} />
        <Stat icon={<CalendarCheck2 className="size-4" />} label="Active upcoming" value={activeEvents} hint={`${upcomingWeek} this week`} />
        <Stat icon={<History className="size-4" />} label="Updated today" value={updatedToday} hint="incl. re-verification" />
        <Stat icon={<Radar className="size-4" />} label="Connected sources" value={sourceCount} hint={`${failedRuns24h} failures in 24h`} />
        <Stat icon={<GitMerge className="size-4" />} label="Duplicates to review" value={pendingDuplicates} hint="confidence-ranked" />
        <Stat icon={<Clock3 className="size-4" />} label="Awaiting verification" value={awaitingVerification} hint="older than 7 days" />
        <Stat icon={<AlertTriangle className="size-4" />} label="Cancelled" value={cancelledEvents} hint="reported by sources" />
        <Stat icon={<CheckCircle2 className="size-4" />} label="Source reliability" value={Math.round((reliability.reduce((sum, row) => sum + row.reliability, 0) / Math.max(reliability.length, 1)) * 100)} hint="last 30 runs" suffix="%" />
      </div>

      <section className="mt-8" aria-labelledby="duplicates-heading">
        <div className="flex items-center justify-between">
          <h2 id="duplicates-heading" className="flex items-center gap-2 text-xl">
            <GitMerge className="size-4" /> Duplicate review
          </h2>
          <span className="text-xs text-muted-foreground">{pendingDuplicates} pending</span>
        </div>
        <div className="mt-3 space-y-3">
          {duplicates.length ? (
            duplicates.map((pair) => {
              const primary = eventById.get(pair.eventId);
              const duplicate = eventById.get(pair.candidateId);
              return (
                <div key={pair.id} className="rounded-2xl border bg-card p-4 shadow-soft">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant={pair.confidence >= 0.75 ? 'warning' : 'secondary'}>
                      {Math.round(pair.confidence * 100)}% confidence
                    </Badge>
                    <div className="flex gap-2">
                      <form action={mergeDuplicateAction}>
                        <input type="hidden" name="duplicateId" value={pair.id} />
                        <Button type="submit" size="sm" className="gap-1.5">
                          <GitMerge className="size-3.5" /> Merge
                        </Button>
                      </form>
                      <form action={rejectDuplicateAction}>
                        <input type="hidden" name="duplicateId" value={pair.id} />
                        <Button type="submit" size="sm" variant="outline" className="gap-1.5">
                          <XCircle className="size-3.5" /> Keep both
                        </Button>
                      </form>
                    </div>
                  </div>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {[primary, duplicate].map((event, index) =>
                      event ? (
                        <div key={event.id} className="rounded-xl border bg-secondary/30 p-3">
                          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                            {index === 0 ? 'Existing' : 'New listing'}
                          </p>
                          <p className="mt-1 text-sm font-medium">{event.title}</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {formatEventDateTime(event.startAt.toISOString(), event.timezone)} ·{' '}
                            {event.venue.name}, {event.venue.city}
                          </p>
                        </div>
                      ) : null,
                    )}
                  </div>
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    Signals: {JSON.stringify(pair.reasons)}
                  </p>
                </div>
              );
            })
          ) : (
            <p className="rounded-2xl border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
              No duplicate pairs are waiting for review.
            </p>
          )}
        </div>
      </section>

      <section className="mt-8" aria-labelledby="sources-heading">
        <div className="flex items-center justify-between">
          <h2 id="sources-heading" className="flex items-center gap-2 text-xl">
            <Radar className="size-4" /> Source monitoring
          </h2>
          <Link href="/admin/sources" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'gap-1.5')}>
            Manage sources <ArrowRight className="size-3.5" />
          </Link>
        </div>
        <div className="mt-3 overflow-hidden rounded-2xl border bg-card shadow-soft">
          <div className="hidden grid-cols-[1.8fr_0.7fr_0.9fr_0.9fr_auto] gap-3 border-b bg-secondary/50 px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground lg:grid">
            <span>Source</span>
            <span>Events</span>
            <span>Reliability</span>
            <span>Last sync</span>
            <span className="text-right">Actions</span>
          </div>
          <div className="divide-y">
            {sources.map((source) => {
              const health = reliabilityById.get(source.id);
              const percent = Math.round((health?.reliability ?? 1) * 100);
              return (
                <div
                  key={source.id}
                  className="grid gap-2 px-4 py-3 lg:grid-cols-[1.8fr_0.7fr_0.9fr_0.9fr_auto] lg:items-center"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{source.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {source.kind} · {source.enabled ? 'enabled' : 'disabled'}
                      {source.lastError ? ` · ${source.lastError.slice(0, 60)}` : ''}
                    </p>
                  </div>
                  <p className="text-xs text-muted-foreground">{source._count.events}</p>
                  <div className="flex items-center gap-2">
                    <Badge variant={percent >= 90 ? 'success' : percent >= 60 ? 'warning' : 'danger'}>
                      {percent}%
                    </Badge>
                    <span className="text-[11px] text-muted-foreground">
                      {health?.successes ?? 0}/{health?.runs ?? 0}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {source.lastSyncedAt ? formatEventDateTime(source.lastSyncedAt.toISOString()) : 'never'}
                  </p>
                  <div className="flex items-center justify-end gap-1">
                    <form action={syncEventSourceAction}>
                      <input type="hidden" name="sourceId" value={source.id} />
                      <Button type="submit" variant="ghost" size="icon-sm" aria-label={`Sync ${source.name}`}>
                        <RefreshCw className="size-4" />
                      </Button>
                    </form>
                    <form action={toggleEventSourceAction}>
                      <input type="hidden" name="sourceId" value={source.id} />
                      <input type="hidden" name="enabled" value={source.enabled ? 'false' : 'true'} />
                      <Button type="submit" variant="ghost" size="sm">
                        {source.enabled ? 'Disable' : 'Enable'}
                      </Button>
                    </form>
                  </div>
                </div>
              );
            })}
            {!sources.length ? (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">No sources connected yet.</p>
            ) : null}
          </div>
        </div>
      </section>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="failures-heading">
          <h2 id="failures-heading" className="flex items-center gap-2 text-xl">
            <AlertTriangle className="size-4" /> Recent failures
          </h2>
          <div className="mt-3 divide-y rounded-2xl border bg-card">
            {failedRuns.length ? (
              failedRuns.map((run) => (
                <div key={run.id} className="px-4 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium">{run.source?.name ?? 'Unknown source'}</p>
                    <span className="text-[11px] text-muted-foreground">
                      {formatEventDateTime(run.startedAt.toISOString())}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-danger">{run.error ?? 'No error message.'}</p>
                </div>
              ))
            ) : (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                No failed ingestion runs recorded.
              </p>
            )}
          </div>
        </section>

        <section aria-labelledby="changes-heading">
          <h2 id="changes-heading" className="flex items-center gap-2 text-xl">
            <History className="size-4" /> Update history
          </h2>
          <div className="mt-3 divide-y rounded-2xl border bg-card">
            {changes.length ? (
              changes.map((change) => (
                <div key={change.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm">
                      <Link href={`/events/${change.event.slug}`} className="hover:text-primary">
                        {change.event.title}
                      </Link>
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {CHANGE_LABELS[change.type] ?? change.type}
                      {change.field ? ` · ${change.field}` : ''}
                      {change.note ? ` · ${change.note}` : ''}
                    </p>
                  </div>
                  <span className="text-[11px] text-muted-foreground">
                    {formatEventDateTime(change.detectedAt.toISOString())}
                  </span>
                </div>
              ))
            ) : (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                No event changes recorded yet.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
  hint,
  suffix,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  hint?: string;
  suffix?: string;
}) {
  return (
    <div className="rounded-2xl border bg-card p-4 shadow-soft">
      <div className="flex items-center justify-between">
        <span className="flex size-8 items-center justify-center rounded-lg bg-primary-soft text-primary">{icon}</span>
        {hint ? <span className="text-[10px] text-muted-foreground">{hint}</span> : null}
      </div>
      <p className="mt-3 text-2xl font-semibold">
        {value}
        {suffix}
      </p>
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
