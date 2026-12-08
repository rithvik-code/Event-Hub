/**
 * Lightweight, deterministic event understanding.
 *
 * An LLM is not required to classify most listings: the title, summary, tags
 * and description of a real event are dense with signal ("hackathon", "stand-up",
 * "screening", "₹499"). This module scores that text against a curated rule set
 * and returns the browsing category, a finer subcategory, a confidence value,
 * and the terms that fired — so an admin can see *why* an event was filed the
 * way it was.
 *
 * The output shape is stable, so a hosted model can be added later as another
 * scorer without touching the pipeline.
 */

import type { IngestCategorySlug } from '@/lib/ingest/types';

export type EventKind =
  | 'concert'
  | 'music-festival'
  | 'hackathon'
  | 'conference'
  | 'workshop'
  | 'college-event'
  | 'sports'
  | 'comedy'
  | 'theatre'
  | 'film'
  | 'exhibition'
  | 'networking'
  | 'gaming'
  | 'cultural-festival'
  | 'food-festival'
  | 'meetup'
  | 'nightlife'
  | 'kids'
  | 'wellness'
  | 'community'
  | 'other';

export type Classification = {
  categorySlug: IngestCategorySlug;
  subcategory: string;
  kind: EventKind;
  confidence: number;
  signals: string[];
  scores: Partial<Record<IngestCategorySlug, number>>;
};

export const INGEST_CATEGORY_META: Record<
  IngestCategorySlug,
  { name: string; color: string }
> = {
  concerts: { name: 'Concerts', color: '#7c3aed' },
  music: { name: 'Music', color: '#8b5cf6' },
  comedy: { name: 'Comedy', color: '#f59e0b' },
  theatre: { name: 'Theatre', color: '#d946ef' },
  film: { name: 'Film', color: '#6366f1' },
  hackathons: { name: 'Hackathons', color: '#0ea5e9' },
  tech: { name: 'Tech', color: '#2563eb' },
  workshops: { name: 'Workshops', color: '#0891b2' },
  sports: { name: 'Sports', color: '#16a34a' },
  food: { name: 'Food', color: '#f97316' },
  nightlife: { name: 'Nightlife', color: '#a21caf' },
  arts: { name: 'Arts', color: '#ec4899' },
  wellness: { name: 'Wellness', color: '#10b981' },
  community: { name: 'Community', color: '#0d9488' },
  kids: { name: 'Kids', color: '#eab308' },
  networking: { name: 'Networking', color: '#3b82f6' },
};

type Rule = {
  category: IngestCategorySlug;
  kind: EventKind;
  subcategory: string;
  pattern: RegExp;
  /** Extra weight for rules that are unambiguous on their own. */
  weight?: number;
};

/**
 * Order matters only for ties; scoring is additive. Specific rules (food
 * festival) carry more weight than generic ones (festival).
 */
