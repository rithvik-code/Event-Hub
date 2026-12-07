import 'server-only';
import { Prisma } from '@prisma/client';
import { addDays } from 'date-fns';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { prisma } from '@/lib/db';
import { DEFAULT_TIMEZONE } from '@/lib/format';
import {
  boundingBox,
  clampRadius,
  DEFAULT_RADIUS_MILES,
  haversineMiles,
  isValidCoordinates,
} from '@/lib/geo';

export type EventCardData = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  startAt: string;
  endAt: string;
  timezone: string;
  isVip: boolean;
  capacity: number | null;
  goingCount: number;
  heroImageUrl: string | null;
  category: { name: string; slug: string; color: string };
  venue: { name: string; city: string; region: string; lat: number | null; lng: number | null };
  sourceName: string | null;
  /** Present only for "near me" searches. */
  distanceMiles?: number | null;
};

const eventCardSelect = {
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
  category: { select: { name: true, slug: true, color: true } },
  venue: { select: { name: true, city: true, region: true, lat: true, lng: true } },
  source: { select: { name: true } },
  _count: { select: { rsrvs: { where: { status: 'GOING' as const } } } },
} satisfies Prisma.EventSelect;

type EventCardPayload = Prisma.EventGetPayload<{ select: typeof eventCardSelect }>;

export function toEventCard(event: EventCardPayload, distanceMiles?: number): EventCardData {
  return {
    id: event.id,
    slug: event.slug,
    title: event.title,
    summary: event.summary,
    startAt: event.startAt.toISOString(),
    endAt: event.endAt.toISOString(),
    timezone: event.timezone,
    isVip: event.isVip,
    capacity: event.capacity,
    goingCount: event._count.rsrvs,
    heroImageUrl: event.heroImageUrl,
    category: event.category,
    venue: event.venue,
    sourceName: event.source?.name ?? null,
    distanceMiles,
  };
}

export type ListFilters = {
  q?: string;
  category?: string;
  city?: string;
  when?: 'all' | 'today' | 'weekend' | 'week' | 'month';
  lat?: number;
  lng?: number;
  radius?: number;
  page?: number;
  pageSize?: number;
};

/** How many candidate rows a nearby search may inspect before paginating. */
const NEARBY_SCAN_LIMIT = 1_000;

function venueFilter(filters: ListFilters): Prisma.VenueWhereInput | undefined {
  const venue: Prisma.VenueWhereInput = {};

  if (filters.city) {
    venue.city = { equals: filters.city, mode: 'insensitive' };
  }

  if (isValidCoordinates(filters.lat, filters.lng)) {
    const box = boundingBox(
      { lat: filters.lat as number, lng: filters.lng as number },
      filters.radius ?? DEFAULT_RADIUS_MILES,
    );
    venue.lat = { gte: box.minLat, lte: box.maxLat };
    // A box that crosses the antimeridian needs an OR across two ranges.
    venue.OR = box.lngRanges.map((range) => ({ lng: { gte: range.min, lte: range.max } }));
  }

  return Object.keys(venue).length > 0 ? venue : undefined;
}

function weekendWindow(now: Date) {
  const weekday = Number(formatInTimeZone(now, DEFAULT_TIMEZONE, 'i')); // 1 = Monday … 7 = Sunday
  let daysUntilFriday = (5 - weekday + 7) % 7;
  if (weekday === 6 || weekday === 7) daysUntilFriday = 0;
  const friday = addDays(now, daysUntilFriday);
  const dateStr = formatInTimeZone(friday, DEFAULT_TIMEZONE, 'yyyy-MM-dd');
  const start = fromZonedTime(`${dateStr} 17:00:00`, DEFAULT_TIMEZONE);
  const end = fromZonedTime(
    `${formatInTimeZone(addDays(friday, 3), DEFAULT_TIMEZONE, 'yyyy-MM-dd')} 03:00:00`,
    DEFAULT_TIMEZONE,
  );
  return { start, end };
}

