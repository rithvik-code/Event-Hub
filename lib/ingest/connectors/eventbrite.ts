import { apiSourceConfigSchema } from '@/lib/ingest/config';
import { addMilliseconds, parseUtcTimestamp, toIsoSeconds } from '@/lib/ingest/dates';
import { fetchJson } from '@/lib/ingest/http';
import { inferCategory } from '@/lib/ingest/categories';
import { cleanText, safeHttpUrl, safeImageUrl, summarize } from '@/lib/ingest/sanitize';
import type { EventConnector, IngestCategorySlug, NormalizedEvent } from '@/lib/ingest/types';

const ENDPOINT = 'https://www.eventbriteapi.com/v3/events/search/';
const MAX_PAGES = 3;

type EventbriteEvent = {
  id?: string;
  name?: { text?: string; html?: string };
  description?: { text?: string; html?: string };
  url?: string;
  status?: string;
  logo?: { url?: string };
  logo_url?: string;
  start?: { utc?: string; timezone?: string; local?: string };
  end?: { utc?: string };
  category?: { name?: string };
  venue?: {
    name?: string;
    address?: {
      address_1?: string;
      city?: string;
      region?: string;
      postal_code?: string;
      latitude?: string;
      longitude?: string;
    };
  };
};

type EventbriteResponse = {
  events?: EventbriteEvent[];
  paginated_events?: EventbriteEvent[];
  pagination?: { page_number?: number; page_count?: number; object_count?: number };
};

function categoryFor(event: EventbriteEvent): IngestCategorySlug {
  const name = event.category?.name ?? '';
  if (/music/i.test(name)) return 'music';
  if (/food|drink/i.test(name)) return 'food';
  if (/arts|performing|visual/i.test(name)) return 'arts';
  if (/health|wellness|sport|fitness/i.test(name)) return 'wellness';
  if (/science|technology|business|professional/i.test(name)) return 'tech';
  if (/community|culture|charity|family|education/i.test(name)) return 'community';
  return inferCategory(name, event.name?.text, event.description?.text);
}

function normalizeEvent(
  event: EventbriteEvent,
  config: ReturnType<typeof apiSourceConfigSchema.parse>,
  now: Date,
): NormalizedEvent | null {
  if (!event.id) return null;
  const status = event.status?.toLowerCase();
  const availability =
    status === 'canceled' || status === 'cancelled'
      ? 'CANCELLED'
      : status === 'postponed'
        ? 'POSTPONED'
        : 'AVAILABLE';

  const title = cleanText(event.name?.text ?? event.name?.html, 140);
  if (!title) return null;

  const startAt = parseUtcTimestamp(event.start?.utc) ?? now;
  const endAt = parseUtcTimestamp(event.end?.utc) ?? addMilliseconds(startAt, 2 * 3_600_000);
  const lat = Number(event.venue?.address?.latitude);
  const lng = Number(event.venue?.address?.longitude);
  const description = cleanText(event.description?.text ?? event.description?.html, 5_000);

  return {
    externalId: `eb-${event.id}`,
    title,
    summary:
      summarize(description, 180) ||
      `${title} at ${event.venue?.name ?? config.city ?? 'a local venue'}`,
    description: description || `${title} at ${event.venue?.name ?? config.city}.`,
    startAt,
    endAt,
    timezone: event.start?.timezone ?? 'America/Los_Angeles',
    categorySlug: categoryFor(event),
    venue: {
      name: cleanText(event.venue?.name, 120) || 'Venue to be announced',
      addressLine:
        cleanText(event.venue?.address?.address_1, 200) || cleanText(event.venue?.name, 200),
      city: cleanText(event.venue?.address?.city, 80) || config.city || '',
      region: cleanText(event.venue?.address?.region, 40) || config.region || '',
      postalCode: cleanText(event.venue?.address?.postal_code, 20),
      lat: Number.isFinite(lat) && lat >= -90 && lat <= 90 ? lat : config.lat,
      lng: Number.isFinite(lng) && lng >= -180 && lng <= 180 ? lng : config.lng,
    },
    heroImageUrl: safeImageUrl(event.logo?.url ?? event.logo_url),
    sourceUrl: safeHttpUrl(event.url),
    bookingUrl: safeHttpUrl(event.url),
    availability,
    tags: event.category?.name ? [event.category.name] : [],
  };
}

export const eventbriteConnector: EventConnector = {
  kind: 'EVENTBRITE',
  async fetchEvents(rawConfig, context) {
    const token = context.env.EVENTBRITE_TOKEN;
    if (!token) throw new Error('EVENTBRITE_TOKEN is not configured.');

    const config = apiSourceConfigSchema.parse(rawConfig);
    const horizon = new Date(context.now.getTime() + context.horizonDays * 86_400_000);
    const results: NormalizedEvent[] = [];

    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const params = new URLSearchParams({
        'location.latitude': String(config.lat),
        'location.longitude': String(config.lng),
        'location.within': `${config.radiusMiles}mi`,
        'start_date.range_start': toIsoSeconds(context.now),
        'start_date.range_end': toIsoSeconds(horizon),
        expand: 'venue,category',
        page_size: '50',
        page: String(page),
      });
      if (config.keyword) params.set('q', config.keyword);

      const data = await fetchJson<EventbriteResponse>(`${ENDPOINT}?${params}`, context, {
        headers: { Authorization: `Bearer ${token}` },
      });

      const events = data.events ?? data.paginated_events ?? [];
      for (const event of events) {
        const normalized = normalizeEvent(event, config, context.now);
        if (normalized) results.push(normalized);
      }

      const pageCount = data.pagination?.page_count ?? 1;
      if (events.length === 0 || page >= pageCount) break;
    }

    return results;
  },
};
