/**
 * Hybrid duplicate detection for event listings.
 *
 * The same concert is routinely published by several calendars, each with its
 * own title spelling, venue formatting and start time. This module compares
 * two listings on the signals that survive that noise and returns a confidence
 * score with an explanation, so the pipeline can merge obvious matches and
 * send borderline ones to a human review queue.
 *
 * Everything here is pure so the scoring can be tuned with unit tests.
 */

import { haversineMiles } from '@/lib/geo';

export type DedupeFields = {
  title: string;
  description?: string | null;
  organiser?: string | null;
  venueName: string;
  city: string;
  lat?: number | null;
  lng?: number | null;
  startAt: Date;
  endAt: Date;
};

export type DedupeReasons = {
  title: number;
  time: number;
  venue: number;
  geo: number;
  organiser: number;
  semantic: number;
};

export type DedupeScore = {
  confidence: number;
  reasons: DedupeReasons;
};

/** Above this a match is merged without asking. */
export const AUTO_MERGE_CONFIDENCE = 0.82;
/** Above this the pair is queued for admin review. */
export const REVIEW_CONFIDENCE = 0.55;

const WEIGHTS: DedupeReasons = {
  title: 0.38,
  time: 0.22,
  venue: 0.14,
  geo: 0.1,
  organiser: 0.06,
  semantic: 0.1,
};

const STOP_WORDS = new Set([
  'the',
  'a',
  'an',
  'and',
  'or',
  'with',
  'for',
  'at',
  'in',
  'of',
  'on',
  'to',
  'by',
  'from',
  'x',
  'vs',
]);

function tokens(value: string): string[] {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token) && !/^\d{4}$/.test(token));
}

export function normalizeTitle(title: string): string {
  return tokens(title).join(' ');
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const value of a) if (b.has(value)) intersection += 1;
  return intersection / (a.size + b.size - intersection);
}

function trigrams(value: string): Set<string> {
  const set = new Set<string>();
  const padded = ` ${value} `;
  for (let index = 0; index + 3 <= padded.length; index += 1) {
    set.add(padded.slice(index, index + 3));
  }
  return set;
}

function dice(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const value of a) if (b.has(value)) intersection += 1;
  return (2 * intersection) / (a.size + b.size);
}

/** Max of token overlap, character trigram similarity, and containment. */
export function titleSimilarity(left: string, right: string): number {
  const a = tokens(left);
  const b = tokens(right);
  if (a.length === 0 || b.length === 0) return 0;

  const setA = new Set(a);
  const setB = new Set(b);
  const overlap = jaccard(setA, setB);

  const joinedA = a.join(' ');
  const joinedB = b.join(' ');
  const containment =
    joinedA.includes(joinedB) || joinedB.includes(joinedA)
      ? Math.min(joinedA.length, joinedB.length) / Math.max(joinedA.length, joinedB.length)
      : 0;

  const chars = dice(trigrams(joinedA), trigrams(joinedB));

  return Math.min(1, Math.max(overlap, chars * 0.95, containment));
}

const HOUR = 3_600_000;

/** How likely two listings describe the same slot of time. */
export function timeSimilarity(a: DedupeFields, b: DedupeFields): number {
  const startDelta = Math.abs(a.startAt.getTime() - b.startAt.getTime()) / HOUR;
  const overlaps =
    a.startAt.getTime() <= b.endAt.getTime() && b.startAt.getTime() <= a.endAt.getTime();

  if (startDelta <= 1) return 1;
  if (overlaps && startDelta <= 24) return 0.92;
  if (overlaps) return 0.8;
  if (startDelta <= 24) return 0.6;
  if (startDelta <= 72) return 0.3;
  return 0;
}

function genericVenue(name: string): boolean {
  return /venue to be announced|tba|online|virtual/i.test(name);
}

export function venueSimilarity(a: DedupeFields, b: DedupeFields): number {
  const left = normalizeTitle(a.venueName);
  const right = normalizeTitle(b.venueName);
  if (!left || !right || genericVenue(a.venueName) || genericVenue(b.venueName)) {
    return a.city.trim().toLowerCase() === b.city.trim().toLowerCase() ? 0.55 : 0.4;
  }
  if (left === right) return 1;
  const overlap = jaccard(new Set(left.split(' ')), new Set(right.split(' ')));
  if (overlap > 0) return Math.min(0.95, 0.5 + overlap * 0.5);
  return a.city.trim().toLowerCase() === b.city.trim().toLowerCase() ? 0.45 : 0.2;
}

export function geoSimilarity(a: DedupeFields, b: DedupeFields): number {
  if (
    typeof a.lat !== 'number' ||
    typeof a.lng !== 'number' ||
    typeof b.lat !== 'number' ||
    typeof b.lng !== 'number'
  ) {
    return a.city.trim().toLowerCase() === b.city.trim().toLowerCase() ? 0.6 : 0.35;
  }

  const miles = haversineMiles(
    { lat: a.lat, lng: a.lng },
    { lat: b.lat, lng: b.lng },
  );
  if (miles <= 0.2) return 1;
  if (miles <= 1) return 0.9;
  if (miles <= 5) return 0.65;
  if (miles <= 25) return 0.35;
  return 0.1;
}

export function organiserSimilarity(a: DedupeFields, b: DedupeFields): number {
  const left = normalizeTitle(a.organiser ?? '');
  const right = normalizeTitle(b.organiser ?? '');
  if (!left || !right) return 0.5;
  if (left === right) return 1;
  const overlap = jaccard(new Set(left.split(' ')), new Set(right.split(' ')));
  return overlap > 0 ? 0.6 + overlap * 0.4 : 0.2;
}

export function semanticSimilarity(a: DedupeFields, b: DedupeFields): number {
  const left = tokens(`${a.title} ${a.description ?? ''}`);
  const right = tokens(`${b.title} ${b.description ?? ''}`);
  if (left.length < 4 || right.length < 4) return 0.5;
  return jaccard(new Set(left), new Set(right));
}

/**
 * Confidence that two listings are the same event. `0` means unrelated,
 * `1` means near-certain.
 */
export function dedupeConfidence(a: DedupeFields, b: DedupeFields): DedupeScore {
  const reasons: DedupeReasons = {
    title: titleSimilarity(a.title, b.title),
    time: timeSimilarity(a, b),
    venue: venueSimilarity(a, b),
    geo: geoSimilarity(a, b),
    organiser: organiserSimilarity(a, b),
    semantic: semanticSimilarity(a, b),
  };

  let confidence =
    reasons.title * WEIGHTS.title +
    reasons.time * WEIGHTS.time +
    reasons.venue * WEIGHTS.venue +
    reasons.geo * WEIGHTS.geo +
    reasons.organiser * WEIGHTS.organiser +
    reasons.semantic * WEIGHTS.semantic;

  // Distinct dates cannot be the same one-off event, no matter how similar the
  // text is. Series with identical titles are handled by the source's own id.
  if (reasons.time === 0) confidence = Math.min(confidence, 0.3);

  // A vague match on both text and place is almost certainly a coincidence
  // ("Tech meetup" in the same city every week).
  if (reasons.title < 0.45 && reasons.geo < 0.7 && reasons.venue < 0.7) {
    confidence = Math.min(confidence, 0.35);
  }

  return { confidence: Math.max(0, Math.min(1, confidence)), reasons };
}

export function describeReasons(reasons: DedupeReasons): string {
  return Object.entries(reasons)
    .sort(([, a], [, b]) => b - a)
    .map(([name, value]) => `${name} ${(value * 100).toFixed(0)}%`)
    .join(' · ');
}
