import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NormalizedEvent } from '@/lib/ingest/types';

const mocks = vi.hoisted(() => ({
  prisma: {
    eventSource: { findUnique: vi.fn(), update: vi.fn() },
    ingestRun: { create: vi.fn(), update: vi.fn() },
    event: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
    category: { upsert: vi.fn() },
    venue: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
    eventSourceLink: { upsert: vi.fn() },
    eventChange: { create: vi.fn() },
    duplicateCandidate: { upsert: vi.fn() },
  },
  connector: { fetchEvents: vi.fn() },
}));

vi.mock('@/lib/db', () => ({ prisma: mocks.prisma }));
vi.mock('@/lib/env', () => ({
  getEnv: () => ({
    TICKETMASTER_API_KEY: undefined,
    SEATGEEK_CLIENT_ID: undefined,
    EVENTBRITE_TOKEN: undefined,
    ICS_ALLOWED_HOSTS: 'example.org',
  }),
}));
vi.mock('@/lib/ingest/registry', () => ({ connectorFor: () => mocks.connector }));
vi.mock('@/lib/logger', () => ({ log: vi.fn() }));

import { syncSource } from '@/lib/ingest/run';

const NOW = Date.now();

function makeEvent(overrides: Partial<NormalizedEvent> = {}): NormalizedEvent {
  return {
    externalId: 'ext-1',
    title: 'Jazz Night',
    summary: 'Live jazz in the neighborhood.',
    description: 'A cozy evening of live jazz.',
    startAt: new Date(NOW + 3 * 86_400_000),
    endAt: new Date(NOW + 3 * 86_400_000 + 2 * 3_600_000),
    timezone: 'America/Los_Angeles',
    categorySlug: 'music',
    venue: {
      name: 'Alberta Street Hall',
      addressLine: '1730 NE Alberta St',
      city: 'Portland',
      region: 'OR',
      postalCode: '97211',
      lat: 45.559,
      lng: -122.646,
    },
    heroImageUrl: 'https://images.unsplash.com/photo-1',
    sourceUrl: 'https://example.org/events/jazz',
    ...overrides,
  };
}

function sourceRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'src-1',
    name: 'Test feed',
    kind: 'ICS',
    config: {
      feedUrl: 'https://example.org/feed.ics',
      city: 'Portland',
      region: 'OR',
      timezone: 'America/Los_Angeles',
    },
    ...overrides,
  };
}

function existingRow(overrides: Record<string, unknown> = {}) {
  const event = makeEvent();
  return {
    id: 'event-1',
    title: event.title,
    summary: event.summary,
    description: event.description,
    startAt: event.startAt,
    endAt: event.endAt,
    timezone: event.timezone,
    priceMin: null,
    priceMax: null,
    venueId: 'ven-1',
    availability: 'AVAILABLE',
    heroImageUrl: event.heroImageUrl,
    organiser: null,
    bookingUrl: event.sourceUrl,
    sourceId: 'src-1',
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.prisma.eventSource.findUnique.mockResolvedValue(sourceRow());
  mocks.prisma.ingestRun.create.mockResolvedValue({ id: 'run-1' });
  mocks.prisma.ingestRun.update.mockResolvedValue({});
  mocks.prisma.eventSource.update.mockResolvedValue({});
  mocks.prisma.category.upsert.mockResolvedValue({ id: 'cat-1' });
  mocks.prisma.venue.findFirst.mockResolvedValue({ id: 'ven-1', lat: 45.559, lng: -122.646 });
  mocks.prisma.venue.create.mockResolvedValue({ id: 'ven-new' });
  mocks.prisma.venue.update.mockResolvedValue({});
  mocks.prisma.event.findUnique.mockResolvedValue(null);
  mocks.prisma.event.findMany.mockResolvedValue([]);
  mocks.prisma.event.create.mockResolvedValue({ id: 'event-new' });
  mocks.prisma.event.update.mockResolvedValue({});
  mocks.prisma.eventSourceLink.upsert.mockResolvedValue({});
  mocks.prisma.eventChange.create.mockResolvedValue({});
  mocks.prisma.duplicateCandidate.upsert.mockResolvedValue({});
  mocks.connector.fetchEvents.mockResolvedValue([]);
});

