import 'server-only';
import { formatInTimeZone } from 'date-fns-tz';
import { prisma } from '@/lib/db';
import { getEnv } from '@/lib/env';
import { log } from '@/lib/logger';
import {
  classifyEvent,
  extractPrice,
  INGEST_CATEGORY_META,
} from '@/lib/ingest/categories';
import { parseSourceConfig } from '@/lib/ingest/config';
import { safeTimezone } from '@/lib/ingest/dates';
import {
  AUTO_MERGE_CONFIDENCE,
  dedupeConfidence,
  describeReasons,
  REVIEW_CONFIDENCE,
  type DedupeFields,
} from '@/lib/ingest/dedupe';
import { connectorFor } from '@/lib/ingest/registry';
import { cleanText, safeHttpUrl, slugify, summarize } from '@/lib/ingest/sanitize';
import type {
  EventAvailability,
  NormalizedEvent,
  SourceKind,
} from '@/lib/ingest/types';

const HORIZON_DAYS = 120;
const MAX_EVENTS_PER_SOURCE = 300;
/** Rows further apart than this cannot be the same one-off event. */
const DUPLICATE_WINDOW_MS = 36 * 3_600_000;
const MAX_DUPLICATE_CANDIDATES = 25;

export type SyncResult = {
  sourceId: string;
  sourceName: string;
  ok: boolean;
  fetched: number;
  created: number;
  updated: number;
  skipped: number;
  merged?: number;
  queued?: number;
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

const AVAILABILITY_VALUES: EventAvailability[] = [
  'UNKNOWN',
  'AVAILABLE',
  'SOLD_OUT',
  'WAITLIST',
  'CANCELLED',
  'POSTPONED',
  'ENDED',
];

function normalizeAvailability(value: string | null | undefined): EventAvailability {
  const upper = (value ?? '').trim().toUpperCase().replace(/\s+/g, '_');
  return AVAILABILITY_VALUES.includes(upper as EventAvailability)
    ? (upper as EventAvailability)
    : 'AVAILABLE';
}

function money(value: number | null | undefined): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100) / 100;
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

  // Classify from the full listing, not just the connector's guess. The
  // connector's category is only a fallback when the text is inconclusive.
  const classification = classifyEvent({
    title,
    summary,
    description,
    tags: event.tags,
    fallback: event.categorySlug,
  });

  const extracted = extractPrice([title, summary, description].filter(Boolean).join('\n'));
  const priceMin = money(event.priceMin) ?? extracted.priceMin;
  const priceMax = money(event.priceMax) ?? extracted.priceMax;

  return {
    externalId: cleanText(event.externalId, 200),
    title,
    summary,
    description,
    startAt,
    endAt,
    timezone: safeTimezone(cleanText(event.timezone, 64)),
    categorySlug: classification.categorySlug,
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
    sourceUrl: safeHttpUrl(event.sourceUrl),
    organiser: cleanText(event.organiser, 120) || null,
    subcategory: classification.subcategory,
    priceMin,
    priceMax,
    currency: cleanText(event.currency, 3) || 'INR',
    bookingUrl: safeHttpUrl(event.bookingUrl ?? event.sourceUrl),
    ageRestriction: cleanText(event.ageRestriction, 40) || null,
    availability: normalizeAvailability(event.availability),
    tags: event.tags,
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

type ExistingEvent = {
  id: string;
  title: string;
  summary: string;
  description: string;
  startAt: Date;
  endAt: Date;
  timezone: string;
  priceMin: number | null;
  priceMax: number | null;
  venueId: string;
  availability: EventAvailability;
  heroImageUrl: string | null;
  organiser: string | null;
  bookingUrl: string | null;
  sourceId: string | null;
  mergedIntoId: string | null;
};

async function recordChange(
  eventId: string,
  type:
    | 'UPDATED'
    | 'VERIFIED'
    | 'TIME_CHANGED'
    | 'VENUE_CHANGED'
    | 'PRICE_CHANGED'
    | 'SOLD_OUT'
    | 'CANCELLED'
    | 'POSTPONED'
    | 'EXPIRED',
  field: string | null,
  oldValue: unknown,
  newValue: unknown,
  sourceId: string | null,
  note?: string,
) {
  try {
    await prisma.eventChange.create({
      data: {
        eventId,
        type,
        field,
        oldValue: oldValue === undefined ? undefined : (oldValue as object),
        newValue: newValue === undefined ? undefined : (newValue as object),
        sourceId,
        note,
      },
    });
  } catch (error) {
    // An audit failure must never abort an otherwise-good import.
    log('warn', 'ingest.change_log_failed', { error, eventId, type });
  }
}

async function linkSource(
  eventId: string,
  sourceId: string,
  event: NormalizedEvent,
  isPrimary: boolean,
  now: Date,
) {
  try {
    await prisma.eventSourceLink.upsert({
      where: {
        sourceId_sourceEventId: { sourceId, sourceEventId: event.externalId },
      },
      update: {
        eventId,
        sourceUrl: event.sourceUrl,
        sourceTitle: event.title,
        lastSeenAt: now,
        lastVerifiedAt: now,
        isPrimary,
      },
      create: {
        eventId,
        sourceId,
        sourceEventId: event.externalId,
        sourceUrl: event.sourceUrl,
        sourceTitle: event.title,
        isPrimary,
        firstSeenAt: now,
        lastSeenAt: now,
        lastVerifiedAt: now,
      },
    });
  } catch (error) {
    log('warn', 'ingest.source_link_failed', {
      error,
      eventId,
      sourceId,
      externalId: event.externalId,
    });
  }
}

function toDedupeFields(row: {
  title: string;
  description: string;
  organiser: string | null;
  startAt: Date;
  endAt: Date;
  venue: { name: string; city: string; lat: number | null; lng: number | null };
}): DedupeFields {
  return {
    title: row.title,
    description: row.description,
    organiser: row.organiser,
    venueName: row.venue.name,
    city: row.venue.city,
    lat: row.venue.lat,
    lng: row.venue.lng,
    startAt: row.startAt,
    endAt: row.endAt,
  };
}

/**
 * Merge a duplicate listing into its canonical event. Source links and the
 * original rows are preserved; the duplicate is hidden from browse, never
 * deleted, so provenance stays auditable.
 */
export async function mergeDuplicateEvents(
  primaryId: string,
  duplicateId: string,
  confidence: number,
  reasons: unknown,
  note = 'Merged duplicate listings',
): Promise<boolean> {
  if (primaryId === duplicateId) return false;

  const [primary, duplicate] = await Promise.all([
    prisma.event.findUnique({ where: { id: primaryId } }),
    prisma.event.findUnique({ where: { id: duplicateId } }),
  ]);
  if (!primary || !duplicate) return false;
  if (duplicate.mergedIntoId) return false;

  const fill: Record<string, unknown> = {};
  if (!primary.heroImageUrl && duplicate.heroImageUrl) fill.heroImageUrl = duplicate.heroImageUrl;
  if (!primary.organiser && duplicate.organiser) fill.organiser = duplicate.organiser;
  if (!primary.bookingUrl && duplicate.bookingUrl) fill.bookingUrl = duplicate.bookingUrl;
  if (primary.priceMin === null && duplicate.priceMin !== null) {
    fill.priceMin = duplicate.priceMin;
    fill.priceMax = duplicate.priceMax;
  }
  if (!primary.ageRestriction && duplicate.ageRestriction) {
    fill.ageRestriction = duplicate.ageRestriction;
  }
  if (duplicate.description.length > primary.description.length * 1.4) {
    fill.description = duplicate.description;
  }

  if (Object.keys(fill).length > 0) {
    await prisma.event.update({ where: { id: primaryId }, data: fill });
  }

  await prisma.eventSourceLink.updateMany({
    where: { eventId: duplicateId },
    data: { eventId: primaryId, isPrimary: false },
  });
  await prisma.event.update({
    where: { id: duplicateId },
    data: { mergedIntoId: primaryId, isPublished: false },
  });
  await prisma.duplicateCandidate.upsert({
    where: { eventId_candidateId: { eventId: primaryId, candidateId: duplicateId } },
    update: { status: 'MERGED', confidence, reasons: reasons as object, reviewedAt: new Date() },
    create: {
      eventId: primaryId,
      candidateId: duplicateId,
      confidence,
      reasons: reasons as object,
      status: 'MERGED',
      reviewedAt: new Date(),
    },
  });
  await recordChange(
    primaryId,
    'UPDATED',
    null,
    null,
    { mergedEventId: duplicateId, confidence },
    duplicate.sourceId,
    note,
  );
  return true;
}

/** Compare the new listing to nearby events and queue or auto-merge a match. */
async function resolveDuplicates(
  eventId: string,
  sourceId: string,
  event: NormalizedEvent,
): Promise<'merged' | 'queued' | null> {
  try {
    const windowStart = new Date(event.startAt.getTime() - DUPLICATE_WINDOW_MS);
    const windowEnd = new Date(event.startAt.getTime() + DUPLICATE_WINDOW_MS);
    const rows = await prisma.event.findMany({
      where: {
        id: { not: eventId },
        mergedIntoId: null,
        isPublished: true,
        startAt: { gte: windowStart, lte: windowEnd },
        venue: { is: { city: { equals: event.venue.city, mode: 'insensitive' } } },
      },
      select: {
        id: true,
        sourceId: true,
        title: true,
        description: true,
        organiser: true,
        startAt: true,
        endAt: true,
        venue: { select: { name: true, city: true, lat: true, lng: true } },
      },
      take: MAX_DUPLICATE_CANDIDATES,
    });

    const incoming: DedupeFields = {
      title: event.title,
      description: event.description,
      organiser: event.organiser,
      venueName: event.venue.name,
      city: event.venue.city,
      lat: event.venue.lat,
      lng: event.venue.lng,
      startAt: event.startAt,
      endAt: event.endAt,
    };

    let best: { row: (typeof rows)[number]; confidence: number; reasons: unknown } | null = null;
    for (const row of rows) {
      if (row.sourceId === sourceId) continue;
      const score = dedupeConfidence(toDedupeFields(row), incoming);
      if (score.confidence > (best?.confidence ?? 0)) {
        best = { row, confidence: score.confidence, reasons: score.reasons };
      }
    }

    if (!best) return null;

    if (best.confidence >= AUTO_MERGE_CONFIDENCE) {
      const merged = await mergeDuplicateEvents(
        best.row.id,
        eventId,
        best.confidence,
        best.reasons,
        `Auto-merged (${describeReasons(best.reasons as never)})`,
      );
      if (merged) return 'merged';
    }

    if (best.confidence >= REVIEW_CONFIDENCE) {
      await prisma.duplicateCandidate.upsert({
        where: {
          eventId_candidateId: { eventId: best.row.id, candidateId: eventId },
        },
        update: {
          confidence: best.confidence,
          reasons: best.reasons as object,
          status: 'PENDING',
        },
        create: {
          eventId: best.row.id,
          candidateId: eventId,
          confidence: best.confidence,
          reasons: best.reasons as object,
        },
      });
      return 'queued';
    }
  } catch (error) {
    log('warn', 'ingest.dedupe_failed', { error, eventId });
  }
  return null;
}

async function upsertEvent(
  sourceId: string,
  event: NormalizedEvent,
  now: Date,
): Promise<'created' | 'updated' | 'merged' | 'queued'> {
  const [categoryId, venueId] = await Promise.all([
    categoryIdFor(event.categorySlug),
    venueIdFor(event),
  ]);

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
    organiser: event.organiser ?? null,
    subcategory: event.subcategory ?? null,
    priceMin: event.priceMin ?? null,
    priceMax: event.priceMax ?? null,
    currency: event.currency ?? 'INR',
    bookingUrl: event.bookingUrl ?? null,
    ageRestriction: event.ageRestriction ?? null,
    availability: event.availability ?? 'AVAILABLE',
    ingestedAt: now,
    lastSeenAt: now,
    lastVerifiedAt: now,
  };

  const existing = (await prisma.event.findUnique({
    where: { sourceId_externalId: { sourceId, externalId: event.externalId } },
    select: {
      id: true,
      title: true,
      summary: true,
      description: true,
      startAt: true,
      endAt: true,
      timezone: true,
      priceMin: true,
      priceMax: true,
      venueId: true,
      availability: true,
      heroImageUrl: true,
      organiser: true,
      bookingUrl: true,
      sourceId: true,
      mergedIntoId: true,
    },
  })) as ExistingEvent | null;

  if (existing?.mergedIntoId) {
    // This listing was merged into a canonical event. Keep the hidden row's
    // data current (it still owns the source key) but let the surviving event
    // carry the public status, so a later source sync cannot resurrect it.
    const target = await prisma.event.findUnique({
      where: { id: existing.mergedIntoId },
      select: { id: true, startAt: true, endAt: true, availability: true },
    });
    if (target) {
      await prisma.event.update({
        where: { id: existing.id },
        data: { ...data, isPublished: false, mergedIntoId: target.id },
      });
      await prisma.event.update({
        where: { id: target.id },
        data: {
          startAt: data.startAt,
          endAt: data.endAt,
          availability: data.availability,
          lastSeenAt: now,
          lastVerifiedAt: now,
        },
      });
      await linkSource(target.id, sourceId, event, false, now);

      if (target.availability !== data.availability) {
        await recordChange(
          target.id,
          'UPDATED',
          'availability',
          target.availability,
          data.availability,
          sourceId,
          'Refreshed via merged source',
        );
      }
      if (Math.abs(target.startAt.getTime() - data.startAt.getTime()) > 60_000) {
        await recordChange(
          target.id,
          'TIME_CHANGED',
          'startAt',
          target.startAt.toISOString(),
          data.startAt.toISOString(),
          sourceId,
          'Refreshed via merged source',
        );
      }
      return 'merged';
    }
  }

  if (existing) {
    const changes: Array<{
      type: 'TIME_CHANGED' | 'VENUE_CHANGED' | 'PRICE_CHANGED' | 'UPDATED' | 'CANCELLED' | 'POSTPONED' | 'SOLD_OUT';
      field: string;
      oldValue: unknown;
      newValue: unknown;
    }> = [];

    if (Math.abs(existing.startAt.getTime() - event.startAt.getTime()) > 60_000) {
      changes.push({
        type: 'TIME_CHANGED',
        field: 'startAt',
        oldValue: existing.startAt.toISOString(),
        newValue: event.startAt.toISOString(),
      });
    }
    if (existing.venueId !== venueId) {
      changes.push({ type: 'VENUE_CHANGED', field: 'venueId', oldValue: existing.venueId, newValue: venueId });
    }
    if (existing.priceMin !== data.priceMin || existing.priceMax !== data.priceMax) {
      changes.push({
        type: 'PRICE_CHANGED',
        field: 'price',
        oldValue: { min: existing.priceMin, max: existing.priceMax },
        newValue: { min: data.priceMin, max: data.priceMax },
      });
    }
    if (existing.availability !== data.availability) {
      const availabilityType =
        data.availability === 'CANCELLED'
          ? 'CANCELLED'
          : data.availability === 'POSTPONED'
            ? 'POSTPONED'
            : data.availability === 'SOLD_OUT'
              ? 'SOLD_OUT'
              : 'UPDATED';
      changes.push({
        type: availabilityType,
        field: 'availability',
        oldValue: existing.availability,
        newValue: data.availability,
      });
    }
    if (
      existing.title !== data.title ||
      existing.summary !== data.summary ||
      existing.description !== data.description
    ) {
      changes.push({
        type: 'UPDATED',
        field: 'listing',
        oldValue: { title: existing.title, summary: existing.summary },
        newValue: { title: data.title, summary: data.summary },
      });
    }

    await prisma.event.update({ where: { id: existing.id }, data });
    await linkSource(existing.id, sourceId, event, existing.sourceId === sourceId, now);
    for (const change of changes) {
      await recordChange(
        existing.id,
        change.type,
        change.field,
        change.oldValue,
        change.newValue,
        sourceId,
      );
    }
    return 'updated';
  }

  const created = await prisma.event.create({
    data: {
      ...data,
      slug: await uniqueSlug(event),
      sourceId,
      externalId: event.externalId,
    },
    select: { id: true },
  });

  await linkSource(created.id, sourceId, event, true, now);
  await recordChange(created.id, 'VERIFIED', null, null, { source: sourceId }, sourceId, 'First imported');

  const duplicate = await resolveDuplicates(created.id, sourceId, event);
  if (duplicate) return duplicate;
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
  let merged = 0;
  let queued = 0;

  try {
    parseSourceConfig(kind, source.config); // fail before network work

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
        const result = await upsertEvent(source.id, event, startedAt);
        if (result === 'created') created += 1;
        else if (result === 'updated') updated += 1;
        else if (result === 'merged') merged += 1;
        else queued += 1;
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
      merged,
      queued,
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