const RULES: Rule[] = [
  {
    category: 'hackathons',
    kind: 'hackathon',
    subcategory: 'Hackathon',
    pattern: /\b(hackathons?|buildathons?|hack ?nights?|coding sprints?|codefests?|code ?jam)\b/i,
    weight: 4,
  },
  {
    category: 'tech',
    kind: 'conference',
    subcategory: 'Conference',
    pattern:
      /\b(conferences?|summits?|devfests?|tech talks?|developer|software|startups?|founders?|artificial intelligence|\bai\b|llms?|machine learning|web3|blockchain|cybersecurity|cloud|devops|data science|demo day)\b/i,
    weight: 2,
  },
  {
    category: 'workshops',
    kind: 'workshop',
    subcategory: 'Workshop',
    pattern:
      /\b(workshops?|bootcamps?|masterclass(?:es)?|training|hands[- ]on|seminars?|tutorials?|classes)\b/i,
    weight: 2.5,
  },
  {
    category: 'networking',
    kind: 'networking',
    subcategory: 'Networking',
    pattern: /\b(networking|mixers?|pitch nights?|business meet|founders? meet|speed networking)\b/i,
    weight: 3,
  },
  {
    category: 'community',
    kind: 'meetup',
    subcategory: 'Meetup',
    pattern: /\b(meetups?|meet-ups?|user groups?|community meet|study group)\b/i,
    weight: 2,
  },
  {
    category: 'community',
    kind: 'college-event',
    subcategory: 'College event',
    pattern:
      /\b(colleges?|universit(?:y|ies)|campus|inter[- ]college|techfest|cultural fest|students?)\b/i,
    weight: 1.5,
  },
  {
    category: 'concerts',
    kind: 'concert',
    subcategory: 'Concert',
    pattern:
      /\b(concerts?|live music|live band|gigs?|dj sets?|dj nights?|singer|songwriter|acoustic|orchestra|choir|hip[- ]hop|rock band|edm|unplugged)\b/i,
    weight: 2.5,
  },
  {
    category: 'concerts',
    kind: 'music-festival',
    subcategory: 'Music festival',
    pattern: /\b(music festivals?|music fest|sangeet|indie fest)\b/i,
    weight: 4,
  },
  {
    category: 'comedy',
    kind: 'comedy',
    subcategory: 'Stand-up comedy',
    pattern: /\b(stand[- ]?up|comedy|improv|comedians?|roast|open mics?)\b/i,
    weight: 3,
  },
  {
    category: 'theatre',
    kind: 'theatre',
    subcategory: 'Theatre',
    pattern: /\b(theatres?|theaters?|stage plays?|drama|musicals?|puppetry|shakespeare)\b/i,
    weight: 3,
  },
  {
    category: 'film',
    kind: 'film',
    subcategory: 'Film screening',
    pattern:
      /\b(film festivals?|film screenings?|movie screenings?|cinema|premieres?|documentar(?:y|ies)|short films?)\b/i,
    weight: 3,
  },
  {
    category: 'sports',
    kind: 'sports',
    subcategory: 'Sports',
    pattern:
      /\b(match|tournament|league|marathons?|half marathon|10k|5k|run club|cycling|football|cricket|badminton|tennis|pickleball|basketball|kabaddi|athletics|triathlon)\b/i,
    weight: 2.5,
  },
  {
    category: 'food',
    kind: 'food-festival',
    subcategory: 'Food festival',
    pattern: /\b(food festivals?|street food|food trucks?|food market|food carnival)\b/i,
    weight: 4,
  },
  {
    category: 'food',
    kind: 'food-festival',
    subcategory: 'Food & drink',
    pattern:
      /\b(brunch|dinner|tasting|chef|cooking|baking|sourdough|wine|beer|coffee|potluck|restaurant)\b/i,
    weight: 1.5,
  },
  {
    category: 'nightlife',
    kind: 'nightlife',
    subcategory: 'Nightlife',
    pattern: /\b(nightlife|club night|after ?party|pub crawl|bar crawl|late night|warehouse party)\b/i,
    weight: 3,
  },
  {
    category: 'arts',
    kind: 'exhibition',
    subcategory: 'Exhibition',
    pattern:
      /\b(exhibitions?|expos?|art shows?|galleries|museums?|paintings?|sculpture|photography|pottery|ceramics|murals?|design week)\b/i,
    weight: 2.5,
  },
  {
    category: 'wellness',
    kind: 'wellness',
    subcategory: 'Wellness',
    pattern:
      /\b(yoga|meditation|breathwork|mindfulness|sound bath|wellness|therapy|healing|pilates|zumba|fitness)\b/i,
    weight: 2.5,
  },
  {
    category: 'kids',
    kind: 'kids',
    subcategory: 'Family & kids',
    pattern: /\b(kids|children|toddlers?|storytime|family[- ]friendly|family day)\b/i,
    weight: 2.5,
  },
  {
    category: 'tech',
    kind: 'gaming',
    subcategory: 'Gaming',
    pattern:
      /\b(gaming|esports|valorant|bgmi|pubg|counter[- ]strike|fifa|lans? party|board games?|dungeons|d&d)\b/i,
    weight: 3,
  },
  {
    category: 'community',
    kind: 'cultural-festival',
    subcategory: 'Cultural festival',
    pattern:
      /\b(cultural festivals?|diwali|holi|durga puja|onam|pongal|navratri|garba|mela|carnival|parade)\b/i,
    weight: 3,
  },
  {
    category: 'community',
    kind: 'community',
    subcategory: 'Community',
    pattern:
      /\b(community|volunteers?|charity|cleanups?|neighbou?rhood|civic|social|fundraisers?|support group)\b/i,
    weight: 1.5,
  },
];

/** Multi-word phrases are stronger evidence than a single common word. */
function fieldWeight(text: string, base: number): number {
  if (!text) return 0;
  const matches = text.match(/\S+/g)?.length ?? 0;
  return base + Math.min(matches / 80, 1);
}

export type ClassifyInput = {
  title: string;
  summary?: string | null;
  description?: string | null;
  tags?: string[] | null;
  /** Category a connector already decided on; used only as a fallback. */
  fallback?: IngestCategorySlug | null;
};

/**
 * Score an event's text and return its best category. Confidence is the share
 * of evidence held by the winning category, so a single weak keyword in a long
 * description does not masquerade as a certain classification.
 */
