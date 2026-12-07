import { RRule, RRuleSet } from 'rrule';
import { fromZonedTime } from 'date-fns-tz';
import { inferCategory, normalizeCategorySlug } from '@/lib/ingest/categories';
import { isUrlLocation, parseLocation, sameCity } from '@/lib/ingest/location';
import { cleanText, safeHttpUrl, safeImageUrl, summarize } from '@/lib/ingest/sanitize';
import type { IngestCategorySlug, NormalizedEvent } from '@/lib/ingest/types';

/**
 * A focused iCalendar reader for public event feeds.
 *
 * Supports VEVENT, TZID/UTC/date-only DTSTART, DTEND/DURATION, EXDATE, GEO,
 * IMAGE, and RRULE expansion over the ingestion horizon. It deliberately
 * ignores everything else (VALARM, VTODO, attachments, …).
 */

type IcsProperty = {
  name: string;
  params: Record<string, string>;
  value: string;
};

export type IcsParseOptions = {
  now: Date;
  horizonDays?: number;
  timezone?: string;
  city: string;
  region: string;
  lat?: number | null;
  lng?: number | null;
  category?: IngestCategorySlug;
  /**
   * Drop events whose LOCATION names another city or country. City-wide
   * aggregate feeds mix in events organizers run elsewhere, and labelling
   * those with the feed's city would be wrong.
   */
  strictCity?: boolean;
};

const DEFAULT_TIMEZONE = 'America/Los_Angeles';
const MAX_OCCURRENCES = 120;

function unfoldLines(input: string): string[] {
  return input
    .replace(/\r\n?/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function findValueColon(line: string): number {
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') quoted = !quoted;
    if (char === ':' && !quoted) return index;
  }
  return -1;
}

function splitUnquoted(input: string, separator: string): string[] {
  const parts: string[] = [];
  let quoted = false;
  let start = 0;
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (char === '"') quoted = !quoted;
    if (char === separator && !quoted) {
      parts.push(input.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(input.slice(start));
  return parts;
}

function parseProperty(line: string): IcsProperty | null {
  const colon = findValueColon(line);
  if (colon < 1) return null;

  const head = line.slice(0, colon);
  const value = line.slice(colon + 1);
  const segments = splitUnquoted(head, ';');
  const name = segments.shift()?.trim().toUpperCase();
  if (!name) return null;

  const params: Record<string, string> = {};
  for (const segment of segments) {
    const equals = segment.indexOf('=');
    if (equals <= 0) continue;
    const key = segment.slice(0, equals).trim().toUpperCase();
    let raw = segment.slice(equals + 1).trim();
    if (raw.startsWith('"') && raw.endsWith('"')) raw = raw.slice(1, -1);
    params[key] = raw;
  }

  return { name, params, value };
}

function unescapeIcsText(value: string): string {
  let output = '';
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    if (char !== '\\' || index === value.length - 1) {
      output += char;
      continue;
    }
    const next = value[index + 1];
    if (next === 'n' || next === 'N') {
      output += '\n';
      index += 1;
    } else if (next === ',' || next === ';' || next === '\\') {
      output += next;
      index += 1;
    } else {
      output += next;
      index += 1;
    }
  }
  return output;
}

function validTimeZone(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value }).format(new Date());
    return value;
  } catch {
    return undefined;
  }
}

function parseIcsDate(
  value: string,
  params: Record<string, string>,
  fallbackTimezone: string,
): Date | null {
  const raw = value.trim();
  if (!raw) return null;

  if (params.VALUE === 'DATE' || /^\d{8}$/.test(raw)) {
    const match = /^(\d{4})(\d{2})(\d{2})$/.exec(raw);
    if (!match) return null;
    const [, year, month, day] = match;
    return fromZonedTime(`${year}-${month}-${day}T00:00:00`, fallbackTimezone);
  }

  const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/i.exec(raw);
  if (!match) return null;

  const [, year, month, day, hour, minute, second, utc] = match;
  const iso = `${year}-${month}-${day}T${hour}:${minute}:${second}`;

  if (utc) return new Date(`${iso}Z`);
  const timezone = validTimeZone(params.TZID) ?? fallbackTimezone;
  return fromZonedTime(iso, timezone);
}

