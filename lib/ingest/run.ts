import 'server-only';
import { formatInTimeZone } from 'date-fns-tz';
import { prisma } from '@/lib/db';
import { getEnv } from '@/lib/env';
import { log } from '@/lib/logger';
import { INGEST_CATEGORY_META } from '@/lib/ingest/categories';
import { parseSourceConfig } from '@/lib/ingest/config';
import { safeTimezone } from '@/lib/ingest/dates';
import { connectorFor } from '@/lib/ingest/registry';
import { cleanText, slugify, summarize } from '@/lib/ingest/sanitize';
import type { NormalizedEvent, SourceKind } from '@/lib/ingest/types';

const HORIZON_DAYS = 120;
const MAX_EVENTS_PER_SOURCE = 300;

export type SyncResult = {
  sourceId: string;
  sourceName: string;
  ok: boolean;
  fetched: number;
  created: number;
  updated: number;
  skipped: number;
  error?: string;
};

function connectorEnv() {
  const env = getEnv();
  return {
    TICKETMASTER_API_KEY: env.TICKETMASTER_API_KEY,
    SEATGEEK_CLIENT_ID: env.SEATGEEK_CLIENT_ID,
    EVENTBRITE_TOKEN: env.EVENTBRITE_TOKEN,
    ICS_ALLOWED_HOSTS: env.ICS_ALLOWED_HOSTS,
  };
}

function validateEvent(event: NormalizedEvent, now: Date, horizon: Date): NormalizedEvent | null {
  const title = cleanText(event.title, 140);
  if (title.length < 3) return null;
  if (!(event.startAt instanceof Date) || Number.isNaN(event.startAt.getTime())) return null;
  if (!(event.endAt instanceof Date) || Number.isNaN(event.endAt.getTime())) return null;

  const startAt = event.startAt;
  const endAt =
    event.endAt.getTime() > startAt.getTime()
      ? event.endAt
      : new Date(startAt.getTime() + 2 * 3_600_000);

  if (endAt.getTime() < now.getTime() - 3_600_000) return null;
  if (startAt.getTime() > horizon.getTime()) return null;

  const description = cleanText(event.description, 20_000) || title;
  const summary = cleanText(event.summary, 300) || summarize(description, 180) || title;

  const venueName = cleanText(event.venue.name, 120) || 'Venue to be announced';
  const city = cleanText(event.venue.city, 80);
  if (!city) return null;

  const lat = event.venue.lat;
  const lng = event.venue.lng;
  const validLat = typeof lat === 'number' && Number.isFinite(lat) && lat >= -90 && lat <= 90;
  const validLng = typeof lng === 'number' && Number.isFinite(lng) && lng >= -180 && lng <= 180;

  return {
    externalId: cleanText(event.externalId, 200),
    title,
    summary,
    description,
    startAt,
    endAt,
    timezone: safeTimezone(cleanText(event.timezone, 64)),
    categorySlug: event.categorySlug,
    venue: {
      name: venueName,
      addressLine: cleanText(event.venue.addressLine, 200) || venueName,
      city,
      region: cleanText(event.venue.region, 40),
      postalCode: cleanText(event.venue.postalCode, 20),
      lat: validLat ? lat : null,
      lng: validLng ? lng : null,
    },
    heroImageUrl: event.heroImageUrl,
    sourceUrl: event.sourceUrl,
  };
}

async function uniqueSlug(event: NormalizedEvent): Promise<string> {
  const date = formatInTimeZone(event.startAt, event.timezone, 'yyyy-MM-dd');
  const base =
    slugify(`${event.title}-${date}-${event.venue.city}`).slice(0, 90) ||
    `event-${Date.now().toString(36)}`;

  let candidate = base;
  for (let suffix = 2; suffix < 100; suffix += 1) {
    const existing = await prisma.event.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });
    if (!existing) return candidate;
    candidate = `${base}-${suffix}`;
  }
  return `${base}-${Date.now().toString(36)}`;
}

async function categoryIdFor(slug: NormalizedEvent['categorySlug']): Promise<string> {
  const meta = INGEST_CATEGORY_META[slug];
  const category = await prisma.category.upsert({
    where: { slug },
    update: {},
    create: { slug, name: meta.name, color: meta.color },
    select: { id: true },
  });
  return category.id;
}

async function venueIdFor(event: NormalizedEvent): Promise<string> {
  const existing = await prisma.venue.findFirst({
    where: {
      name: { equals: event.venue.name, mode: 'insensitive' },
      city: { equals: event.venue.city, mode: 'insensitive' },
    },
    select: { id: true, lat: true, lng: true },
  });

  if (existing) {
    if (existing.lat === null || existing.lng === null) {
      if (event.venue.lat !== null && event.venue.lng !== null) {
        await prisma.venue.update({
          where: { id: existing.id },
          data: { lat: event.venue.lat, lng: event.venue.lng },
        });
      }
    }
    return existing.id;
  }

  const created = await prisma.venue.create({
    data: {
      name: event.venue.name,
      addressLine: event.venue.addressLine,
      city: event.venue.city,
      region: event.venue.region,
      postalCode: event.venue.postalCode,
      lat: event.venue.lat,
      lng: event.venue.lng,
    },
    select: { id: true },
  });
  return created.id;
}