describe('syncSource', () => {
  it('imports valid events, publishes them, and records counts', async () => {
    mocks.connector.fetchEvents.mockResolvedValue([
      makeEvent({ externalId: 'a' }),
      makeEvent({ externalId: 'b', title: 'Tech Meetup', categorySlug: 'tech' }),
    ]);

    const result = await syncSource('src-1');

    expect(result).toMatchObject({
      sourceId: 'src-1',
      sourceName: 'Test feed',
      ok: true,
      fetched: 2,
      created: 2,
      updated: 0,
      skipped: 0,
    });

    expect(mocks.prisma.event.create).toHaveBeenCalledTimes(2);
    const first = mocks.prisma.event.create.mock.calls[0]![0].data;
    expect(first).toMatchObject({
      isVip: false,
      isPublished: true,
      sourceId: 'src-1',
      externalId: 'a',
      sourceUrl: 'https://example.org/events/jazz',
    });
    expect(first.slug).toContain('jazz-night');

    expect(mocks.prisma.ingestRun.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'run-1' },
        data: expect.objectContaining({ status: 'SUCCESS', fetched: 2, created: 2, skipped: 0 }),
      }),
    );
    expect(mocks.prisma.eventSource.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ lastError: null }) }),
    );
  });

  it('skips invalid rows, duplicate external ids, and marks the run partial', async () => {
    mocks.connector.fetchEvents.mockResolvedValue([
      makeEvent({ externalId: 'dup' }),
      makeEvent({ externalId: 'dup', title: 'Duplicate' }),
      makeEvent({ externalId: 'blank', title: '' }),
      makeEvent({ externalId: 'no-city', venue: { ...makeEvent().venue, city: '' } }),
    ]);

    const result = await syncSource('src-1');

    expect(result.ok).toBe(true);
    expect(result.created).toBe(1);
    expect(result.skipped).toBe(3);
    expect(mocks.prisma.event.create).toHaveBeenCalledTimes(1);
    expect(mocks.prisma.ingestRun.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'PARTIAL', skipped: 3 }) }),
    );
  });

  it('updates an existing event instead of creating a duplicate', async () => {
    mocks.connector.fetchEvents.mockResolvedValue([makeEvent()]);
    mocks.prisma.event.findUnique.mockResolvedValue(existingRow());

    const result = await syncSource('src-1');

    expect(result).toMatchObject({ ok: true, created: 0, updated: 1 });
    expect(mocks.prisma.event.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'event-1' } }),
    );
    expect(mocks.prisma.event.create).not.toHaveBeenCalled();
  });

  it('creates a venue when none matches and fills missing coordinates', async () => {
    mocks.prisma.venue.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'ven-2', lat: null, lng: null });
    mocks.connector.fetchEvents.mockResolvedValue([
      makeEvent({ externalId: 'new-venue' }),
      makeEvent({ externalId: 'missing-coords' }),
    ]);

    await syncSource('src-1');

    expect(mocks.prisma.venue.create).toHaveBeenCalledTimes(1);
    expect(mocks.prisma.venue.create.mock.calls[0]![0].data).toMatchObject({
      name: 'Alberta Street Hall',
      city: 'Portland',
      lat: 45.559,
      lng: -122.646,
    });
    expect(mocks.prisma.venue.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'ven-2' }, data: { lat: 45.559, lng: -122.646 } }),
    );
  });

  it('records a failed run and stores the error message', async () => {
    mocks.connector.fetchEvents.mockRejectedValue(new Error('Feed returned HTTP 500.'));

    const result = await syncSource('src-1');

    expect(result).toMatchObject({
      ok: false,
      fetched: 0,
      created: 0,
      updated: 0,
      error: 'Feed returned HTTP 500.',
    });
    expect(mocks.prisma.ingestRun.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'FAILED',
          error: 'Feed returned HTTP 500.',
        }),
      }),
    );
    expect(mocks.prisma.eventSource.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { lastSyncedAt: expect.any(Date), lastError: 'Feed returned HTTP 500.' } }),
    );
  });

  it('rejects an unknown source', async () => {
    mocks.prisma.eventSource.findUnique.mockResolvedValue(null);
    await expect(syncSource('missing')).rejects.toThrow('Event source not found.');
  });

  it('rejects a source whose stored config is invalid', async () => {
    mocks.prisma.eventSource.findUnique.mockResolvedValue(
      sourceRow({ config: { feedUrl: 'not-a-url', city: 'Portland' } }),
    );

    const result = await syncSource('src-1');

    expect(result.ok).toBe(false);
    expect(result.error).toBeTruthy();
    expect(mocks.connector.fetchEvents).not.toHaveBeenCalled();
  });
});
