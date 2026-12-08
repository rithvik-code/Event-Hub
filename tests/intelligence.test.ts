import { describe, expect, it } from 'vitest';
import { classifyEvent, extractPrice, normalizeCategorySlug } from '@/lib/ingest/categories';
import { dedupeConfidence, titleSimilarity, AUTO_MERGE_CONFIDENCE } from '@/lib/ingest/dedupe';
import { parseNaturalQuery } from '@/lib/search/natural';
import { rankEvents, scoreEvent, DEFAULT_WEIGHTS } from '@/lib/recommend';

const NOW = new Date('2026-06-01T12:00:00.000Z');

describe('event classification', () => {
  it('recognises the requested categories from title alone', () => {
    expect(classifyEvent({ title: 'Bengaluru AI Hackathon 2026' }).categorySlug).toBe('hackathons');
    expect(classifyEvent({ title: 'React India Conference' }).categorySlug).toBe('tech');
    expect(classifyEvent({ title: 'Stand-up night with local comics' }).categorySlug).toBe('comedy');
    expect(classifyEvent({ title: 'Sunday morning yoga in the park' }).categorySlug).toBe('wellness');
    expect(classifyEvent({ title: 'Indie music festival' }).categorySlug).toBe('concerts');
    expect(classifyEvent({ title: 'Street food carnival' }).categorySlug).toBe('food');
    expect(classifyEvent({ title: 'Founders networking mixer' }).categorySlug).toBe('networking');
    expect(classifyEvent({ title: 'Beginner pottery workshop' }).categorySlug).toBe('workshops');
  });

  it('reports the signals that decided the category', () => {
    const result = classifyEvent({ title: 'Valorant LAN party and esports finals' });
    expect(result.categorySlug).toBe('tech');
    expect(result.subcategory).toBe('Gaming');
    expect(result.signals.length).toBeGreaterThan(0);
    expect(result.confidence).toBeGreaterThan(0.5);
  });

  it('falls back without inventing confidence', () => {
    const result = classifyEvent({ title: 'Mystery gathering', fallback: 'community' });
    expect(result.categorySlug).toBe('community');
    expect(result.confidence).toBeLessThan(0.5);
  });
});

describe('category aliases and prices', () => {
  it('maps legacy connector slugs to the new taxonomy', () => {
    expect(normalizeCategorySlug('music')).toBe('music');
    expect(normalizeCategorySlug('concert')).toBe('concerts');
    expect(normalizeCategorySlug('technology')).toBe('tech');
    expect(normalizeCategorySlug('hackathon')).toBe('hackathons');
    expect(normalizeCategorySlug('nonsense')).toBeNull();
  });

  it('only trusts explicit currency and free-entry phrasing', () => {
    expect(extractPrice('Tickets from ₹499, VIP ₹1,499')).toEqual({
      isFree: false,
      priceMin: 499,
      priceMax: 1499,
    });
    expect(extractPrice('Entry is free for students').isFree).toBe(true);
    expect(extractPrice('A priceless evening of music')).toEqual({
      isFree: false,
      priceMin: null,
      priceMax: null,
    });
  });
});

describe('duplicate detection', () => {
  const base = {
    title: 'Sunburn Arena ft. The Local Collective',
    venueName: 'Phoenix Marketcity',
    city: 'Bengaluru',
    lat: 12.9959,
    lng: 77.6974,
    startAt: new Date('2026-07-10T14:00:00.000Z'),
    endAt: new Date('2026-07-10T18:00:00.000Z'),
  };

  it('merges the same listing written two ways', () => {
    const other = {
      ...base,
      title: 'Sunburn Arena — The Local Collective (Live)',
      venueName: 'Phoenix Market City',
      lat: 12.996,
      lng: 77.6975,
    };
    expect(titleSimilarity(base.title, other.title)).toBeGreaterThan(0.6);
    expect(dedupeConfidence(base, other).confidence).toBeGreaterThanOrEqual(AUTO_MERGE_CONFIDENCE);
  });

  it('never merges events on different dates', () => {
    const nextWeek = {
      ...base,
      startAt: new Date('2026-07-17T14:00:00.000Z'),
      endAt: new Date('2026-07-17T18:00:00.000Z'),
    };
    expect(dedupeConfidence(base, nextWeek).confidence).toBeLessThan(0.55);
  });

  it('keeps unrelated events apart', () => {
    const other = {
      ...base,
      title: 'Sunday pottery workshop',
      venueName: 'Cubbon Park',
      lat: 12.9763,
      lng: 77.5929,
    };
    expect(dedupeConfidence(base, other).confidence).toBeLessThan(0.4);
  });
});

