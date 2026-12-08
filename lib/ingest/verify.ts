import 'server-only';
import { prisma } from '@/lib/db';
import { log } from '@/lib/logger';
import { syncSource, type SyncResult } from '@/lib/ingest/run';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/**
 * Adaptive verification cadence. The closer an event is, the more often its
 * source is re-read: a change to tonight's gig matters, a change to a gig in
 * six weeks can wait. Returned as the next time the event is due for a check.
 */
export function nextVerificationDue(startAt: Date, now: Date): Date {
  const hoursUntil = (startAt.getTime() - now.getTime()) / HOUR;
  if (hoursUntil <= 0) return now; // already started: verify on the next pass
  if (hoursUntil <= 24) return new Date(now.getTime() + 6 * HOUR);
  if (hoursUntil <= 7 * 24) return new Date(now.getTime() + DAY);
  if (hoursUntil <= 30 * 24) return new Date(now.getTime() + 3 * DAY);
  return new Date(now.getTime() + 7 * DAY);
}

/** True when an event's last check is older than its adaptive interval. */
export function needsVerification(
  event: { startAt: Date; lastVerifiedAt: Date | null },
  now: Date,
): boolean {
  if (!event.lastVerifiedAt) return true;
  const dueAt = nextVerificationDue(event.startAt, event.lastVerifiedAt);
  return dueAt.getTime() <= now.getTime();
}

/**
 * Sync the sources that own soonest-approaching events. A source with nothing
 * inside the next 7 days is refreshed weekly; one with an event tomorrow is
 * refreshed on every run (intended to be hourly or daily).
 */
export async function sourcesDueForSync(now = new Date()): Promise<string[]> {
  const sources = await prisma.eventSource.findMany({
    where: { enabled: true },
    select: {
      id: true,
      lastSyncedAt: true,
      events: {
        where: { mergedIntoId: null, startAt: { gte: now } },
        select: { startAt: true },
        orderBy: { startAt: 'asc' },
        take: 1,
      },
    },
  });

  return sources
    .filter((source) => {
      if (!source.lastSyncedAt) return true;
      const soonest = source.events[0]?.startAt;
      const elapsed = now.getTime() - source.lastSyncedAt.getTime();
      if (!soonest) return elapsed >= 7 * DAY;
      const hoursUntil = (soonest.getTime() - now.getTime()) / HOUR;
      if (hoursUntil <= 24) return elapsed >= 6 * HOUR;
      if (hoursUntil <= 7 * 24) return elapsed >= DAY;
      if (hoursUntil <= 30 * 24) return elapsed >= 3 * DAY;
      return elapsed >= 7 * DAY;
    })
    .map((source) => source.id);
}

/**
 * Close out events that have finished. This is the only status the engine
 * infers without the source's word: an end time in the past is a fact.
 */
export async function expirePastEvents(now = new Date()): Promise<number> {
  const stale = await prisma.event.findMany({
    where: {
      endAt: { lt: now },
      availability: { notIn: ['ENDED'] },
      mergedIntoId: null,
    },
    select: { id: true, availability: true, startAt: true, endAt: true },
    take: 500,
  });

  for (const event of stale) {
    await prisma.event.update({
      where: { id: event.id },
      data: { availability: 'ENDED' },
    });
    try {
      await prisma.eventChange.create({
        data: {
          eventId: event.id,
          type: 'EXPIRED',
          field: 'availability',
          oldValue: event.availability,
          newValue: 'ENDED',
          note: 'Event end time passed',
        },
      });
    } catch (error) {
      log('warn', 'verify.expire_audit_failed', { error, eventId: event.id });
    }
  }

  return stale.length;
}

export type VerificationResult = {
  expired: number;
  synced: SyncResult[];
};

/** One verification pass: re-sync due sources, then close finished events. */
export async function verifyEvents(now = new Date()): Promise<VerificationResult> {
  const due = await sourcesDueForSync(now);
  const synced: SyncResult[] = [];

  for (const sourceId of due) {
    try {
      synced.push(await syncSource(sourceId));
    } catch (error) {
      log('warn', 'verify.source_failed', { error, sourceId });
    }
  }

  const expired = await expirePastEvents(now);
  return { expired, synced };
}

export type SourceReliability = {
  sourceId: string;
  name: string;
  runs: number;
  successes: number;
  failures: number;
  reliability: number;
  lastSyncedAt: Date | null;
  lastError: string | null;
};

/** Rolling reliability from the last 30 runs per source. */
export async function sourceReliability(): Promise<SourceReliability[]> {
  const sources = await prisma.eventSource.findMany({
    select: {
      id: true,
      name: true,
      lastSyncedAt: true,
      lastError: true,
      runs: {
        select: { status: true },
        orderBy: { startedAt: 'desc' },
        take: 30,
      },
    },
    orderBy: { name: 'asc' },
  });

  return sources.map((source) => {
    const runs = source.runs.length;
    const successes = source.runs.filter((run) => run.status === 'SUCCESS').length;
    const failures = source.runs.filter((run) => run.status === 'FAILED').length;
    return {
      sourceId: source.id,
      name: source.name,
      runs,
      successes,
      failures,
      reliability: runs === 0 ? 1 : successes / runs,
      lastSyncedAt: source.lastSyncedAt,
      lastError: source.lastError,
    };
  });
}