function parseDuration(value: string): number | null {
  const match = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(
    value.trim(),
  );
  if (!match) return null;

  const weeks = Number(match[1] ?? 0);
  const days = Number(match[2] ?? 0);
  const hours = Number(match[3] ?? 0);
  const minutes = Number(match[4] ?? 0);
  const seconds = Number(match[5] ?? 0);
  const total =
    weeks * 7 * 86_400_000 +
    days * 86_400_000 +
    hours * 3_600_000 +
    minutes * 60_000 +
    seconds * 1_000;

  return total > 0 ? total : null;
}

function formatUtcForRrule(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function firstProperty(properties: IcsProperty[], name: string): IcsProperty | undefined {
  return properties.find((property) => property.name === name);
}

function allProperties(properties: IcsProperty[], name: string): IcsProperty[] {
  return properties.filter((property) => property.name === name);
}

function venueFromLocation(location: string, options: IcsParseOptions) {
  // Some feeds paste a registration link into LOCATION. That is not an address.
  const addressLine = cleanText(isUrlLocation(location) ? '' : location, 200);
  const name = cleanText(addressLine.split(',')[0] || addressLine, 120) || 'Venue to be announced';
  return {
    name,
    addressLine: addressLine || name,
    city: cleanText(options.city, 80),
    region: cleanText(options.region, 40),
    postalCode: '',
    lat: options.lat ?? null,
    lng: options.lng ?? null,
  };
}

function buildEvent(
  properties: IcsProperty[],
  startAt: Date,
  endAt: Date,
  timezone: string,
  options: IcsParseOptions,
  externalId: string,
): NormalizedEvent | null {
  const summary = unescapeIcsText(firstProperty(properties, 'SUMMARY')?.value ?? '');
  const descriptionRaw = unescapeIcsText(firstProperty(properties, 'DESCRIPTION')?.value ?? '');
  const location = unescapeIcsText(firstProperty(properties, 'LOCATION')?.value ?? '');
  const url = safeHttpUrl(firstProperty(properties, 'URL')?.value);
  const image = safeImageUrl(firstProperty(properties, 'IMAGE')?.value);
  const categories = allProperties(properties, 'CATEGORIES')
    .map((property) => unescapeIcsText(property.value))
    .join(',');

  const geo = firstProperty(properties, 'GEO')?.value.split(';').map(Number);
  const geoLat: number | null =
    geo && geo.length === 2 && Number.isFinite(geo[0]) ? (geo[0] as number) : null;
  const geoLng: number | null =
    geo && geo.length === 2 && Number.isFinite(geo[1]) ? (geo[1] as number) : null;

  const title = cleanText(summary, 140) || 'Untitled event';
  const description =
    cleanText(descriptionRaw, 5_000) || cleanText(summary, 5_000) || `Event at ${location || options.city}.`;
  const summaryText =
    summarize(summary || descriptionRaw, 180) || `${title} in ${options.city}`;

  const venue = venueFromLocation(location, options);
  const parsedLocation = location ? parseLocation(location) : null;
  if (options.strictCity) {
    // Clearly somewhere else: a local feed re-broadcasting a meetup abroad.
    if (parsedLocation?.country === 'OTHER') return null;
    if (parsedLocation?.city && !sameCity(parsedLocation.city, options.city)) return null;

    // Venues are often hidden, but organizers still name the city in the title
    // ("... Singapore Edition", "... Kochi"). Do not file those under the feed city.
    if (!parsedLocation) {
      const titleLocation = parseLocation(summary);
      if (titleLocation?.country === 'OTHER') return null;
      if (titleLocation?.city && !sameCity(titleLocation.city, options.city)) return null;
    }
  }
  if (parsedLocation?.city) {
    venue.city = parsedLocation.city;
    if (parsedLocation.region) venue.region = parsedLocation.region;
  }
  if (geoLat !== null && geoLng !== null) {
    venue.lat = geoLat;
    venue.lng = geoLng;
  }

  const category =
    normalizeCategorySlug(categories) ??
    options.category ??
    inferCategory(summary, description, categories, location);

  return {
    externalId,
    title,
    summary: summaryText,
    description,
    startAt,
    endAt,
    timezone,
    categorySlug: category,
    venue,
    heroImageUrl: image,
    sourceUrl: url,
  };
}

function occurrencesFor(
  properties: IcsProperty[],
  startAt: Date,
  now: Date,
  horizon: Date,
  timezone: string,
): Date[] {
  const rrule = firstProperty(properties, 'RRULE')?.value;
  if (!rrule) return [startAt];

  try {
    const set = new RRuleSet();
    set.rrule(
      RRule.fromString(`DTSTART:${formatUtcForRrule(startAt)}\nRRULE:${rrule.trim()}`),
    );

    for (const property of allProperties(properties, 'EXDATE')) {
      for (const value of property.value.split(',')) {
        const excluded = parseIcsDate(
          value,
          property.params,
          validTimeZone(property.params.TZID) ?? timezone,
        );
        if (excluded) set.exdate(excluded);
      }
    }

    const occurrences = set.between(now, horizon, true).slice(0, MAX_OCCURRENCES);
    if (occurrences.length > 0) return occurrences;

    // A recurrence that has not started yet still deserves its first instance.
    const first = set.after(now, true);
    return first ? [first] : [];
  } catch {
    // Malformed RRULE: keep the single DTSTART instance rather than dropping it.
    return [startAt];
  }
}

export function parseIcsEvents(input: string, options: IcsParseOptions): NormalizedEvent[] {
  const horizonDays = Math.min(Math.max(options.horizonDays ?? 120, 1), 365);
  const horizon = new Date(options.now.getTime() + horizonDays * 86_400_000);
  const cutoff = new Date(options.now.getTime() - 60 * 60 * 1_000);

  const events: IcsProperty[][] = [];
  let current: IcsProperty[] | null = null;
  let nestedDepth = 0;

  for (const line of unfoldLines(input)) {
    const upper = line.toUpperCase();

    if (upper === 'BEGIN:VEVENT') {
      current = [];
      nestedDepth = 0;
      continue;
    }
    if (upper === 'END:VEVENT') {
      if (current) events.push(current);
      current = null;
      nestedDepth = 0;
      continue;
    }
    if (!current) continue;

    // Skip nested components such as VALARM.
    if (upper.startsWith('BEGIN:')) {
      nestedDepth += 1;
      continue;
    }
    if (upper.startsWith('END:')) {
      nestedDepth = Math.max(0, nestedDepth - 1);
      continue;
    }
    if (nestedDepth > 0) continue;

    const property = parseProperty(line);
    if (property) current.push(property);
  }

  const normalized: NormalizedEvent[] = [];
  const seen = new Set<string>();

  for (const properties of events) {
    const startProperty = firstProperty(properties, 'DTSTART');
    if (!startProperty) continue;

    const declaredTimezone =
      validTimeZone(startProperty.params.TZID) ??
      validTimeZone(options.timezone) ??
      DEFAULT_TIMEZONE;

    const startAt = parseIcsDate(startProperty.value, startProperty.params, declaredTimezone);
    if (!startAt) continue;

    const endProperty = firstProperty(properties, 'DTEND');
    const parsedEnd = endProperty
      ? parseIcsDate(endProperty.value, endProperty.params, declaredTimezone)
      : null;
    const durationProperty = firstProperty(properties, 'DURATION')?.value;
    const durationMs =
      (parsedEnd ? parsedEnd.getTime() - startAt.getTime() : null) ??
      (durationProperty ? parseDuration(durationProperty) : null) ??
      2 * 3_600_000;
    const safeDuration = durationMs > 0 ? durationMs : 2 * 3_600_000;

    const uid = unescapeIcsText(firstProperty(properties, 'UID')?.value ?? '').trim();
    const baseId = uid || `ics-${startAt.toISOString()}-${cleanText(firstProperty(properties, 'SUMMARY')?.value, 60)}`;
    const recurring = Boolean(firstProperty(properties, 'RRULE'));

    for (const occurrence of occurrencesFor(
      properties,
      startAt,
      options.now,
      horizon,
      declaredTimezone,
    )) {
      const endAt = new Date(occurrence.getTime() + safeDuration);
      if (endAt < cutoff || occurrence > horizon) continue;

      const externalId = recurring ? `${baseId}@${occurrence.toISOString()}` : baseId;
      if (seen.has(externalId)) continue;
      seen.add(externalId);

      const built = buildEvent(
        properties,
        occurrence,
        endAt,
        declaredTimezone,
        options,
        externalId,
      );
      if (built) normalized.push(built);
    }
  }

  return normalized;
}
