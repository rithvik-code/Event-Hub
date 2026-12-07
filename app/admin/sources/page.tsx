import type { Metadata } from 'next';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Globe2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Rss,
} from 'lucide-react';
import { AdminDeleteSource } from '@/components/admin-delete-source';
import { AdminSourceForm } from '@/components/admin-source-form';
import {
  syncAllEventSourcesAction,
  syncEventSourceAction,
  toggleEventSourceAction,
} from '@/app/actions/sources';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { prisma } from '@/lib/db';
import { getEnv } from '@/lib/env';
import { requireAdminPage } from '@/lib/guards';
import { relativeTime } from '@/lib/format';
import { sourceConfigSummary } from '@/lib/ingest/config';
import {
  connectorRequirement,
  isConnectorConfigured,
} from '@/lib/ingest/registry';
import type { SourceKind } from '@/lib/ingest/types';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Event sources',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

const KIND_LABELS: Record<SourceKind, string> = {
  TICKETMASTER: 'Ticketmaster',
  SEATGEEK: 'SeatGeek',
  EVENTBRITE: 'Eventbrite',
  ICS: 'ICS feed',
  DEVFOLIO: 'Devfolio',
};

export default async function AdminSourcesPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  await requireAdminPage();

  const [sources, ingestedEvents, totalSources, enabledSources, failingSources] = await Promise.all([
    prisma.eventSource.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        kind: true,
        config: true,
        enabled: true,
        lastSyncedAt: true,
        lastError: true,
        createdAt: true,
        _count: { select: { events: true } },
        runs: {
          orderBy: { startedAt: 'desc' },
          take: 1,
          select: {
            status: true,
            startedAt: true,
            finishedAt: true,
            fetched: true,
            created: true,
            updated: true,
            skipped: true,
            error: true,
          },
        },
      },
    }),
    prisma.event.count({ where: { sourceId: { not: null } } }),
    prisma.eventSource.count(),
    prisma.eventSource.count({ where: { enabled: true } }),
    prisma.eventSource.count({ where: { lastError: { not: null } } }),
  ]);

  const env = getEnv();
  const connectorEnv = {
    TICKETMASTER_API_KEY: env.TICKETMASTER_API_KEY,
    SEATGEEK_CLIENT_ID: env.SEATGEEK_CLIENT_ID,
    EVENTBRITE_TOKEN: env.EVENTBRITE_TOKEN,
    ICS_ALLOWED_HOSTS: env.ICS_ALLOWED_HOSTS,
  };

  const created = first(params.created) === '1';
  const saved = first(params.saved) === '1';
  const deleted = first(params.deleted) === '1';
  const error = first(params.error);
  const sync = first(params.sync);

  return (
    <div className="container-page py-10 sm:py-12">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4" /> Admin
          </Link>
          <h1 className="mt-3 text-3xl sm:text-4xl">Event sources</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            Pull public events from ticketing platforms and calendar feeds. Imported events are
            published automatically, deduplicated per source, and marked with their source.
          </p>
        </div>
        <form action={syncAllEventSourcesAction} className="self-start">
          <Button type="submit" variant="outline" className="gap-2" disabled={sources.length === 0}>
            <RefreshCw className="size-4" /> Sync all
          </Button>
        </form>
      </div>

      {created ? <Notice tone="success">Source added. Run a sync to import events.</Notice> : null}
      {saved ? <Notice tone="success">Source updated.</Notice> : null}
      {deleted ? <Notice tone="success">Source and its imported events were deleted.</Notice> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {sync === 'ok' ? (
        <Notice tone="success">
          Sync finished: {first(params.fetched) ?? 0} fetched, {first(params.created) ?? 0} created,{' '}
          {first(params.updated) ?? 0} updated, {first(params.skipped) ?? 0} skipped.
        </Notice>
      ) : null}
      {sync === 'all' ? (
        <Notice tone={Number(first(params.failed) ?? 0) > 0 ? 'warning' : 'success'}>
          Synced {first(params.sources) ?? 0} source(s): {first(params.fetched) ?? 0} fetched,{' '}
          {first(params.created) ?? 0} created, {first(params.updated) ?? 0} updated,{' '}
          {first(params.skipped) ?? 0} skipped
          {Number(first(params.failed) ?? 0) > 0
            ? `, ${first(params.failed)} failed — see the source below.`
            : '.'}
        </Notice>
      ) : null}

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Imported events" value={ingestedEvents} hint="linked to a source" />
        <Stat label="Sources" value={totalSources} hint={`${enabledSources} enabled`} />
        <Stat label="Failing sources" value={failingSources} hint="check the last error" />
        <Stat
          label="Connectors ready"
          value={
            (['TICKETMASTER', 'SEATGEEK', 'EVENTBRITE', 'ICS', 'DEVFOLIO'] as SourceKind[]).filter(
              (kind) => isConnectorConfigured(kind, connectorEnv),
            ).length
          }
          hint="server keys / allowlist"
        />
      </div>

      <section className="mt-8 rounded-2xl border bg-card p-5 shadow-soft" aria-labelledby="add-source">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
            <Plus className="size-4" />
          </span>
          <div>
            <h2 id="add-source" className="text-lg">
              Add a source
            </h2>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              API connectors need their server key. ICS feeds need their host in{' '}
              <code className="rounded bg-secondary px-1 py-0.5 text-xs">ICS_ALLOWED_HOSTS</code>.
              Devfolio needs nothing.
            </p>
          </div>
        </div>
        <div className="mt-5">
          <AdminSourceForm />
        </div>
      </section>

      <section className="mt-8" aria-labelledby="source-list">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 id="source-list" className="text-xl">
              Configured sources
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Sync runs are recorded with counts and errors for each source.
            </p>
          </div>
          <div className="hidden flex-wrap gap-1.5 sm:flex">
            {(['TICKETMASTER', 'SEATGEEK', 'EVENTBRITE', 'ICS', 'DEVFOLIO'] as SourceKind[]).map(
              (kind) => (
                <Badge
                  key={kind}
                  variant={isConnectorConfigured(kind, connectorEnv) ? 'success' : 'secondary'}
                  title={
                    isConnectorConfigured(kind, connectorEnv)
                      ? `${KIND_LABELS[kind]} is configured`
                      : `${KIND_LABELS[kind]} needs ${connectorRequirement(kind)}`
                  }
                >
                  {KIND_LABELS[kind]}
                </Badge>
              ),
            )}
          </div>
        </div>

        {sources.length === 0 ? (
          <div className="mt-4 rounded-2xl border bg-card p-8 text-center">
            <span className="mx-auto flex size-11 items-center justify-center rounded-full bg-secondary text-muted-foreground">
              <Globe2 className="size-5" />
            </span>
            <p className="mt-3 font-medium">No sources yet</p>
            <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-muted-foreground">
              Add a Ticketmaster, SeatGeek, Eventbrite, Devfolio, or ICS source above. You can add
              several sources for different cities or neighborhoods.
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {sources.map((source) => {
              const kind = source.kind as SourceKind;
              const configured = isConnectorConfigured(kind, connectorEnv);
              const latest = source.runs[0];
              return (
                <article key={source.id} className="rounded-2xl border bg-card p-4 shadow-soft sm:p-5">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-base font-semibold">{source.name}</h3>
                        <Badge variant="outline">{KIND_LABELS[kind]}</Badge>
                        <Badge variant={source.enabled ? 'success' : 'secondary'}>
                          {source.enabled ? 'Enabled' : 'Paused'}
                        </Badge>
                        <Badge variant={configured ? 'success' : 'warning'}>
                          {configured ? 'Connector ready' : `Needs ${connectorRequirement(kind)}`}
                        </Badge>
                        {source.lastError ? (
                          <Badge variant="danger" className="gap-1">
                            <AlertTriangle className="size-3" /> Last sync failed
                          </Badge>
                        ) : null}
                      </div>
                      <p className="mt-1.5 truncate text-xs text-muted-foreground">
                        {sourceConfigSummary(kind, source.config)}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        <span>{source._count.events} imported events</span>
                        <span>
                          {source.lastSyncedAt
                            ? `Last sync ${relativeTime(source.lastSyncedAt)}`
                            : 'Never synced'}
                        </span>
                        {latest ? (
                          <span>
                            Last run: {latest.status.toLowerCase()} · {latest.fetched} fetched ·{' '}
                            {latest.created} created · {latest.updated} updated · {latest.skipped}{' '}
                            skipped
                          </span>
                        ) : null}
                      </div>
                      {source.lastError ? (
                        <p className="mt-2 rounded-lg bg-danger-soft px-3 py-2 text-xs leading-5 text-danger">
                          {source.lastError}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <form action={syncEventSourceAction}>
                        <input type="hidden" name="sourceId" value={source.id} />
                        <Button type="submit" size="sm" variant="outline" className="gap-1.5">
                          <RefreshCw className="size-3.5" /> Sync now
                        </Button>
                      </form>
                      <form action={toggleEventSourceAction}>
                        <input type="hidden" name="sourceId" value={source.id} />
                        <input type="hidden" name="enabled" value={String(!source.enabled)} />
                        <Button type="submit" size="sm" variant="ghost" className="gap-1.5">
                          {source.enabled ? (
                            <>
                              <Pause className="size-3.5" /> Pause
                            </>
                          ) : (
                            <>
                              <Play className="size-3.5" /> Enable
                            </>
                          )}
                        </Button>
                      </form>
                      <AdminDeleteSource sourceId={source.id} name={source.name} />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <div className="mt-8 flex flex-wrap items-center gap-3 rounded-2xl border bg-secondary/30 p-4 text-sm">
        <Rss className="size-4 text-primary" />
        <span className="text-muted-foreground">
          Scheduled syncs: call <code className="rounded bg-background px-1 py-0.5 text-xs">/api/cron/ingest</code>{' '}
          with your <code className="rounded bg-background px-1 py-0.5 text-xs">CRON_SECRET</code>.
        </span>
        <Link href="/events" className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'ml-auto')}>
          View public calendar
        </Link>
      </div>
    </div>
  );
}

function Notice({ tone, children }: { tone: 'success' | 'warning' | 'danger'; children: React.ReactNode }) {
  const styles = {
    success: 'border-success/25 bg-success-soft text-success',
    warning: 'border-warning/25 bg-warning-soft text-warning',
    danger: 'border-danger/25 bg-danger-soft text-danger',
  }[tone];
  const Icon = tone === 'success' ? CheckCircle2 : AlertTriangle;

  return (
    <div className={cn('mt-5 flex items-start gap-2 rounded-xl border px-4 py-3 text-sm', styles)}>
      <Icon className="mt-0.5 size-4 shrink-0" />
      <p className="leading-6">{children}</p>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: number; hint: string }) {
  return (
    <div className="rounded-xl border bg-card p-4 shadow-soft">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}