describe('natural-language search', () => {
  it('extracts category, distance and budget', () => {
    const parsed = parseNaturalQuery('hackathons within 15 km under ₹1000 this weekend');
    expect(parsed.category).toBe('hackathons');
    expect(parsed.radiusKm).toBe(15);
    expect(parsed.radiusMiles).toBeGreaterThan(9);
    expect(parsed.priceMax).toBe(1000);
    expect(parsed.when).toBe('weekend');
    expect(parsed.q).toBe('');
    expect(parsed.explanation.length).toBeGreaterThan(0);
  });

  it('supports miles, free events and near me', () => {
    const parsed = parseNaturalQuery('free concerts within 10 miles near me');
    expect(parsed.free).toBe(true);
    expect(parsed.category).toBe('concerts');
    expect(parsed.nearMe).toBe(true);
    expect(Math.round(parsed.radiusKm ?? 0)).toBe(16);
  });

  it('keeps unmatched words as a keyword query', () => {
    const parsed = parseNaturalQuery('horror themed events tonight');
    expect(parsed.q).toContain('horror');
    expect(parsed.q).not.toContain('events');
    expect(parsed.when).toBe('today');
  });

  it('keeps a plain genre search as a keyword and invents no filters', () => {
    const parsed = parseNaturalQuery('jazz');
    expect(parsed.category).toBeUndefined();
    expect(parsed.q).toBe('jazz');
    expect(parsed.priceMax).toBeUndefined();
    expect(parsed.radiusKm).toBeUndefined();
  });
});

describe('event ranking', () => {
  const build = (overrides: Partial<Parameters<typeof scoreEvent>[0]> = {}) => ({
    id: `event-${Math.random().toString(36).slice(2, 8)}`,
    title: 'Event',
    summary: '',
    description: '',
    categorySlug: 'tech',
    subcategory: null,
    organiser: null,
    venueName: 'Venue',
    city: 'Bengaluru',
    lat: 12.9716,
    lng: 77.5946,
    startAt: new Date(NOW.getTime() + 2 * 86_400_000),
    endAt: new Date(NOW.getTime() + 2 * 86_400_000 + 3 * 3_600_000),
    priceMin: null,
    priceMax: null,
    availability: 'AVAILABLE',
    heroImageUrl: null,
    sourceUrl: null,
    goingCount: 0,
    savedCount: 0,
    capacity: null,
    ...overrides,
  });

  it('weights add up to one so scores stay on a 0–100 scale', () => {
    const total = Object.values(DEFAULT_WEIGHTS).reduce((sum, value) => sum + value, 0);
    expect(total).toBeCloseTo(1, 5);
  });

  it('rewards a nearby event over a distant one for the same viewer', () => {
    const near = build({ id: 'near' });
    const far = build({ id: 'far', lat: 13.0827, lng: 80.2707 });
    const signals = { interests: {}, center: { lat: 12.9716, lng: 77.5946 }, now: NOW };
    expect(scoreEvent(near, signals).score).toBeGreaterThan(scoreEvent(far, signals).score);
  });

  it('boosts a viewer\u2019s favourite category', () => {
    const tech = build({ id: 'tech', categorySlug: 'tech' });
    const comedy = build({ id: 'comedy', categorySlug: 'comedy' });
    const signals = { interests: { tech: 10 }, now: NOW };
    expect(scoreEvent(tech, signals).score).toBeGreaterThan(scoreEvent(comedy, signals).score);
    expect(scoreEvent(tech, signals).reasons.join(' ')).toContain('tech');
  });

  it('demotes cancelled events and caps results', () => {
    const live = build({ id: 'live' });
    const cancelled = build({ id: 'cancelled', availability: 'CANCELLED' });
    const signals = { interests: {}, now: NOW };
    const ranked = rankEvents([cancelled, live], signals, { limit: 1 });
    expect(ranked).toHaveLength(1);
    expect(ranked[0]!.event.id).toBe('live');
  });
});
