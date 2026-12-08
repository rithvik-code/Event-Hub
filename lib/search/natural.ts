/**
 * Natural-language event search.
 *
 * Turns a phrase such as "find AI workshops within 15 km under ₹1000 this
 * weekend" into the same structured filters the browse page already uses.
 * Deterministic and dependency-free: no model call, no network. The residual
 * words remain a keyword query, so "horror-themed events" still searches
 * descriptions for "horror".
 */

export type NaturalWhen = 'today' | 'tomorrow' | 'weekend' | 'week' | 'month';

export type NaturalQuery = {
  /** Words left after the structured filters were understood. */
  q: string;
  category?: string;
  subcategory?: string;
  when?: NaturalWhen;
  priceMax?: number;
  free?: boolean;
  radiusMiles?: number;
  radiusKm?: number;
  nearMe: boolean;
  /** Human-readable account of what was understood. */
  explanation: string[];
};

const CATEGORY_PHRASES: Array<{ pattern: RegExp; category: string; subcategory?: string }> = [
  { pattern: /\bhackathons?\b/i, category: 'hackathons' },
  { pattern: /\b(buildathons?|coding sprints?)\b/i, category: 'hackathons' },
  { pattern: /\b(conferences?|tech talks?|summits?)\b/i, category: 'tech', subcategory: 'Conference' },
  { pattern: /\b(ai|artificial intelligence|machine learning|ml|llms?)\b/i, category: 'tech' },
  { pattern: /\b(workshops?|masterclass(?:es)?|bootcamps?)\b/i, category: 'workshops' },
  { pattern: /\b(concerts?|live music|live bands?|gigs?|dj sets?)\b/i, category: 'concerts' },
  { pattern: /\b(music festivals?|music fest)\b/i, category: 'concerts', subcategory: 'Music festival' },
  { pattern: /\b(music|singer|songwriter|acoustic)\b/i, category: 'music' },
  { pattern: /\b(stand[- ]?up|comedy|improv|open mics?)\b/i, category: 'comedy' },
  { pattern: /\b(theatres?|theaters?|plays?|drama)\b/i, category: 'theatre' },
  { pattern: /\b(movies?|films?|screenings?|cinema)\b/i, category: 'film' },
  { pattern: /\b(exhibitions?|expos?|art shows?|galleries)\b/i, category: 'arts' },
  { pattern: /\b(arts?|crafts?|pottery|photography)\b/i, category: 'arts' },
  { pattern: /\b(sports?|matches?|tournaments?|runs?|marathons?|pickleball|cricket|football)\b/i, category: 'sports' },
  { pattern: /\b(food|brunch|dinner|tasting|cooking|street food)\b/i, category: 'food' },
  { pattern: /\b(nightlife|club nights?|parties|party|pub crawl)\b/i, category: 'nightlife' },
  { pattern: /\b(yoga|meditation|wellness|breathwork|fitness)\b/i, category: 'wellness' },
  { pattern: /\b(networking|mixers?|pitch nights?)\b/i, category: 'networking' },
  { pattern: /\b(meetups?|meet-ups?|community|volunteer)\b/i, category: 'community' },
  { pattern: /\b(kids?|children|family)\b/i, category: 'kids' },
  { pattern: /\b(gaming|esports|board games?|valorant|bgmi)\b/i, category: 'tech', subcategory: 'Gaming' },
];

const WHEN_PHRASES: Array<{ pattern: RegExp; when: NaturalWhen }> = [
  { pattern: /\b(today|tonight)\b/i, when: 'today' },
  { pattern: /\btomorrow\b/i, when: 'tomorrow' },
  { pattern: /\b(this|coming|next) weekend\b/i, when: 'weekend' },
  { pattern: /\b(this week|next 7 days|next week)\b/i, when: 'week' },
  { pattern: /\b(this month|next 30 days)\b/i, when: 'month' },
];

const KM_PER_MILE = 1.609344;

