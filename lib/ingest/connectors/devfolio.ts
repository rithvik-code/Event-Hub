import { devfolioSourceConfigSchema } from '@/lib/ingest/config';
import { coordinatesForCity, normalizeRegion } from '@/lib/ingest/city-coords';
import { parseLocation } from '@/lib/ingest/location';
import { fetchJson } from '@/lib/ingest/http';
import { cleanText, safeHttpUrl, safeImageUrl, summarize } from '@/lib/ingest/sanitize';
import type { EventConnector, NormalizedEvent } from '@/lib/ingest/types';

/**
 * Devfolio publishes hackathons through a public JSON API. Only the public
 * listing fields are read; registration stays on Devfolio.
 *
 * https://api.devfolio.co/api/hackathons?filter=all&page=1
 */

const LIST_ENDPOINT = 'https://api.devfolio.co/api/hackathons';
const DETAIL_ENDPOINT = 'https://api.devfolio.co/api/hackathons';
const MAX_DETAIL_LOOKUPS = 24;
const DETAIL_CONCURRENCY = 6;

type DevfolioHackathon = {
  uuid?: string;
  name?: string;
  slug?: string;
  starts_at?: string;
  ends_at?: string;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  location?: string | null;
  is_online?: boolean | null;
  cover_img?: string | null;
  hackathon_setting?: { logo?: string | null } | null;
};

type DevfolioDetail = DevfolioHackathon & {
  tagline?: string | null;
  desc?: string | null;
  timezone?: string | null;
};

type DevfolioList = {
  result?: DevfolioHackathon[];
  pages?: number;
};

/** Turn the markdown Devfolio stores into readable plain text. */
function markdownToText(input: string): string {
  return input
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '• ')
    .replace(/[*_~`>]/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function cityFor(hackathon: DevfolioHackathon): { city: string; region: string; country: string } {
  const region = normalizeRegion(hackathon.state);
  const haystack = [hackathon.location, hackathon.city, hackathon.state, hackathon.country]
    .filter(Boolean)
    .join(', ');
  const parsed = haystack ? parseLocation(haystack) : null;

  const city =
    // Devfolio's own city field is the most specific: a campus town such as
    // Kothri Kalan is more truthful than a nearby metro parsed from the address.
    cleanText(hackathon.city, 80) ||
    parsed?.city ||
    // City-states such as Goa only appear in the state field.
    (parsed?.country === 'IN' ? cleanText(region, 80) : '');

  return { city, region, country: parsed?.country ?? '' };
}

function venueFor(hackathon: DevfolioHackathon, city: string, region: string) {
  const addressLine = cleanText(hackathon.location, 200);
  const name = cleanText(addressLine.split(',')[0] || '', 120) || `${city} hackathon venue`;
  const point = coordinatesForCity(city);

  return {
    name,
    addressLine: addressLine || [city, region].filter(Boolean).join(', '),
    city,
    region,
    postalCode: '',
    lat: point?.lat ?? null,
    lng: point?.lng ?? null,
  };
}

function normalizeHackathon(
  hackathon: DevfolioHackathon,
  detail: DevfolioDetail | null,
  now: Date,
  horizon: Date,
): NormalizedEvent | null {
  if (!hackathon.slug || !hackathon.name) return null;

  const startAt = hackathon.starts_at ? new Date(hackathon.starts_at) : null;
  const endAt = hackathon.ends_at ? new Date(hackathon.ends_at) : null;
  if (!startAt || !endAt || Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
    return null;
  }
  if (endAt.getTime() < now.getTime()) return null;
  if (startAt.getTime() > horizon.getTime()) return null;

  const { city, region, country } = cityFor(hackathon);
  if (!city) return null;
  if (country === 'OTHER') return null;

  const tagline = cleanText(detail?.tagline, 180);
  const description = cleanText(markdownToText(detail?.desc ?? ''), 8_000) || tagline;
  const summary =
    tagline || summarize(description, 180) || `${hackathon.name} · hackathon in ${city}`;

  const image = safeImageUrl(
    detail?.cover_img ?? hackathon.cover_img ?? detail?.hackathon_setting?.logo ?? hackathon.hackathon_setting?.logo,
  );

  return {
    externalId: `devfolio:${hackathon.uuid ?? hackathon.slug}`,
    title: cleanText(hackathon.name, 140),
    summary,
    description: description || summary,
    startAt,
    endAt,
    timezone: detail?.timezone ?? 'Asia/Kolkata',
    categorySlug: 'tech',
    venue: venueFor(hackathon, city, region),
    heroImageUrl: image,
    sourceUrl: safeHttpUrl(`https://devfolio.co/hackathons/${hackathon.slug}`),
    bookingUrl: safeHttpUrl(`https://devfolio.co/hackathons/${hackathon.slug}`),
    availability: 'AVAILABLE',
    tags: ['hackathon', 'technology', 'college'],
  };
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  mapper: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  let cursor = 0;

  async function worker() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await mapper(items[index]!);
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

export const devfolioConnector: EventConnector = {
  kind: 'DEVFOLIO',
  async fetchEvents(rawConfig, context) {
    const config = devfolioSourceConfigSchema.parse(rawConfig);
    const horizon = new Date(context.now.getTime() + context.horizonDays * 86_400_000);
    const candidates: DevfolioHackathon[] = [];
    const seen = new Set<string>();

    for (let page = 1; page <= config.pages; page += 1) {
      const url = `${LIST_ENDPOINT}?filter=all&page=${page}`;
      const data = await fetchJson<DevfolioList>(url, context);
      const items = data.result ?? [];
      if (items.length === 0) break;

      for (const item of items) {
        if (item.is_online && !config.includeOnline) continue;
        const id = item.uuid ?? item.slug;
        if (!id || seen.has(id)) continue;
        seen.add(id);
        candidates.push(item);
      }

      if (data.pages && page >= data.pages) break;
    }

    const upcoming = candidates
      .filter((item) => {
        const start = item.starts_at ? new Date(item.starts_at).getTime() : Number.NaN;
        const end = item.ends_at ? new Date(item.ends_at).getTime() : Number.NaN;
        return (
          Number.isFinite(start) &&
          Number.isFinite(end) &&
          end >= context.now.getTime() &&
          start <= horizon.getTime()
        );
      })
      .sort((a, b) => (a.starts_at ?? '').localeCompare(b.starts_at ?? ''))
      .slice(0, MAX_DETAIL_LOOKUPS);

    const events = await mapWithConcurrency(upcoming, DETAIL_CONCURRENCY, async (item) => {
      let detail: DevfolioDetail | null = null;
      if (item.slug) {
        try {
          detail = await fetchJson<DevfolioDetail>(`${DETAIL_ENDPOINT}/${item.slug}`, context);
        } catch {
          // The listing still carries enough to publish the hackathon.
        }
      }
      return normalizeHackathon(item, detail, context.now, horizon);
    });

    return events.filter((event): event is NormalizedEvent => event !== null);
  },
};
