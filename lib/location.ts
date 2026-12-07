/**
 * Location types and cookie serialisation.
 *
 * This module is intentionally free of Node/Next imports so it can be shared by
 * server components, server actions, and client components.
 */

export type LocationSource = 'device' | 'manual';

export type ViewerLocation = {
  /** City name used for filtering, e.g. "Bengaluru". Empty when unknown. */
  city: string;
  region: string;
  country: string;
  lat: number | null;
  lng: number | null;
  /** Human label shown in the header, e.g. "Bengaluru, Karnataka". */
  label: string;
  source: LocationSource;
};

export type LocationSuggestion = {
  city: string;
  region: string;
  country: string;
  label: string;
  lat: number | null;
  lng: number | null;
  /** Upcoming event count when the city is already covered locally. */
  count?: number;
  source: 'local' | 'remote';
};

export type LocationActionResult =
  | { ok: true; location: ViewerLocation }
  | { ok: false; error: string };

/** A city we already have upcoming events in. */
export type CitySummary = {
  city: string;
  region: string;
  count: number;
  lat: number | null;
  lng: number | null;
};

export const LOCATION_COOKIE = 'hub_location';
export const LOCATION_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 180;

export function cityLabel(city: string, region?: string | null): string {
  const trimmedCity = city.trim();
  const trimmedRegion = (region ?? '').trim();
  if (!trimmedCity) return 'Your location';
  if (!trimmedRegion) return trimmedCity;
  if (trimmedCity.toLowerCase() === trimmedRegion.toLowerCase()) return trimmedCity;
  return `${trimmedCity}, ${trimmedRegion}`;
}

function cleanText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function cleanCoordinate(value: unknown, min: number, max: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (value < min || value > max) return null;
  return value;
}

export function normalizeLocation(input: {
  city?: unknown;
  region?: unknown;
  country?: unknown;
  lat?: unknown;
  lng?: unknown;
  source?: unknown;
}): ViewerLocation | null {
  const city = cleanText(input.city, 80);
  if (!city) return null;

  return {
    city,
    region: cleanText(input.region, 60),
    country: cleanText(input.country, 60),
    lat: cleanCoordinate(input.lat, -90, 90),
    lng: cleanCoordinate(input.lng, -180, 180),
    label: cityLabel(city, cleanText(input.region, 60)),
    source: input.source === 'manual' ? 'manual' : 'device',
  };
}

export function encodeLocation(location: ViewerLocation): string {
  return encodeURIComponent(
    JSON.stringify({
      city: location.city,
      region: location.region,
      country: location.country,
      lat: location.lat,
      lng: location.lng,
      source: location.source,
    }),
  );
}

export function decodeLocation(raw: string | null | undefined): ViewerLocation | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(decodeURIComponent(raw)) as Record<string, unknown>;
    return normalizeLocation(parsed);
  } catch {
    return null;
  }
}

/** Build the query string that carries a city filter into /events. */
export function cityHref(city: string, extra?: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  if (city) params.set('city', city);
  for (const [key, value] of Object.entries(extra ?? {})) {
    if (value) params.set(key, value);
  }
  const query = params.toString();
  return query ? `/events?${query}` : '/events';
}