async function upsertEvent(
  sourceId: string,
  event: NormalizedEvent,
): Promise<'created' | 'updated'> {
  const [categoryId, venueId] = await Promise.all([categoryIdFor(event.categorySlug), venueIdFor(event)]);

  const data = {
    title: event.title,
    summary: event.summary,
    description: event.description,
    startAt: event.startAt,
    endAt: event.endAt,
    timezone: event.timezone,
    categoryId,
    venueId,
    isVip: false,
    isPublished: true,
    heroImageUrl: event.heroImageUrl,
    sourceUrl: event.sourceUrl,
    ingestedAt: new Date(),
  };

  const existing = await prisma.event.findUnique({
    where: { sourceId_externalId: { sourceId, externalId: event.externalId } },
    select: { id: true },
  });

  if (existing) {
    await prisma.event.update({ where: { id: existing.id }, data });
    return 'updated';
  }

  await prisma.event.create({
    data: {
      ...data,
      slug: await uniqueSlug(event),
      sourceId,
      externalId: event.externalId,
    },
  });
  return 'created';
}

export async function syncSource(sourceId: string): Promise<SyncResult> {
  const source = await prisma.eventSource.findUnique({
    where: { id: sourceId },
    select: { id: true, name: true, kind: true, config: true },
  });
  if (!source) throw new Error('Event source not found.');

  const kind = source.kind as SourceKind;
  const startedAt = new Date();
  const run = await prisma.ingestRun.create({
    data: { sourceId: source.id, status: 'RUNNING', startedAt },
    select: { id: true },
  });

  let fetched = 0;
  let created = 0;
  let updated = 0;
  let skipped = 0;

  try {
    const parsed = parseSourceConfig(kind, source.config);
    void parsed; // validated above; connectors parse their own typed config

    const connector = connectorFor(kind);
    const events = await connector.fetchEvents(source.config, {
      now: startedAt,
      horizonDays: HORIZON_DAYS,
      fetchImpl: fetch,
      env: connectorEnv(),
    });

    fetched = events.length;
    const horizon = new Date(startedAt.getTime() + HORIZON_DAYS * 86_400_000);
    const seen = new Set<string>();

    for (const raw of events.slice(0, MAX_EVENTS_PER_SOURCE)) {
      const event = validateEvent(raw, startedAt, horizon);
      if (!event || !event.externalId || seen.has(event.externalId)) {
        skipped += 1;
        continue;
      }
      seen.add(event.externalId);

      try {
        const result = await upsertEvent(source.id, event);
        if (result === 'created') created += 1;
        else updated += 1;
      } catch (error) {
        skipped += 1;
        log('warn', 'ingest.event_failed', {
          error,
          sourceId: source.id,
          externalId: event.externalId,
        });
      }
    }

    const status = skipped > 0 ? 'PARTIAL' : 'SUCCESS';
    await prisma.ingestRun.update({
      where: { id: run.id },
      data: { status, finishedAt: new Date(), fetched, created, updated, skipped },
    });
    await prisma.eventSource.update({
      where: { id: source.id },
      data: { lastSyncedAt: new Date(), lastError: null },
    });

    return {
      sourceId: source.id,
      sourceName: source.name,
      ok: true,
      fetched,
      created,
      updated,
      skipped,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Event sync failed.';
    log('error', 'ingest.source_failed', { error, sourceId: source.id, kind });

    await prisma.ingestRun.update({
      where: { id: run.id },
      data: {
        status: 'FAILED',
        finishedAt: new Date(),
        fetched,
        created,
        updated,
        skipped,
        error: message.slice(0, 500),
      },
    });
    await prisma.eventSource.update({
      where: { id: source.id },
      data: { lastSyncedAt: new Date(), lastError: message.slice(0, 500) },
    });

    return {
      sourceId: source.id,
      sourceName: source.name,
      ok: false,
      fetched,
      created,
      updated,
      skipped,
      error: message,
    };
  }
}

export async function syncAllSources(): Promise<SyncResult[]> {
  const sources = await prisma.eventSource.findMany({
    where: { enabled: true },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });

  const results: SyncResult[] = [];
  for (const source of sources) {
    try {
      results.push(await syncSource(source.id));
    } catch (error) {
      results.push({
        sourceId: source.id,
        sourceName: source.id,
        ok: false,
        fetched: 0,
        created: 0,
        updated: 0,
        skipped: 0,
        error: error instanceof Error ? error.message : 'Event sync failed.',
      });
    }
  }
  return results;
}
