import { apiSourceConfigSchema } from '@/lib/ingest/config';
import { addMilliseconds, parseLocalDateTime, parseUtcTimestamp, toIsoSeconds } from '@/lib/ingest/dates';
import { fetchJson } from '@/lib/ingest/http';
import { inferCategory } from '@/lib/ingest/categories';
import { cleanText, safeHttpUrl, safeImageUrl, summarize } from '@/lib/ingest/sanitize';
import type { EventConnector, IngestCategorySlug, NormalizedEvent } from '@/lib/ingest/types';

const ENDPOINT = 'https://app.ticketmaster.com/discovery/v2/events.json';
const MAX_PAGES = 3;

type TicketmasterEvent = {
  id?: string;
  name?: string;
  url?: string;
  info?: string;
  pleaseNote?: string;
  description?: string;
  images?: Array<{ url?: string; ratio?: string; width?: number }>;
  dates?: {
    start?: { dateTime?: string; localDate?: string; localTime?: string; timezone?: string };
    end?: { dateTime?: string; localDate?: string; localTime?: string; timezone?: string };
    status?: { code?: string };
  };
  classifications?: Array<{
    segment?: { name?: string };
    genre?: { name?: string };
    subGenre?: { name?: string };
  }>;
  priceRanges?: Array<{ min?: number; max?: number; currency?: string }>;
  promoter?: { name?: string };
  _embedded?: {
    venues?: Array<{
      name?: string;
      address?: { line1?: string };
      city?: { name?: string };
      state?: { stateCode?: string };
      postalCode?: string;
      location?: { latitude?: string; longitude?: string };
    }>;
  };
};

type TicketmasterResponse = {
  _embedded?: { events?: TicketmasterEvent[] };
  page?: { totalPages?: number };
};

function categoryFor(event: TicketmasterEvent): IngestCategorySlug {
  const segment = event.classifications?.[0]?.segment?.name ?? '';
  const genre = event.classifications?.[0]?.genre?.name ?? '';
  if (/music/i.test(segment)) return 'music';
  if (/sport/i.test(segment)) return 'wellness';
  if (/arts|theatre|theater|film/i.test(segment)) return 'arts';
  if (/food|drink/i.test(genre)) return 'food';
  if (/tech|business/i.test(segment) || /tech|startup/i.test(genre)) return 'tech';
  return inferCategory(segment, genre, event.name);
}

function bestImage(event: TicketmasterEvent): string | null {
  const images = (event.images ?? []).filter((image) => Boolean(image.url));
  const wide = images
    .filter((image) => image.ratio === '16_9')
    .sort((a, b) => (b.width ?? 0) - (a.width ?? 0));
  const candidate = wide[0] ?? images.sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0];
  return safeImageUrl(candidate?.url);
}

function normalizeEvent(
  event: TicketmasterEvent,
  config: ReturnType<typeof apiSourceConfigSchema.parse>,
  now: Date,
): NormalizedEvent | null {
  if (!event.id || !event.name) return null;
  const status = event.dates?.status?.code?.toLowerCase();
  const availability =
    status === 'cancelled' || status === 'canceled'
      ? 'CANCELLED'
      : status === 'postponed'
        ? 'POSTPONED'
        : status === 'rescheduled'
          ? 'POSTPONED'
          : 'AVAILABLE';

  const timezone = event.dates?.start?.timezone ?? 'America/Los_Angeles';
  const startAt =
    parseUtcTimestamp(event.dates?.start?.dateTime) ??
    parseLocalDateTime(
      event.dates?.start?.localDate,
      event.dates?.start?.localTime,
      timezone,
      now,
    );
  const endAt =
    parseUtcTimestamp(event.dates?.end?.dateTime) ??
    parseLocalDateTime(
      event.dates?.end?.localDate,
      event.dates?.end?.localTime,
      timezone,
      addMilliseconds(startAt, 2 * 3_600_000),
    );

  const venue = event._embedded?.venues?.[0];
  const lat = Number(venue?.location?.latitude);
  const lng = Number(venue?.location?.longitude);

  const description = cleanText(
    [event.info, event.pleaseNote, event.description].filter(Boolean).join('\n\n'),
    5_000,
  );
  const summary =
    summarize(event.info ?? event.pleaseNote ?? event.name, 180) ||
    `${event.name} at ${venue?.name ?? config.city ?? 'a local venue'}`;

  const prices = event.priceRanges ?? [];
  const priceMin = prices.length ? Math.min(...prices.map((range) => range.min ?? Infinity)) : null;
  const priceMax = prices.length ? Math.max(...prices.map((range) => range.max ?? 0)) : null;
  const tags = [
    event.classifications?.[0]?.segment?.name,
    event.classifications?.[0]?.genre?.name,
    event.classifications?.[0]?.subGenre?.name,
  ].filter((tag): tag is string => Boolean(tag));

  return {
    externalId: String(event.id),
    title: cleanText(event.name, 140),
    summary,
    description: description || summary,
    startAt,
    endAt,
    timezone,
    categorySlug: categoryFor(event),
    venue: {
      name: cleanText(venue?.name, 120) || 'Venue to be announced',
      addressLine: cleanText(venue?.address?.line1, 200) || cleanText(venue?.name, 200),
      city: cleanText(venue?.city?.name, 80) || config.city || '',
      region: cleanText(venue?.state?.stateCode, 40) || config.region || '',
      postalCode: cleanText(venue?.postalCode, 20),
      lat: Number.isFinite(lat) && lat >= -90 && lat <= 90 ? lat : config.lat,
      lng: Number.isFinite(lng) && lng >= -180 && lng <= 180 ? lng : config.lng,
    },
    heroImageUrl: bestImage(event),
    sourceUrl: safeHttpUrl(event.url),
    organiser: cleanText(event.promoter?.name, 120) || null,
    priceMin: Number.isFinite(priceMin) ? priceMin : null,
    priceMax: Number.isFinite(priceMax) ? priceMax : null,
    currency: prices[0]?.currency ?? 'INR',
    bookingUrl: safeHttpUrl(event.url),
    availability,
    tags,
  };
}

export const ticketmasterConnector: EventConnector = {
  kind: 'TICKETMASTER',
  async fetchEvents(rawConfig, context) {
    const apiKey = context.env.TICKETMASTER_API_KEY;
    if (!apiKey) throw new Error('TICKETMASTER_API_KEY is not configured.');

    const config = apiSourceConfigSchema.parse(rawConfig);
    const horizon = new Date(context.now.getTime() + context.horizonDays * 86_400_000);
    const results: NormalizedEvent[] = [];

    for (let page = 0; page < MAX_PAGES; page += 1) {
      const params = new URLSearchParams({
        apikey: apiKey,
        latlong: `${config.lat},${config.lng}`,
        radius: String(config.radiusMiles),
        unit: 'miles',
        size: '100',
        page: String(page),
        sort: 'date,asc',
        locale: '*',
        startDateTime: toIsoSeconds(context.now),
        endDateTime: toIsoSeconds(horizon),
      });
      if (config.keyword) params.set('keyword', config.keyword);

      const data = await fetchJson<TicketmasterResponse>(`${ENDPOINT}?${params}`, context);
      const events = data._embedded?.events ?? [];
      for (const event of events) {
        const normalized = normalizeEvent(event, config, context.now);
        if (normalized) results.push(normalized);
      }

      const totalPages = data.page?.totalPages ?? 1;
      if (events.length === 0 || page + 1 >= totalPages) break;
    }

    return results;
  },
};
