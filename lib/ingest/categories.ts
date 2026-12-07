import type { IngestCategorySlug } from '@/lib/ingest/types';

export const INGEST_CATEGORY_META: Record<
  IngestCategorySlug,
  { name: string; color: string }
> = {
  music: { name: 'Music', color: '#8b5cf6' },
  tech: { name: 'Tech', color: '#2563eb' },
  wellness: { name: 'Wellness', color: '#10b981' },
  food: { name: 'Food', color: '#f97316' },
  arts: { name: 'Arts', color: '#ec4899' },
  community: { name: 'Community', color: '#0d9488' },
};

const CATEGORY_KEYWORDS: Array<[IngestCategorySlug, RegExp]> = [
  ['music', /\b(music|concert|live band|dj|jazz|singer|songwriter|orchestra|choir|rap|hip[- ]hop|acoustic|open mic)\b/i],
  [
    'tech',
    /\b(tech|technology|startup|founder|developer|software|hackathon|coding|programming|ai|llm|agents?|robot|engineering|web3|crypto|solana|blockchain|saas|api|data|cloud|devops|product|venture|investor|pitch|demo)\b/i,
  ],
  [
    'arts',
    /\b(art|arts|theater|theatre|film|cinema|poetry|comedy|dance|museum|gallery|photography|ceramics|craft|painting|mural|performance)\b/i,
  ],
  [
    'wellness',
    /\b(wellness|yoga|meditation|breathwork|fitness|run club|running|health|therapy|mindfulness|sound bath|pilates|muay thai|pickleball|marathon|trek|hike|walk)\b/i,
  ],
  [
    'food',
    /\b(food|dinner|brunch|breakfast|chef|tasting|wine|beer|coffee|cocktail|drinks|baking|sourdough|potluck|cooking|restaurant|market)\b/i,
  ],
  [
    'community',
    /\b(community|neighborhood|volunteer|charity|meetup|networking|family|kids|repair|cleanup|garden|civic|social|mixer|party)\b/i,
  ],
];

export function normalizeCategorySlug(value: string | null | undefined): IngestCategorySlug | null {
  if (!value) return null;
  const slug = value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  if (slug in INGEST_CATEGORY_META) return slug as IngestCategorySlug;
  return null;
}

/** Best-effort category for feeds that only provide free-text tags. */
export function inferCategory(...parts: Array<string | null | undefined>): IngestCategorySlug {
  const text = parts.filter(Boolean).join(' ');
  for (const [slug, pattern] of CATEGORY_KEYWORDS) {
    if (pattern.test(text)) return slug;
  }
  return 'community';
}
