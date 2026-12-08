import 'server-only';
import { Prisma, $Enums } from '@prisma/client';
import { addDays } from 'date-fns';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { prisma } from '@/lib/db';
import { CATEGORY_ORDER } from '@/lib/categories';
import { DEFAULT_TIMEZONE } from '@/lib/format';
import { timezoneForCity } from '@/lib/timezones';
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
  category: { id: string; name: string; slug: string; color: string };
  venue: { name: string; city: string; region: string; lat: number | null; lng: number | null };
  sourceName: string | null;
  subcategory: string | null;
  organiser: string | null;
  priceMin: number | null;
  priceMax: number | null;
  currency: string;
  availability: string;
  lastVerifiedAt: string | null;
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
  subcategory: true,
  organiser: true,
  priceMin: true,
  priceMax: true,
  currency: true,
  availability: true,
  lastVerifiedAt: true,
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
    subcategory: event.subcategory,
    organiser: event.organiser,
    priceMin: event.priceMin,
    priceMax: event.priceMax,
    currency: event.currency,
    availability: event.availability,
    lastVerifiedAt: event.lastVerifiedAt?.toISOString() ?? null,
    distanceMiles,
  };
}

export type EventSort = 'soonest' | 'nearest' | 'cheapest' | 'popular' | 'recommended';

