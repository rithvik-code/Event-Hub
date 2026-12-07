/**
 * Small, dependency-free geo helpers used by "near me" search.
 *
 * Kept pure so the distance/bounding-box maths can be unit-tested without a
 * database. No user coordinates are ever persisted: they are used for the
 * duration of one query and then discarded.
 */

export type Coordinates = { lat: number; lng: number };

export type BoundingBox = {
  minLat: number;
  maxLat: number;
  /** One or two longitude ranges when the box crosses the antimeridian. */
  lngRanges: Array<{ min: number; max: number }>;
};

const EARTH_RADIUS_MILES = 3958.7613;
const MILES_PER_DEGREE_LAT = 69.0;

export const MIN_RADIUS_MILES = 1;
export const MAX_RADIUS_MILES = 100;
export const DEFAULT_RADIUS_MILES = 25;

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function isValidLatitude(value: unknown): value is number {
  return isFiniteNumber(value) && value >= -90 && value <= 90;
}

export function isValidLongitude(value: unknown): value is number {
  return isFiniteNumber(value) && value >= -180 && value <= 180;
}

export function isValidCoordinates(lat: unknown, lng: unknown): boolean {
  return isValidLatitude(lat) && isValidLongitude(lng);
}

/** Clamp a requested radius to the supported range. */
export function clampRadius(radiusMiles: unknown): number {
  if (!isFiniteNumber(radiusMiles)) return DEFAULT_RADIUS_MILES;
  return Math.min(MAX_RADIUS_MILES, Math.max(MIN_RADIUS_MILES, radiusMiles));
}

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** Great-circle distance in miles. */
export function haversineMiles(a: Coordinates, b: Coordinates): number {
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);
  const deltaLat = lat2 - lat1;
  const deltaLng = toRadians(b.lng - a.lng);

  const h =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLng / 2) ** 2;

  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * A conservative lat/lng box that fully contains the requested radius.
 *
 * The caller should still apply `haversineMiles` to the rows that come back —
 * the box is only an index-friendly pre-filter, not the final distance test.
 */
export function boundingBox(center: Coordinates, radiusMiles: number): BoundingBox {
  const radius = clampRadius(radiusMiles);
  const latDelta = radius / MILES_PER_DEGREE_LAT;
  const minLat = Math.max(-90, center.lat - latDelta);
  const maxLat = Math.min(90, center.lat + latDelta);

  const cosLat = Math.cos(toRadians(center.lat));
  const lngDelta =
    Math.abs(cosLat) < 1e-6 ? 180 : radius / (MILES_PER_DEGREE_LAT * Math.abs(cosLat));

  const lngRanges: Array<{ min: number; max: number }> = [];
  if (lngDelta >= 180) {
    lngRanges.push({ min: -180, max: 180 });
  } else {
    const minLng = center.lng - lngDelta;
    const maxLng = center.lng + lngDelta;
    if (minLng < -180) {
      lngRanges.push({ min: minLng + 360, max: 180 });
      lngRanges.push({ min: -180, max: maxLng });
    } else if (maxLng > 180) {
      lngRanges.push({ min: minLng, max: 180 });
      lngRanges.push({ min: -180, max: maxLng - 360 });
    } else {
      lngRanges.push({ min: minLng, max: maxLng });
    }
  }

  return { minLat, maxLat, lngRanges };
}

/** Human-friendly distance for event cards. */
export function formatDistanceMiles(miles: number): string {
  if (!isFiniteNumber(miles) || miles < 0) return '';
  if (miles < 0.1) return 'Less than 0.1 mi';
  if (miles < 10) return `${miles.toFixed(1)} mi`;
  return `${Math.round(miles)} mi`;
}

/**
 * Parse a `lat,lng` pair (used by URL/cookie helpers and tests).
 * Returns null for malformed or out-of-range input.
 */
export function parseCoordinates(value: string | null | undefined): Coordinates | null {
  if (!value) return null;
  const [latRaw, lngRaw] = value.split(',');
  if (latRaw === undefined || lngRaw === undefined) return null;
  const lat = Number(latRaw);
  const lng = Number(lngRaw);
  if (!isValidCoordinates(lat, lng)) return null;
  return { lat, lng };
}
