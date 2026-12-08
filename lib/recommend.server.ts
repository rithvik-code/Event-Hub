import 'server-only';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { publicEventWhere, toEventCard, type EventCardData } from '@/lib/events';
import {
  DEFAULT_WEIGHTS,
  rankEvents,
  type RankCandidate,
  type RankingWeights,
  type ViewerSignals,
} from '@/lib/recommend';

const INTERACTION_WEIGHTS: Record<string, number> = {
  VIEW: 1,
  CLICK: 2,
  SHARE: 3,
  SAVE: 4,
  RSVP: 6,
};

const SIGNAL_EVENT_LIMIT = 240;

/**
 * Weights can be tuned per environment without a deploy, e.g.
 * RECOMMENDATION_WEIGHTS='{"location":0.3,"interest":0.25}'.
 * Unknown or non-numeric keys are ignored so a typo degrades to defaults.
 */
function configuredWeights(): RankingWeights | undefined {
  const raw = process.env.RECOMMENDATION_WEIGHTS;
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as Partial<RankingWeights>;
    const merged = { ...DEFAULT_WEIGHTS };
    for (const key of Object.keys(merged) as Array<keyof RankingWeights>) {
      const value = parsed[key];
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1) {
        merged[key] = value;
      }
    }
    return merged;
  } catch {
    return undefined;
  }
}

