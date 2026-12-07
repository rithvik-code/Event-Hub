'use server';

import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import {
  normalizeLocation,
  type LocationActionResult,
  type LocationSuggestion,
} from '@/lib/location';
import {
  clearViewerLocation,
  geocodeCity,
  resolveDeviceLocation,
  setViewerLocation,
  suggestLocations,
} from '@/lib/location-server';
import {
  checkRateLimit,
  clientIpFromHeaders,
  hashIdentity,
  RATE_LIMITS,
} from '@/lib/rate-limit';

const citySchema = z.object({
  city: z.string().trim().min(2, 'Enter a city name').max(80),
  region: z.string().trim().max(60).optional().default(''),
  country: z.string().trim().max(60).optional().default(''),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

const coordinatesSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

function refreshEverything() {
  revalidatePath('/', 'layout');
}

export async function setCityAction(input: {
  city: string;
  region?: string;
  country?: string;
  lat?: number;
  lng?: number;
}): Promise<LocationActionResult> {
  const parsed = citySchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid city' };
  }

  const { city, region, country } = parsed.data;
  let { lat, lng } = parsed.data;

  // A typed city (rather than a picked suggestion) has no coordinates yet.
  // Resolve them so "near me" and distance labels keep working.
  if (lat === undefined || lng === undefined) {
    const match = await geocodeCity(city);
    lat = match?.lat ?? undefined;
    lng = match?.lng ?? undefined;
  }

  const location = normalizeLocation({
    city,
    region,
    country,
    lat,
    lng,
    source: 'manual',
  });

  if (!location) return { ok: false, error: 'Enter a city name' };

  await setViewerLocation(location);
  refreshEverything();
  return { ok: true, location };
}

export async function detectDeviceLocationAction(input: {
  lat: number;
  lng: number;
}): Promise<LocationActionResult> {
  const parsed = coordinatesSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: 'Could not read your location. Search for a city instead.' };
  }

  const location = await resolveDeviceLocation(parsed.data.lat, parsed.data.lng);
  await setViewerLocation(location);
  refreshEverything();
  return { ok: true, location };
}

export async function clearLocationAction(): Promise<{ ok: true }> {
  await clearViewerLocation();
  refreshEverything();
  return { ok: true };
}

export async function suggestLocationsAction(query: string): Promise<LocationSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const headerList = await headers();
  const ip = clientIpFromHeaders(headerList);
  const limit = await checkRateLimit({
    key: `location:ip:${hashIdentity(`ip:${ip}`)}`,
    ...RATE_LIMITS.locationSearchIp,
  });
  if (!limit.allowed) return [];

  return suggestLocations(trimmed);
}
