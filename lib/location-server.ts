import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/db';
import { getEnv } from '@/lib/env';
import { haversineMiles } from '@/lib/geo';
import { log } from '@/lib/logger';
import {
  cityLabel,
  decodeLocation,
  encodeLocation,
  LOCATION_COOKIE,
  LOCATION_COOKIE_MAX_AGE_SECONDS,
  normalizeLocation,
  type CitySummary,
  type LocationSuggestion,
  type ViewerLocation,
} from '@/lib/location';

export type { CitySummary } from '@/lib/location';

/* ── Cookie-backed viewer location ────────────────────────────────────────── */

export const getViewerLocation = cache(async (): Promise<ViewerLocation | null> => {
  const store = await cookies();
  return decodeLocation(store.get(LOCATION_COOKIE)?.value);
});

export async function setViewerLocation(location: ViewerLocation): Promise<void> {
  const store = await cookies();
  store.set({
    name: LOCATION_COOKIE,
    value: encodeLocation(location),
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: LOCATION_COOKIE_MAX_AGE_SECONDS,
  });
}

export async function clearViewerLocation(): Promise<void> {
  const store = await cookies();
  store.delete(LOCATION_COOKIE);
}

/* ── Cities we already have events in ─────────────────────────────────────── */

/**
 * Upcoming published events grouped by venue city. Used for the city picker,
 * the "explore other cities" grid, and the nearest-city fallback when a
 * device location falls outside current coverage.
 */
export const getCitySummaries = cache(async (): Promise<CitySummary[]> => {
  const now = new Date();
  const venues = await prisma.venue.findMany({
    select: {
      city: true,
      region: true,
      lat: true,
      lng: true,
      _count: {
        select: {
          events: { where: { isPublished: true, startAt: { gte: now } } },
        },
      },
    },
  });

  const grouped = new Map<
    string,
    { city: string; region: string; count: number; latSum: number; lngSum: number; coords: number }
  >();

  for (const venue of venues) {
    const city = venue.city?.trim();
    if (!city) continue;
    const region = venue.region?.trim() ?? '';
    const key = `${city.toLowerCase()}|${region.toLowerCase()}`;
    const entry =
      grouped.get(key) ??
      ({ city, region, count: 0, latSum: 0, lngSum: 0, coords: 0 } satisfies {
        city: string;
        region: string;
        count: number;
        latSum: number;
        lngSum: number;
        coords: number;
      });

    entry.count += venue._count.events;
    if (typeof venue.lat === 'number' && typeof venue.lng === 'number') {
      entry.latSum += venue.lat;
      entry.lngSum += venue.lng;
      entry.coords += 1;
    }
    grouped.set(key, entry);
  }

  return [...grouped.values()]
    .filter((entry) => entry.count > 0)
    .map((entry) => ({
      city: entry.city,
      region: entry.region,
      count: entry.count,
      lat: entry.coords > 0 ? entry.latSum / entry.coords : null,
      lng: entry.coords > 0 ? entry.lngSum / entry.coords : null,
    }))
    .sort((a, b) => b.count - a.count || a.city.localeCompare(b.city));
});

export async function findNearestCity(
  lat: number,
  lng: number,
): Promise<{ city: CitySummary; distanceMiles: number } | null> {
  const cities = await getCitySummaries();
  let best: { city: CitySummary; distanceMiles: number } | null = null;

  for (const city of cities) {
    if (typeof city.lat !== 'number' || typeof city.lng !== 'number') continue;
    const distanceMiles = haversineMiles({ lat, lng }, { lat: city.lat, lng: city.lng });
    if (!best || distanceMiles < best.distanceMiles) best = { city, distanceMiles };
  }

  return best;
}

/* ── OpenStreetMap Nominatim geocoding (no API key required) ──────────────── */

const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org';
const GEOCODE_CACHE_TTL_MS = 60 * 60 * 1000;
const GEOCODE_MIN_INTERVAL_MS = 1_100;

const geocodeCache = new Map<string, { expiresAt: number; value: unknown }>();
let nextRequestAt = 0;

type NominatimAddress = Record<string, string | undefined>;

type NominatimPlace = {
  lat?: string;
  lon?: string;
  name?: string;
  display_name?: string;
  addresstype?: string;
  address?: NominatimAddress;
};

function userAgent(): string {
  let appUrl = 'http://localhost:3000';
  try {
    appUrl = getEnv().NEXT_PUBLIC_APP_URL;
  } catch {
    // Environment not ready (e.g. build time) — the default is fine for a UA.
  }
  return `Local-Event-Hub/1.0 (+${appUrl})`;
}

async function cached<T>(key: string, loader: () => Promise<T | null>, ttlMs = GEOCODE_CACHE_TTL_MS): Promise<T | null> {
  const hit = geocodeCache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.value as T;

  const value = await loader();
  if (value === null) return null;

  if (geocodeCache.size > 250) geocodeCache.clear();
  geocodeCache.set(key, { expiresAt: Date.now() + ttlMs, value });
  return value;
}

