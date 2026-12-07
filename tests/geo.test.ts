import { describe, expect, it } from 'vitest';
import {
  boundingBox,
  clampRadius,
  formatDistanceMiles,
  haversineMiles,
  isValidCoordinates,
  parseCoordinates,
} from '@/lib/geo';

const PORTLAND = { lat: 45.5152, lng: -122.6784 };
const SEATTLE = { lat: 47.6062, lng: -122.3321 };

describe('haversineMiles', () => {
  it('returns zero for the same point', () => {
    expect(haversineMiles(PORTLAND, PORTLAND)).toBe(0);
  });

  it('measures Portland to Seattle within a mile of the real distance', () => {
    const distance = haversineMiles(PORTLAND, SEATTLE);
    expect(distance).toBeGreaterThan(140);
    expect(distance).toBeLessThan(150);
  });
});

describe('boundingBox', () => {
  it('contains the center and produces one longitude range away from the dateline', () => {
    const box = boundingBox(PORTLAND, 10);
    expect(box.minLat).toBeLessThan(PORTLAND.lat);
    expect(box.maxLat).toBeGreaterThan(PORTLAND.lat);
    expect(box.lngRanges).toHaveLength(1);
    expect(box.lngRanges[0]!.min).toBeLessThan(PORTLAND.lng);
    expect(box.lngRanges[0]!.max).toBeGreaterThan(PORTLAND.lng);
  });

  it('splits into two ranges when the box crosses the antimeridian', () => {
    const box = boundingBox({ lat: 0, lng: 179.9 }, 50);
    expect(box.lngRanges).toHaveLength(2);
    expect(box.lngRanges[0]!.min).toBeGreaterThan(179);
    expect(box.lngRanges[1]!.min).toBe(-180);
  });

  it('handles a pole without producing NaN', () => {
    const box = boundingBox({ lat: 89.9, lng: 0 }, 50);
    expect(Number.isFinite(box.minLat)).toBe(true);
    expect(Number.isFinite(box.maxLat)).toBe(true);
    expect(box.lngRanges[0]!.min).toBeLessThanOrEqual(-180 + 0.001);
  });
});

describe('clampRadius', () => {
  it('clamps to the supported range and defaults invalid values', () => {
    expect(clampRadius(0)).toBe(1);
    expect(clampRadius(500)).toBe(100);
    expect(clampRadius(Number.NaN)).toBe(25);
    expect(clampRadius(12)).toBe(12);
  });
});

describe('formatDistanceMiles', () => {
  it('formats short and long distances', () => {
    expect(formatDistanceMiles(0.04)).toBe('Less than 0.1 mi');
    expect(formatDistanceMiles(2.34)).toBe('2.3 mi');
    expect(formatDistanceMiles(12.6)).toBe('13 mi');
  });
});

describe('coordinate validation', () => {
  it('accepts valid coordinates and rejects out-of-range ones', () => {
    expect(isValidCoordinates(45.5, -122.6)).toBe(true);
    expect(isValidCoordinates(91, 0)).toBe(false);
    expect(isValidCoordinates(0, 181)).toBe(false);
    expect(isValidCoordinates(Number.NaN, 0)).toBe(false);
  });

  it('parses a lat,lng pair', () => {
    expect(parseCoordinates('45.5,-122.6')).toEqual({ lat: 45.5, lng: -122.6 });
    expect(parseCoordinates('91,0')).toBeNull();
    expect(parseCoordinates('nope')).toBeNull();
    expect(parseCoordinates(null)).toBeNull();
  });
});