export function publicEventWhere(premium: boolean, filters: ListFilters = {}): Prisma.EventWhereInput {
  const now = new Date();
  const where: Prisma.EventWhereInput = {
    isPublished: true,
    ...(premium ? {} : { isVip: false }),
  };

  if (filters.q?.trim()) {
    const q = filters.q.trim();
    where.OR = [
      { title: { contains: q, mode: 'insensitive' } },
      { summary: { contains: q, mode: 'insensitive' } },
      { description: { contains: q, mode: 'insensitive' } },
      { venue: { is: { name: { contains: q, mode: 'insensitive' } } } },
      { category: { is: { name: { contains: q, mode: 'insensitive' } } } },
    ];
  }

  if (filters.category) where.category = { is: { slug: filters.category } };

  const venue = venueFilter(filters);
  if (venue) where.venue = { is: venue };

  const when = filters.when ?? 'all';
  if (when === 'today') {
    const dateStr = formatInTimeZone(now, DEFAULT_TIMEZONE, 'yyyy-MM-dd');
    where.startAt = {
      gte: fromZonedTime(`${dateStr} 00:00:00`, DEFAULT_TIMEZONE),
      lte: fromZonedTime(`${dateStr} 23:59:59`, DEFAULT_TIMEZONE),
    };
  } else if (when === 'weekend') {
    const window = weekendWindow(now);
    where.startAt = { gte: window.start, lte: window.end };
  } else if (when === 'week') {
    where.startAt = { gte: now, lte: addDays(now, 7) };
  } else if (when === 'month') {
    where.startAt = { gte: now, lte: addDays(now, 30) };
  } else {
    where.startAt = { gte: now };
  }

  return where;
}