function parsePrice(text: string): { priceMax?: number; free?: boolean; matched: string[] } {
  const matched: string[] = [];
  let priceMax: number | undefined;
  let free = false;

  if (/\b(free|no entry fee|free entry)\b/i.test(text)) {
    free = true;
    matched.push('free');
  }

  const pricePatterns = [
    /\b(?:under|below|less than|up to|max(?:imum)?|budget(?: of)?)\s*(?:₹|rs\.?|inr)?\s*([0-9][0-9,]*)\b/i,
    /\b(?:₹|rs\.?|inr)\s*([0-9][0-9,]*)\s*(?:or less|max|budget)?\b/i,
  ];

  for (const pattern of pricePatterns) {
    const match = text.match(pattern);
    if (!match) continue;
    const value = Number(match[1]!.replace(/,/g, ''));
    if (Number.isFinite(value) && value > 0) {
      priceMax = value;
      matched.push(`under ₹${value.toLocaleString('en-IN')}`);
      break;
    }
  }

  return { priceMax, free, matched };
}

function parseRadius(text: string): { radiusMiles?: number; radiusKm?: number; matched?: string } {
  const match = text.match(/\b(?:within|in|under|inside)?\s*([0-9]+(?:\.[0-9]+)?)\s*(km|kms|kilometres?|kilometers?|mi|miles?)\b/i);
  if (!match) return {};
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value <= 0) return {};
  const unit = match[2]!.toLowerCase();
  const km = unit.startsWith('mi') ? value * KM_PER_MILE : value;
  return {
    radiusKm: Math.round(km * 10) / 10,
    radiusMiles: Math.max(1, Math.round((km / KM_PER_MILE) * 10) / 10),
    matched: `within ${Math.round(km)} km`,
  };
}

/** Strip a matched phrase so the keyword search does not repeat it. */
function strip(text: string, patterns: RegExp[]): string {
  let result = text;
  for (const pattern of patterns) result = result.replace(pattern, ' ');
  return result
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;:.-]+|[\s,;:.-]+$/g, '')
    .trim();
}

export function parseNaturalQuery(input: string): NaturalQuery {
  const text = (input ?? '').trim();
  const explanation: string[] = [];
  if (!text) {
    return { q: '', nearMe: false, explanation };
  }

  let category: string | undefined;
  let subcategory: string | undefined;
  const categoryPatterns: RegExp[] = [];

  for (const phrase of CATEGORY_PHRASES) {
    if (category) break;
    if (phrase.pattern.test(text)) {
      category = phrase.category;
      subcategory = phrase.subcategory;
      categoryPatterns.push(phrase.pattern);
      explanation.push(`category: ${phrase.category}${phrase.subcategory ? ` (${phrase.subcategory})` : ''}`);
    }
  }

  let when: NaturalWhen | undefined;
  const whenPatterns: RegExp[] = [];
  for (const phrase of WHEN_PHRASES) {
    if (when) break;
    if (phrase.pattern.test(text)) {
      when = phrase.when;
      whenPatterns.push(phrase.pattern);
      explanation.push(`when: ${phrase.when}`);
    }
  }

  const price = parsePrice(text);
  if (price.free) explanation.push('free events only');
  if (price.priceMax) explanation.push(`under ₹${price.priceMax.toLocaleString('en-IN')}`);

  const radius = parseRadius(text);
  if (radius.matched) explanation.push(radius.matched);

  const nearMe = /\b(near me|nearby|around me|close to me)\b/i.test(text);
  if (nearMe) explanation.push('near your location');

  const cleaned = strip(text, [
    ...categoryPatterns,
    ...whenPatterns,
    /\b(?:within|in|under|inside)?\s*[0-9]+(?:\.[0-9]+)?\s*(?:km|kms|kilometres?|kilometers?|mi|miles?)\b/gi,
    /\b(?:under|below|less than|up to|max(?:imum)?|budget(?: of)?)\s*(?:₹|rs\.?|inr)?\s*[0-9][0-9,]*\b/gi,
    /\b(?:₹|rs\.?|inr)\s*[0-9][0-9,]*\s*(?:or less|max|budget)?\b/gi,
    /\b(free|near me|nearby|around me|close to me|events?|things to do|happening|show me|find|interesting)\b/gi,
  ]);

  return {
    q: cleaned,
    category,
    subcategory,
    when,
    priceMax: price.priceMax,
    free: price.free,
    radiusMiles: radius.radiusMiles,
    radiusKm: radius.radiusKm,
    nearMe,
    explanation,
  };
}