export type ListFilters = {
  q?: string;
  category?: string;
  subcategory?: string;
  city?: string;
  when?: 'all' | 'today' | 'tomorrow' | 'weekend' | 'week' | 'month';
  lat?: number;
  lng?: number;
  radius?: number;
  organiser?: string;
  venue?: string;
  priceMin?: number;
  priceMax?: number;
  free?: boolean;
  availability?: string;
  sort?: EventSort;
  page?: number;
  pageSize?: number;
  /** IANA timezone used to evaluate date filters. Derived from the city when omitted. */
  timezone?: string;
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

function weekendWindow(now: Date, timezone: string) {
  const weekday = Number(formatInTimeZone(now, timezone, 'i')); // 1 = Monday … 7 = Sunday
  // Days until the coming Saturday; Sunday still belongs to the current weekend.
  const offset = weekday === 7 ? -1 : (6 - weekday + 7) % 7;
  const saturday = addDays(now, offset);
  const startDate = formatInTimeZone(saturday, timezone, 'yyyy-MM-dd');
  const endDate = formatInTimeZone(addDays(saturday, 2), timezone, 'yyyy-MM-dd');
  const start = fromZonedTime(`${startDate} 00:00:00`, timezone);
  const end = fromZonedTime(`${endDate} 03:00:00`, timezone);
  return { start, end };
}

/** Date filters are evaluated in the viewer's city timezone, not the server's. */
export function filterTimezone(filters: ListFilters = {}): string {
  return filters.timezone ?? timezoneForCity(filters.city) ?? DEFAULT_TIMEZONE;
}

export function publicEventWhere(premium: boolean, filters: ListFilters = {}): Prisma.EventWhereInput {
  const now = new Date();
  const and: Prisma.EventWhereInput[] = [];
  const where: Prisma.EventWhereInput = {
    isPublished: true,
    mergedIntoId: null,
    availability: { notIn: ['CANCELLED', 'ENDED'] },
    ...(premium ? {} : { isVip: false }),
  };

  if (filters.q?.trim()) {
    const q = filters.q.trim();
    and.push({
      OR: [
        { title: { contains: q, mode: 'insensitive' } },
        { summary: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
        { subcategory: { contains: q, mode: 'insensitive' } },
        { organiser: { contains: q, mode: 'insensitive' } },
        { venue: { is: { name: { contains: q, mode: 'insensitive' } } } },
        { category: { is: { name: { contains: q, mode: 'insensitive' } } } },
      ],
    });
  }

  if (filters.category) where.category = { is: { slug: filters.category } };
  if (filters.subcategory) {
    where.subcategory = { equals: filters.subcategory, mode: 'insensitive' };
  }
  if (filters.organiser) {
    where.organiser = { contains: filters.organiser, mode: 'insensitive' };
  }
  if (filters.availability) {
    where.availability = filters.availability as $Enums.EventAvailability;
  }

  if (filters.free) {
    and.push({ OR: [{ priceMin: 0 }, { priceMax: 0 }] });
  } else {
    if (typeof filters.priceMax === 'number') {
      and.push({
        OR: [{ priceMin: { lte: filters.priceMax } }, { priceMax: { lte: filters.priceMax } }],
      });
    }
    if (typeof filters.priceMin === 'number') {
      and.push({
        OR: [{ priceMax: { gte: filters.priceMin } }, { priceMin: { gte: filters.priceMin } }],
      });
    }
  }

  const venue = venueFilter(filters);
  if (venue) where.venue = { is: venue };
  if (filters.venue) {
    where.venue = {
      is: { ...venue, name: { contains: filters.venue, mode: 'insensitive' } },
    };
  }

  if (and.length > 0) where.AND = and;

  const when = filters.when ?? 'all';
  const timezone = filterTimezone(filters);
  if (when === 'today') {
    const dateStr = formatInTimeZone(now, timezone, 'yyyy-MM-dd');
    where.startAt = {
      gte: fromZonedTime(`${dateStr} 00:00:00`, timezone),
      lte: fromZonedTime(`${dateStr} 23:59:59`, timezone),
    };
  } else if (when === 'tomorrow') {
    const dateStr = formatInTimeZone(addDays(now, 1), timezone, 'yyyy-MM-dd');
    where.startAt = {
      gte: fromZonedTime(`${dateStr} 00:00:00`, timezone),
      lte: fromZonedTime(`${dateStr} 23:59:59`, timezone),
    };
  } else if (when === 'weekend') {
    const window = weekendWindow(now, timezone);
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
  const sort = filters.sort ?? (nearby ? 'nearest' : 'soonest');

  if (!nearby) {
    const orderBy: Prisma.EventOrderByWithRelationInput[] =
      sort === 'cheapest'
        ? [{ priceMin: 'asc' }, { startAt: 'asc' }]
        : sort === 'popular'
          ? [{ rsrvs: { _count: 'desc' } }, { startAt: 'asc' }]
          : [{ startAt: 'asc' }];

    const [rows, total] = await Promise.all([
      prisma.event.findMany({
        where,
        select: eventCardSelect,
        orderBy,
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

  const withDistance = rows
    .map((row) => {
      const venue = row.venue;
      if (venue.lat === null || venue.lng === null) return null;
      const distanceMiles = haversineMiles(center, { lat: venue.lat, lng: venue.lng });
      return { row, distanceMiles };
    })
    .filter(
      (item): item is { row: (typeof rows)[number]; distanceMiles: number } =>
        item !== null && item.distanceMiles <= radius,
    );

  const price = (row: (typeof rows)[number]) =>
    row.priceMin ?? row.priceMax ?? Number.POSITIVE_INFINITY;
  const ranked = withDistance.sort((a, b) => {
    if (sort === 'cheapest') return price(a.row) - price(b.row) || a.distanceMiles - b.distanceMiles;
    if (sort === 'popular') return b.row._count.rsrvs - a.row._count.rsrvs || a.distanceMiles - b.distanceMiles;
    if (sort === 'soonest') return a.row.startAt.getTime() - b.row.startAt.getTime();
    return a.distanceMiles - b.distanceMiles || a.row.startAt.getTime() - b.row.startAt.getTime();
  });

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

export async function getFeaturedEvents(premium: boolean, limit = 6, city?: string) {
  const rows = await prisma.event.findMany({
    where: publicEventWhere(premium, city ? { city } : {}),
    select: eventCardSelect,
    orderBy: { startAt: 'asc' },
    take: limit,
  });
  return rows.map(toEventCard);
}

/**
 * Upcoming events grouped by category for one city. This is what powers the
 * BookMyShow-style rails: every event is inspected and sorted into its form
 * (concerts, comedy, hackathons, workshops, …).
 */
export type CategoryRail = {
  category: { id: string; name: string; slug: string; color: string };
  events: EventCardData[];
  total: number;
};

export async function getCityRails(
  premium: boolean,
  city: string,
  perCategory = 8,
): Promise<CategoryRail[]> {
  const rows = await prisma.event.findMany({
    where: publicEventWhere(premium, { city }),
    select: eventCardSelect,
    orderBy: { startAt: 'asc' },
    take: 600,
  });

  const grouped = new Map<string, CategoryRail>();

  for (const row of rows) {
    const existing = grouped.get(row.category.slug);
    if (existing) {
      existing.total += 1;
      if (existing.events.length < perCategory) existing.events.push(toEventCard(row));
    } else {
      grouped.set(row.category.slug, {
        category: row.category,
        events: [toEventCard(row)],
        total: 1,
      });
    }
  }

  const rank = (slug: string) => {
    const index = CATEGORY_ORDER.indexOf(slug as (typeof CATEGORY_ORDER)[number]);
    return index === -1 ? CATEGORY_ORDER.length : index;
  };

  return [...grouped.values()].sort(
    (a, b) => rank(a.category.slug) - rank(b.category.slug) || a.category.name.localeCompare(b.category.name),
  );
}

export async function getUpcomingEvents(
  premium: boolean,
  options: { city?: string; when?: ListFilters['when']; limit?: number } = {},
) {
  const rows = await prisma.event.findMany({
    where: publicEventWhere(premium, { city: options.city, when: options.when }),
    select: eventCardSelect,
    orderBy: { startAt: 'asc' },
    take: Math.min(Math.max(options.limit ?? 12, 1), 48),
  });
  return rows.map((row) => toEventCard(row));
}

export async function getCityEventCount(premium: boolean, city: string) {
  return prisma.event.count({ where: publicEventWhere(premium, { city }) });
}

export async function getCategories() {
  const categories = await prisma.category.findMany({ orderBy: { name: 'asc' } });
  return [...categories].sort((a, b) => {
    const aIndex = CATEGORY_ORDER.indexOf(a.slug as (typeof CATEGORY_ORDER)[number]);
    const bIndex = CATEGORY_ORDER.indexOf(b.slug as (typeof CATEGORY_ORDER)[number]);
    const aRank = aIndex === -1 ? CATEGORY_ORDER.length : aIndex;
    const bRank = bIndex === -1 ? CATEGORY_ORDER.length : bIndex;
    return aRank - bRank || a.name.localeCompare(b.name);
  });
}

export async function getCities() {
  const rows = await prisma.venue.findMany({ distinct: ['city'], select: { city: true }, orderBy: { city: 'asc' } });
  return rows.map((row) => row.city);
}

export async function getVipEventCount() {
  return prisma.event.count({
    where: {
      isPublished: true,
      isVip: true,
      mergedIntoId: null,
      availability: { notIn: ['CANCELLED', 'ENDED'] },
      startAt: { gte: new Date() },
    },
  });
}

export async function getVipEvents() {
  const rows = await prisma.event.findMany({
    where: {
      isPublished: true,
      isVip: true,
      mergedIntoId: null,
      availability: { notIn: ['CANCELLED', 'ENDED'] },
      startAt: { gte: new Date() },
    },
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
  bookingUrl: true,
  ageRestriction: true,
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
    bookingUrl: string | null;
    ageRestriction: string | null;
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
    where: { slug, isPublished: true, mergedIntoId: null },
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
      bookingUrl: event.bookingUrl,
      ageRestriction: event.ageRestriction,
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
      mergedIntoId: null,
      availability: { notIn: ['CANCELLED', 'ENDED'] },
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
      mergedIntoId: null,
      availability: { notIn: ['CANCELLED', 'ENDED'] },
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