async function nominatim<T>(path: string, params: Record<string, string>): Promise<T | null> {
  // Nominatim's usage policy asks for at most one request per second.
  const wait = nextRequestAt - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  nextRequestAt = Date.now() + GEOCODE_MIN_INTERVAL_MS;

  try {
    const url = new URL(`${NOMINATIM_BASE}${path}`);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);

    const response = await fetch(url, {
      headers: { 'User-Agent': userAgent(), 'Accept-Language': 'en' },
      signal: AbortSignal.timeout(7_000),
      cache: 'no-store',
    });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch (error) {
    log('warn', 'geocode.request_failed', { path, error });
    return null;
  }
}

function toSuggestion(place: NominatimPlace): LocationSuggestion | null {
  const address = place.address ?? {};
  const city =
    address.city ||
    address.town ||
    address.village ||
    address.municipality ||
    address.city_district ||
    place.name ||
    '';
  if (!city.trim()) return null;

  const region = address.state || address.state_district || address.county || '';
  const country = address.country || '';
  const lat = place.lat ? Number(place.lat) : null;
  const lng = place.lon ? Number(place.lon) : null;

  return {
    city: city.trim(),
    region: region.trim(),
    country: country.trim(),
    label: cityLabel(city, region),
    lat: Number.isFinite(lat) ? lat : null,
    lng: Number.isFinite(lng) ? lng : null,
    source: 'remote',
  };
}

export async function searchCities(query: string): Promise<LocationSuggestion[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  return (
    (await cached(`search:${q.toLowerCase()}`, async () => {
      const places = await nominatim<NominatimPlace[]>('/search', {
        q,
        format: 'jsonv2',
        addressdetails: '1',
        limit: '6',
        featureType: 'city',
      });
      if (!places) return null;

      const seen = new Set<string>();
      const results: LocationSuggestion[] = [];
      for (const place of places) {
        const suggestion = toSuggestion(place);
        if (!suggestion) continue;
        const key = `${suggestion.city.toLowerCase()}|${suggestion.region.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        results.push(suggestion);
      }
      return results;
    })) ?? []
  );
}

export async function reverseGeocode(lat: number, lng: number): Promise<LocationSuggestion | null> {
  return cached(`reverse:${lat.toFixed(2)}:${lng.toFixed(2)}`, async () => {
    const place = await nominatim<NominatimPlace>('/reverse', {
      lat: String(lat),
      lon: String(lng),
      format: 'jsonv2',
      addressdetails: '1',
      zoom: '10',
    });
    return place ? toSuggestion(place) : null;
  });
}

export async function geocodeCity(city: string): Promise<LocationSuggestion | null> {
  const results = await searchCities(city);
  return results[0] ?? null;
}

/* ── Resolution ───────────────────────────────────────────────────────────── */

/**
 * Turn raw device coordinates into a city-first location.
 *
 * 1. If the device is near a city we already cover, use that city so the whole
 *    app can filter by city name (and show distance-sorted events).
 * 2. Otherwise reverse-geocode the coordinates to name the place.
 * 3. If geocoding is unavailable, keep the coordinates and a generic label.
 */
export async function resolveDeviceLocation(lat: number, lng: number): Promise<ViewerLocation> {
  const nearest = await findNearestCity(lat, lng);

  if (nearest && nearest.distanceMiles <= 75) {
    return {
      city: nearest.city.city,
      region: nearest.city.region,
      country: '',
      lat,
      lng,
      label: cityLabel(nearest.city.city, nearest.city.region),
      source: 'device',
    };
  }

  const reverse = await reverseGeocode(lat, lng);
  if (reverse) {
    return normalizeLocation({ ...reverse, lat, lng, source: 'device' })!;
  }

  return {
    city: '',
    region: '',
    country: '',
    lat,
    lng,
    label: 'Your location',
    source: 'device',
  };
}

/** Local cities first, then geocoder results, de-duplicated. */
export async function suggestLocations(query: string): Promise<LocationSuggestion[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const cities = await getCitySummaries();
  const needle = q.toLowerCase();
  const local: LocationSuggestion[] = cities
    .filter(
      (city) =>
        city.city.toLowerCase().includes(needle) || city.region.toLowerCase().includes(needle),
    )
    .slice(0, 5)
    .map((city) => ({
      city: city.city,
      region: city.region,
      country: '',
      label: cityLabel(city.city, city.region),
      lat: city.lat,
      lng: city.lng,
      count: city.count,
      source: 'local' as const,
    }));

  const seen = new Set(local.map((item) => item.city.toLowerCase()));
  const remote = await searchCities(q);

  return [
    ...local,
    ...remote.filter((item) => !seen.has(item.city.toLowerCase())),
  ].slice(0, 8);
}
