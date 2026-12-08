/**
 * Hybrid event ranking.
 *
 * The score is deliberately explainable: seven components, each normalised to
 * 0–100, combined with configurable weights. Popularity is capped at 8% so a
 * nearby niche hackathon can outrank a distant arena concert for a viewer whose
 * signals say they like hackathons — which is the whole point of a recommender.
 */

import { haversineMiles, type Coordinates } from '@/lib/geo';

export type RankCandidate = {
  id: string;
  title: string;
  summary?: string | null;
  description?: string | null;
  categorySlug: string;
  subcategory?: string | null;
  organiser?: string | null;
  venueName: string;
  city: string;
  lat?: number | null;
  lng?: number | null;
  startAt: Date;
  endAt: Date;
  priceMin?: number | null;
  priceMax?: number | null;
  availability?: string | null;
  heroImageUrl?: string | null;
  sourceUrl?: string | null;
  goingCount?: number;
  savedCount?: number;
  capacity?: number | null;
};

export type ViewerSignals = {
  /** Category slug → accumulated affinity (views, saves, RSVPs). */
  interests: Record<string, number>;
  /** Event id → collaborative score, normalised 0–1 upstream. */
  collaborative?: Record<string, number>;
  venueAffinity?: Record<string, number>;
  organiserAffinity?: Record<string, number>;
  budgetMax?: number | null;
  center?: Coordinates | null;
  radiusMiles?: number;
  now?: Date;
};

export type RankingWeights = {
  location: number;
  interest: number;
  collaborative: number;
  quality: number;
  time: number;
  popularity: number;
  budget: number;
  availability: number;
};

export const DEFAULT_WEIGHTS: RankingWeights = {
  location: 0.22,
  interest: 0.18,
  collaborative: 0.1,
  quality: 0.13,
  time: 0.13,
  popularity: 0.08,
  budget: 0.1,
  availability: 0.06,
};

export type ScoredEvent<T extends RankCandidate> = {
  event: T;
  score: number;
  components: Record<keyof RankingWeights, number>;
  reasons: string[];
};

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function normaliseAffinity(map: Record<string, number>, key: string): number {
  const values = Object.values(map).filter((value) => Number.isFinite(value) && value > 0);
  const max = values.length ? Math.max(...values) : 0;
  if (max <= 0) return 0;
  return clamp01((map[key] ?? 0) / max);
}

function locationScore(event: RankCandidate, signals: ViewerSignals): number {
  const center = signals.center;
  if (!center) {
    // Without coordinates, the caller has already scoped by city.
    return 55;
  }
  if (typeof event.lat !== 'number' || typeof event.lng !== 'number') return 35;

  const miles = haversineMiles(center, { lat: event.lat, lng: event.lng });
  const limit = signals.radiusMiles ?? 25;
  if (miles <= limit) {
    // Closer is better, but everything inside the radius stays discoverable.
    return 100 - (miles / Math.max(limit, 1)) * 45;
  }
  // Outside the radius, fade to zero across a further radius.
  const over = miles - limit;
  return Math.max(0, 55 - (over / Math.max(limit, 1)) * 55);
}

function interestScore(event: RankCandidate, signals: ViewerSignals): number {
  const category = normaliseAffinity(signals.interests, event.categorySlug);
  const subcategory = event.subcategory
    ? normaliseAffinity(signals.interests, `sub:${event.subcategory.toLowerCase()}`)
    : 0;
  const venue = event.venueName
    ? normaliseAffinity(signals.venueAffinity ?? {}, event.venueName.toLowerCase())
    : 0;
  const organiser = event.organiser
    ? normaliseAffinity(signals.organiserAffinity ?? {}, event.organiser.toLowerCase())
    : 0;

  const best = Math.max(category, subcategory * 0.9, venue * 0.8, organiser * 0.7);
  // A viewer with no history gets a neutral 40 rather than a misleading 0.
  const hasHistory = Object.keys(signals.interests).length > 0;
  return hasHistory ? 30 + best * 70 : 40;
}