export async function listEvents(premium: boolean, filters: ListFilters = {}) {
  const page = Math.min(Math.max(filters.page ?? 1, 1), 500);
  const pageSize = Math.min(Math.max(filters.pageSize ?? 12, 1), 24);
  const where = publicEventWhere(premium, filters);
  const nearby = isValidCoordinates(filters.lat, filters.lng);

  if (!nearby) {
    const [rows, total] = await Promise.all([
      prisma.event.findMany({
        where,
        select: eventCardSelect,
        orderBy: { startAt: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.event.count({ where }),
    ]);

    return {
      events: rows.map((row) => toEventCard(row)),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  // Nearby search: the bounding box narrows the candidate set in Postgres, then
  // exact haversine distance filters and orders the rows. This keeps distance
  // ordering correct (which SQL LIMIT/OFFSET cannot do without PostGIS).
  const center = { lat: filters.lat as number, lng: filters.lng as number };
  const radius = clampRadius(filters.radius);
  const rows = await prisma.event.findMany({
    where,
    select: eventCardSelect,
    orderBy: { startAt: 'asc' },
    take: NEARBY_SCAN_LIMIT,
  });

  const ranked = rows
    .map((row) => {
      const venue = row.venue;
      if (venue.lat === null || venue.lng === null) return null;
      const distanceMiles = haversineMiles(center, { lat: venue.lat, lng: venue.lng });
      return { row, distanceMiles };
    })
    .filter(
      (item): item is { row: (typeof rows)[number]; distanceMiles: number } =>
        item !== null && item.distanceMiles <= radius,
    )
    .sort(
      (a, b) =>
        a.distanceMiles - b.distanceMiles || a.row.startAt.getTime() - b.row.startAt.getTime(),
    );

  const total = ranked.length;
  const start = (page - 1) * pageSize;

  return {
    events: ranked.slice(start, start + pageSize).map(({ row, distanceMiles }) => toEventCard(row, distanceMiles)),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function getFeaturedEvents(premium: boolean, limit = 6) {
  const rows = await prisma.event.findMany({
    where: {
      isPublished: true,
      ...(premium ? {} : { isVip: false }),
      startAt: { gte: new Date() },
    },
    select: eventCardSelect,
    orderBy: { startAt: 'asc' },
    take: limit,
  });
  return rows.map(toEventCard);
}

export async function getCategories() {
  return prisma.category.findMany({ orderBy: { name: 'asc' } });
}

export async function getCities() {
  const rows = await prisma.venue.findMany({ distinct: ['city'], select: { city: true }, orderBy: { city: 'asc' } });
  return rows.map((row) => row.city);
}

export async function getVipEventCount() {
  return prisma.event.count({ where: { isPublished: true, isVip: true, startAt: { gte: new Date() } } });
}

export async function getVipEvents() {
  const rows = await prisma.event.findMany({
    where: { isPublished: true, isVip: true, startAt: { gte: new Date() } },
    select: eventCardSelect,
    orderBy: { startAt: 'asc' },
  });
  return rows.map(toEventCard);
}

const detailSelect = {
  ...eventCardSelect,
  description: true,
  createdAt: true,
  categoryId: true,
  sourceUrl: true,
  venue: {
    select: {
      name: true,
      city: true,
      region: true,
      addressLine: true,
      postalCode: true,
      lat: true,
      lng: true,
    },
  },
} satisfies Prisma.EventSelect;

export type EventDetailLocked = {
  locked: true;
  event: Pick<EventCardData, 'id' | 'slug' | 'title' | 'startAt' | 'endAt' | 'timezone' | 'isVip' | 'category' | 'heroImageUrl' | 'summary'>;
};

export type PublicEventDetail = {
  locked: false;
  event: EventCardData & {
    description: string;
    createdAt: string;
    categoryId: string;
    sourceUrl: string | null;
    venueDetail: {
      addressLine: string;
      postalCode: string;
      lat: number | null;
      lng: number | null;
    };
  };
  viewer: {
    rsvpStatus: 'GOING' | 'WAITLIST' | 'CANCELED' | null;
    reminderChannels: Array<'EMAIL' | 'PUSH'>;
    saved: boolean;
  } | null;
};

export async function getEventDetail(
  slug: string,
  options: { premium: boolean; userId?: string | null },
): Promise<PublicEventDetail | EventDetailLocked | null> {
  const event = await prisma.event.findFirst({
    where: { slug, isPublished: true },
    select: detailSelect,
  });

  if (!event) return null;

  if (event.isVip && !options.premium) {
    return {
      locked: true,
      event: {
        id: event.id,
        slug: event.slug,
        title: event.title,
        startAt: event.startAt.toISOString(),
        endAt: event.endAt.toISOString(),
        timezone: event.timezone,
        isVip: true,
        category: event.category,
        heroImageUrl: event.heroImageUrl,
        summary: event.summary,
      },
    };
  }

  let viewer: PublicEventDetail['viewer'] = null;
  if (options.userId) {
    const [rsvp, reminders, saved] = await Promise.all([
      prisma.rsvp.findUnique({
        where: { userId_eventId: { userId: options.userId, eventId: event.id } },
        select: { status: true },
      }),
      prisma.reminder.findMany({
        where: { userId: options.userId, eventId: event.id },
        select: { channel: true },
      }),
      prisma.savedEvent.findUnique({
        where: { userId_eventId: { userId: options.userId, eventId: event.id } },
        select: { id: true },
      }),
    ]);
    viewer = {
      rsvpStatus: rsvp?.status ?? null,
      reminderChannels: reminders.map((reminder) => reminder.channel),
      saved: Boolean(saved),
    };
  }

  return {
    locked: false,
    event: {
      ...toEventCard(event),
      description: event.description,
      createdAt: event.createdAt.toISOString(),
      categoryId: event.categoryId,
      sourceUrl: event.sourceUrl,
      venueDetail: {
        addressLine: event.venue.addressLine,
        postalCode: event.venue.postalCode,
        lat: event.venue.lat,
        lng: event.venue.lng,
      },
    },
    viewer,
  };
}

export async function getRelatedEvents(
  premium: boolean,
  options: { categoryId?: string; excludeId: string; limit?: number },
) {
  const rows = await prisma.event.findMany({
    where: {
      isPublished: true,
      startAt: { gte: new Date() },
      id: { not: options.excludeId },
      ...(premium ? {} : { isVip: false }),
      ...(options.categoryId ? { categoryId: options.categoryId } : {}),
    },
    select: eventCardSelect,
    orderBy: { startAt: 'asc' },
    take: options.limit ?? 3,
  });
  return rows.map(toEventCard);
}

export async function getCalendarEvents(premium: boolean, from: Date, to: Date) {
  const rows = await prisma.event.findMany({
    where: {
      isPublished: true,
      ...(premium ? {} : { isVip: false }),
      startAt: { gte: from, lte: to },
    },
    select: eventCardSelect,
    orderBy: { startAt: 'asc' },
  });
  return rows.map(toEventCard);
}

export async function getDashboardEvents(userId: string) {
  const now = new Date();
  const [upcomingRsvps, reminders, saved] = await Promise.all([
    prisma.rsvp.findMany({
      where: { userId, status: 'GOING', event: { startAt: { gte: now } } },
      select: { status: true, event: { select: eventCardSelect } },
      orderBy: { event: { startAt: 'asc' } },
      take: 10,
    }),
    prisma.reminder.findMany({
      where: { userId, remindAt: { gte: now }, sentAt: null },
      select: {
        id: true,
        remindAt: true,
        channel: true,
        event: { select: { id: true, slug: true, title: true, startAt: true, timezone: true } },
      },
      orderBy: { remindAt: 'asc' },
      take: 10,
    }),
    prisma.savedEvent.findMany({
      where: { userId, event: { startAt: { gte: now } } },
      select: { event: { select: eventCardSelect } },
      orderBy: { createdAt: 'desc' },
      take: 6,
    }),
  ]);

  return {
    upcoming: upcomingRsvps.map((rsvp) => toEventCard(rsvp.event)),
    reminders: reminders.map((reminder) => ({
      id: reminder.id,
      remindAt: reminder.remindAt.toISOString(),
      channel: reminder.channel,
      event: {
        id: reminder.event.id,
        slug: reminder.event.slug,
        title: reminder.event.title,
        startAt: reminder.event.startAt.toISOString(),
        timezone: reminder.event.timezone,
      },
    })),
    saved: saved.map((item) => toEventCard(item.event)),
  };
}

export async function getOfflineEvents(userId: string) {
  const now = new Date();
  const [rsvps, saved] = await Promise.all([
    prisma.rsvp.findMany({
      where: { userId, status: 'GOING', event: { startAt: { gte: now } } },
      select: { event: { select: eventCardSelect } },
      orderBy: { event: { startAt: 'asc' } },
      take: 50,
    }),
    prisma.savedEvent.findMany({
      where: { userId, event: { startAt: { gte: now } } },
      select: { event: { select: eventCardSelect } },
      orderBy: { event: { startAt: 'asc' } },
      take: 50,
    }),
  ]);

  const map = new Map<string, EventCardData>();
  for (const item of [...rsvps, ...saved]) map.set(item.event.id, toEventCard(item.event));
  return Array.from(map.values());
}

export async function getAdminEvents() {
  return prisma.event.findMany({
    select: {
      ...eventCardSelect,
      isPublished: true,
      updatedAt: true,
    },
    orderBy: { startAt: 'desc' },
    take: 200,
  });
}

export async function getCategoriesAndVenues() {
  const [categories, venues] = await Promise.all([
    prisma.category.findMany({ orderBy: { name: 'asc' } }),
    prisma.venue.findMany({ orderBy: { name: 'asc' } }),
  ]);
  return { categories, venues };
}
