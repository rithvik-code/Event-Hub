import { apiSourceConfigSchema } from '@/lib/ingest/config';
import { addMilliseconds, parseLocalDateTime, parseUtcTimestamp } from '@/lib/ingest/dates';
import { fetchJson } from '@/lib/ingest/http';
import { inferCategory } from '@/lib/ingest/categories';
import { cleanText, safeHttpUrl, safeImageUrl, summarize } from '@/lib/ingest/sanitize';
import type { EventConnector, IngestCategorySlug, NormalizedEvent } from '@/lib/ingest/types';

const ENDPOINT = 'https://api.seatgeek.com/2/events';
const MAX_PAGES = 3;

type SeatGeekEvent = {
  id?: number | string;
  title?: string;
  short_title?: string;
  url?: string;
  description?: string;
  datetime_utc?: string;
  datetime_local?: string;
  end_datetime_utc?: string;
  type?: string;
  venue?: {
    name?: string;
    address?: string;
    city?: string;
    state?: string;
    postal_code?: string;
    timezone?: string;
    location?: { lat?: number | string; lon?: number | string };
  };
  performers?: Array<{
    name?: string;
    image?: string;
    images?: { huge?: string; large?: string };
    taxonomies?: Array<{ name?: string }>;
  }>;
  taxonomies?: Array<{ name?: string }>;
};

type SeatGeekResponse = {
  events?: SeatGeekEvent[];
  meta?: { total?: number; per_page?: number; page?: number };
};

function categoryFor(event: SeatGeekEvent): IngestCategorySlug {
  const type = event.type ?? '';
  const taxonomies = [
    ...(event.taxonomies ?? []),
    ...(event.performers ?? []).flatMap((performer) => performer.taxonomies ?? []),
  ]
    .map((taxonomy) => taxonomy.name)
    .filter(Boolean)
    .join(' ');

  if (/concert|music|festival/i.test(type)) return 'music';
  if (/sport/i.test(type)) return 'wellness';
  if (/theater|theatre|comedy|film|broadway/i.test(type)) return 'arts';
  return inferCategory(type, taxonomies, event.title);
}

function normalizeEvent(
  event: SeatGeekEvent,
  config: ReturnType<typeof apiSourceConfigSchema.parse>,
  now: Date,
): NormalizedEvent | null {
  if (event.id === undefined || !event.title) return null;

  const timezone = event.venue?.timezone ?? 'America/Los_Angeles';
  const startAt =
    parseUtcTimestamp(event.datetime_utc) ??
    parseLocalDateTime(event.datetime_local?.slice(0, 10), event.datetime_local?.slice(11), timezone, now);
  const endAt =
    parseUtcTimestamp(event.end_datetime_utc) ?? addMilliseconds(startAt, 2 * 3_600_000);

  const lat = Number(event.venue?.location?.lat);
  const lng = Number(event.venue?.location?.lon);
  const performer = event.performers?.[0];
  const image = performer?.images?.huge ?? performer?.images?.large ?? performer?.image;

  const description = cleanText(event.description, 5_000);
  const summary =
    summarize(event.description ?? event.short_title ?? event.title, 180) ||
    `${event.title} at ${event.venue?.name ?? config.city ?? 'a local venue'}`;

  return {
    externalId: `sg-${event.id}`,
    title: cleanText(event.title, 140),
    summary,
    description: description || summary,
    startAt,
    endAt,
    timezone,
    categorySlug: categoryFor(event),
    venue: {
      name: cleanText(event.venue?.name, 120) || 'Venue to be announced',
      addressLine: cleanText(event.venue?.address, 200) || cleanText(event.venue?.name, 200),
      city: cleanText(event.venue?.city, 80) || config.city || 'Portland',
      region: cleanText(event.venue?.state, 40) || config.region || '',
      postalCode: cleanText(event.venue?.postal_code, 20),
      lat: Number.isFinite(lat) && lat >= -90 && lat <= 90 ? lat : config.lat,
      lng: Number.isFinite(lng) && lng >= -180 && lng <= 180 ? lng : config.lng,
    },
    heroImageUrl: safeImageUrl(image),
    sourceUrl: safeHttpUrl(event.url),
  };
}

export const seatgeekConnector: EventConnector = {
  kind: 'SEATGEEK',
  async fetchEvents(rawConfig, context) {
    const clientId = context.env.SEATGEEK_CLIENT_ID;
    if (!clientId) throw new Error('SEATGEEK_CLIENT_ID is not configured.');

    const config = apiSourceConfigSchema.parse(rawConfig);
    const results: NormalizedEvent[] = [];

    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const params = new URLSearchParams({
        client_id: clientId,
        lat: String(config.lat),
        lon: String(config.lng),
        range: `${config.radiusMiles}mi`,
        per_page: '100',
        page: String(page),
        sort: 'datetime_local.asc',
      });
      if (config.keyword) params.set('q', config.keyword);

      const data = await fetchJson<SeatGeekResponse>(`${ENDPOINT}?${params}`, context);
      const events = data.events ?? [];
      for (const event of events) {
        const normalized = normalizeEvent(event, config, context.now);
        if (normalized) results.push(normalized);
      }

      const total = data.meta?.total ?? 0;
      const perPage = data.meta?.per_page ?? 100;
      if (events.length === 0 || page * perPage >= total) break;
    }

    return results;
  },
};