function qualityScore(event: RankCandidate): number {
  let score = 0;
  if (event.heroImageUrl) score += 25;
  const description = (event.description ?? '').trim();
  if (description.length > 80) score += 20;
  if (description.length > 400) score += 10;
  if (event.organiser) score += 10;
  if (event.priceMin !== null && event.priceMin !== undefined) score += 10;
  if (typeof event.lat === 'number' && typeof event.lng === 'number') score += 10;
  if (event.sourceUrl) score += 10;
  if (event.subcategory) score += 5;
  return Math.min(100, score);
}

function timeScore(event: RankCandidate, now: Date): number {
  const days = (event.startAt.getTime() - now.getTime()) / 86_400_000;
  if (days < 0) return 0;
  if (days <= 1) return 100;
  if (days <= 3) return 94;
  if (days <= 7) return 85;
  if (days <= 14) return 72;
  if (days <= 30) return 55;
  if (days <= 60) return 35;
  return 20;
}

function popularityScore(event: RankCandidate): number {
  const signals = (event.goingCount ?? 0) + (event.savedCount ?? 0) * 1.5;
  if (signals <= 0) return 20;
  // Log-scaled: 100 RSVPs should not flatten everything above it.
  return Math.min(100, 20 + Math.log1p(signals) * 22);
}

function budgetScore(event: RankCandidate, signals: ViewerSignals): number {
  const budget = signals.budgetMax;
  const price = event.priceMin ?? null;
  if (event.priceMin === 0 && event.priceMax === 0) return 100;
  if (budget === null || budget === undefined) return price === null ? 55 : 65;
  if (price === null) return 50;
  if (price <= budget) return 100;
  return Math.max(0, 100 - ((price - budget) / Math.max(budget, 1)) * 100);
}

function availabilityScore(event: RankCandidate): number {
  switch ((event.availability ?? 'UNKNOWN').toUpperCase()) {
    case 'AVAILABLE':
      return 100;
    case 'WAITLIST':
      return 65;
    case 'UNKNOWN':
      return 55;
    case 'SOLD_OUT':
      return 25;
    case 'POSTPONED':
      return 10;
    case 'CANCELLED':
    case 'ENDED':
      return 0;
    default:
      return 50;
  }
}

export function scoreEvent<T extends RankCandidate>(
  event: T,
  signals: ViewerSignals,
  weights: RankingWeights = DEFAULT_WEIGHTS,
): ScoredEvent<T> {
  const now = signals.now ?? new Date();
  const components: Record<keyof RankingWeights, number> = {
    location: locationScore(event, signals),
    interest: interestScore(event, signals),
    collaborative: clamp01(signals.collaborative?.[event.id] ?? 0) * 100,
    quality: qualityScore(event),
    time: timeScore(event, now),
    popularity: popularityScore(event),
    budget: budgetScore(event, signals),
    availability: availabilityScore(event),
  };

  const totalWeight = Object.values(weights).reduce((sum, value) => sum + value, 0) || 1;
  const score =
    (Object.keys(weights) as Array<keyof RankingWeights>).reduce(
      (sum, key) => sum + components[key] * weights[key],
      0,
    ) / totalWeight;

  const reasons: string[] = [];
  if (components.location >= 80) reasons.push('close to you');
  if (components.interest >= 60) reasons.push(`matches your interest in ${event.categorySlug}`);
  if (components.collaborative >= 50) reasons.push('popular with similar viewers');
  if (components.time >= 85) reasons.push('happening soon');
  if (components.budget >= 90) reasons.push('within your budget');
  if (components.quality >= 75) reasons.push('complete listing');

  return { event, score: Math.round(score * 10) / 10, components, reasons };
}

export function rankEvents<T extends RankCandidate>(
  events: T[],
  signals: ViewerSignals,
  options: { weights?: RankingWeights; limit?: number } = {},
): Array<ScoredEvent<T>> {
  const seen = new Set<string>();
  const scored = events
    .filter((event) => {
      if (seen.has(event.id)) return false;
      seen.add(event.id);
      return true;
    })
    .map((event) => scoreEvent(event, signals, options.weights))
    .sort(
      (a, b) =>
        b.score - a.score || a.event.startAt.getTime() - b.event.startAt.getTime(),
    );

  return options.limit ? scored.slice(0, options.limit) : scored;
}