/** Accumulate taste from everything the viewer has done on the site. */
export async function buildViewerSignals(
  userId: string | null,
  options: {
    now?: Date;
    center?: { lat: number; lng: number } | null;
    radiusMiles?: number;
    budgetMax?: number | null;
  } = {},
): Promise<ViewerSignals> {
  const signals: ViewerSignals = {
    interests: {},
    collaborative: {},
    venueAffinity: {},
    organiserAffinity: {},
    budgetMax: options.budgetMax ?? null,
    center: options.center ?? null,
    radiusMiles: options.radiusMiles ?? 25,
    now: options.now ?? new Date(),
  };

  if (!userId) return signals;

  const [interactions, saved, rsvps] = await Promise.all([
    prisma.eventInteraction.findMany({
      where: { userId },
      select: {
        type: true,
        event: {
          select: {
            id: true,
            category: { select: { slug: true } },
            subcategory: true,
            organiser: true,
            venue: { select: { name: true } },
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
      take: 300,
    }),
    prisma.savedEvent.findMany({
      where: { userId },
      select: {
        event: {
          select: {
            id: true,
            category: { select: { slug: true } },
            subcategory: true,
            organiser: true,
            venue: { select: { name: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    }),
    prisma.rsvp.findMany({
      where: { userId, status: 'GOING' },
      select: {
        event: {
          select: {
            id: true,
            category: { select: { slug: true } },
            subcategory: true,
            organiser: true,
            venue: { select: { name: true } },
          },
        },
      },
      take: 100,
    }),
  ]);

  const seedIds = new Set<string>();
  const apply = (
    event: {
      id: string;
      category: { slug: string };
      subcategory: string | null;
      organiser: string | null;
      venue: { name: string };
    },
    weight: number,
  ) => {
    signals.interests[event.category.slug] = (signals.interests[event.category.slug] ?? 0) + weight;
    if (event.subcategory) {
      const key = `sub:${event.subcategory.toLowerCase()}`;
      signals.interests[key] = (signals.interests[key] ?? 0) + weight * 0.8;
    }
    const venue = event.venue.name.toLowerCase();
    signals.venueAffinity![venue] = (signals.venueAffinity![venue] ?? 0) + weight * 0.5;
    if (event.organiser) {
      const organiser = event.organiser.toLowerCase();
      signals.organiserAffinity![organiser] =
        (signals.organiserAffinity![organiser] ?? 0) + weight * 0.4;
    }
    if (weight >= 3) seedIds.add(event.id);
  };

  for (const interaction of interactions) {
    apply(interaction.event, INTERACTION_WEIGHTS[interaction.type] ?? 1);
  }
  for (const item of saved) apply(item.event, INTERACTION_WEIGHTS.SAVE!);
  for (const item of rsvps) apply(item.event, INTERACTION_WEIGHTS.RSVP!);

  // Collaborative signal: events that people who liked the same things also
  // engaged with. Anonymous rows are never included.
  if (seedIds.size > 0) {
    const neighbours = await prisma.eventInteraction.findMany({
      where: {
        eventId: { in: [...seedIds] },
        userId: { not: userId },
      },
      select: { userId: true },
      take: 400,
    });
    const neighbourIds = [...new Set(neighbours.map((row) => row.userId).filter(Boolean))] as string[];

    if (neighbourIds.length > 0) {
      const theirEvents = await prisma.eventInteraction.findMany({
        where: {
          userId: { in: neighbourIds },
          eventId: { notIn: [...seedIds] },
        },
        select: { eventId: true, type: true },
        take: 2_000,
      });
      const counts = new Map<string, number>();
      for (const row of theirEvents) {
        counts.set(row.eventId, (counts.get(row.eventId) ?? 0) + (INTERACTION_WEIGHTS[row.type] ?? 1));
      }
      const max = Math.max(0, ...counts.values());
      if (max > 0) {
        signals.collaborative = Object.fromEntries(
          [...counts.entries()].map(([eventId, count]) => [eventId, count / max]),
        );
      }
    }
  }

  return signals;
}

export type RecommendedEvent = EventCardData & {
  recommendationScore: number;
  recommendationReasons: string[];
};

const candidateSelect = {
  id: true,
  slug: true,
  title: true,
  summary: true,
  startAt: true,
  endAt: true,
  timezone: true,
  isVip: true,
  capacity: true,
  heroImageUrl: true,
  subcategory: true,
  organiser: true,
  priceMin: true,
  priceMax: true,
  currency: true,
  availability: true,
  lastVerifiedAt: true,
  description: true,
  sourceUrl: true,
  category: { select: { id: true, name: true, slug: true, color: true } },
  venue: { select: { name: true, city: true, region: true, lat: true, lng: true } },
  source: { select: { name: true } },
  _count: {
    select: {
      rsrvs: { where: { status: 'GOING' as const } },
      savedBy: true,
    },
  },
} satisfies Prisma.EventSelect;

/** Rank upcoming events for this viewer, optionally scoped to a city/area. */
export async function getRecommendedEvents(options: {
  premium: boolean;
  userId?: string | null;
  city?: string;
  center?: { lat: number; lng: number } | null;
  radiusMiles?: number;
  budgetMax?: number | null;
  limit?: number;
  weights?: RankingWeights;
  now?: Date;
}): Promise<RecommendedEvent[]> {
  const now = options.now ?? new Date();
  const where = publicEventWhere(options.premium, {
    city: options.city,
    ...(options.center
      ? { lat: options.center.lat, lng: options.center.lng, radius: options.radiusMiles }
      : {}),
  });

  const [rows, signals] = await Promise.all([
    prisma.event.findMany({
      where,
      select: candidateSelect,
      orderBy: { startAt: 'asc' },
      take: SIGNAL_EVENT_LIMIT,
    }),
    buildViewerSignals(options.userId ?? null, {
      now,
      center: options.center ?? null,
      radiusMiles: options.radiusMiles,
      budgetMax: options.budgetMax,
    }),
  ]);

  const candidates: Array<RankCandidate & { row: (typeof rows)[number] }> = rows.map((row) => ({
    id: row.id,
    title: row.title,
    summary: row.summary,
    description: row.description,
    categorySlug: row.category.slug,
    subcategory: row.subcategory,
    organiser: row.organiser,
    venueName: row.venue.name,
    city: row.venue.city,
    lat: row.venue.lat,
    lng: row.venue.lng,
    startAt: row.startAt,
    endAt: row.endAt,
    priceMin: row.priceMin,
    priceMax: row.priceMax,
    availability: row.availability,
    heroImageUrl: row.heroImageUrl,
    sourceUrl: row.sourceUrl,
    goingCount: row._count.rsrvs,
    savedCount: row._count.savedBy,
    capacity: row.capacity,
    row,
  }));

  return rankEvents(candidates, signals, {
    weights: options.weights ?? configuredWeights(),
    limit: options.limit ?? 8,
  }).map(({ event, score, reasons }) => ({
    ...toEventCard(event.row),
    recommendationScore: score,
    recommendationReasons: reasons,
  }));
}