export function classifyEvent(input: ClassifyInput): Classification {
  const title = input.title ?? '';
  const summary = input.summary ?? '';
  const description = input.description ?? '';
  const tags = (input.tags ?? []).join(' ');

  const fields: Array<{ text: string; weight: number }> = [
    { text: title, weight: 3 },
    { text: tags, weight: 2.5 },
    { text: summary, weight: 2 },
    { text: description.slice(0, 2_000), weight: 1 },
  ];

  const scores = new Map<IngestCategorySlug, number>();
  const signals = new Set<string>();
  let bestRule: Rule | null = null;
  let bestRuleScore = 0;

  for (const rule of RULES) {
    const base = rule.weight ?? 1;
    let ruleScore = 0;
    for (const field of fields) {
      const matches = field.text.match(rule.pattern);
      if (!matches) continue;
      ruleScore += base * field.weight * fieldWeight(field.text, 1) * Math.min(matches.length, 3);
      signals.add(matches[0].toLowerCase());
    }
    if (ruleScore <= 0) continue;

    scores.set(rule.category, (scores.get(rule.category) ?? 0) + ruleScore);
    if (ruleScore > bestRuleScore) {
      bestRuleScore = ruleScore;
      bestRule = rule;
    }
  }

  if (!bestRule) {
    const fallback = input.fallback ?? 'community';
    return {
      categorySlug: fallback,
      subcategory: 'Other',
      kind: 'other',
      confidence: 0.2,
      signals: [],
      scores: {},
    };
  }

  const values = [...scores.values()].sort((a, b) => b - a);
  const top = values[0] ?? 0;
  const second = values[1] ?? 0;
  const confidence =
    second > 0 ? Math.min(0.99, top / (top + second)) : Math.min(0.99, 0.45 + top / 60);

  // The fallback wins only when the classifier found nothing meaningful.
  const categorySlug =
    bestRuleScore < 1.5 && input.fallback ? input.fallback : bestRule.category;

  return {
    categorySlug,
    subcategory: bestRule.subcategory,
    kind: bestRule.kind,
    confidence: Number(confidence.toFixed(2)),
    signals: [...signals].slice(0, 8),
    scores: Object.fromEntries([...scores.entries()].map(([key, value]) => [key, Math.round(value)])),
  };
}

const CATEGORY_ALIASES: Record<string, IngestCategorySlug> = {
  'music-festival': 'concerts',
  festival: 'concerts',
  festivals: 'concerts',
  'live-music': 'concerts',
  concert: 'concerts',
  'stand-up': 'comedy',
  standup: 'comedy',
  theater: 'theatre',
  theatre: 'theatre',
  movies: 'film',
  movie: 'film',
  screening: 'film',
  hackathon: 'hackathons',
  technology: 'tech',
  conference: 'tech',
  workshop: 'workshops',
  sport: 'sports',
  sports: 'sports',
  exhibitions: 'arts',
  exhibition: 'arts',
  'cultural-festival': 'community',
  meetup: 'community',
  meetups: 'community',
  'college-event': 'community',
  gaming: 'tech',
  networking: 'networking',
};

export function normalizeCategorySlug(value: string | null | undefined): IngestCategorySlug | null {
  if (!value) return null;
  const slug = value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  if (slug in INGEST_CATEGORY_META) return slug as IngestCategorySlug;
  return CATEGORY_ALIASES[slug] ?? null;
}

/**
 * Backwards-compatible helper for connectors that only have free-text tags.
 * Returns the winning browsing category.
 */
export function inferCategory(...parts: Array<string | null | undefined>): IngestCategorySlug {
  const text = parts.filter(Boolean).join(' ');
  return classifyEvent({ title: text, fallback: 'community' }).categorySlug;
}

const FREE_PATTERN = /\b(free (?:entry|entry pass|registration|to attend|event)|no entry fee|entry is free)\b/i;

/**
 * Pull explicit price hints out of free text. Deliberately conservative: it
 * only trusts a currency marker ("₹499", "Rs. 1,000") or an explicit "free"
 * phrase, so marketing copy like "priceless" never becomes a price.
 */
export function extractPrice(text: string | null | undefined): {
  isFree: boolean;
  priceMin: number | null;
  priceMax: number | null;
} {
  if (!text) return { isFree: false, priceMin: null, priceMax: null };
  if (FREE_PATTERN.test(text)) return { isFree: true, priceMin: 0, priceMax: 0 };

  const values: number[] = [];
  const pattern = /(?:₹|rs\.?|inr)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    const parsed = Number(match[1]!.replace(/,/g, ''));
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1_000_000) values.push(parsed);
  }

  if (values.length === 0) return { isFree: false, priceMin: null, priceMax: null };
  return {
    isFree: values.every((value) => value === 0),
    priceMin: Math.min(...values),
    priceMax: Math.max(...values),
  };
}
