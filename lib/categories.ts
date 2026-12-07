/**
 * Category presentation metadata. Kept separate from the database so the
 * browse order and copy can change without a migration.
 */

export const CATEGORY_ORDER = [
  'concerts',
  'music',
  'comedy',
  'theatre',
  'film',
  'hackathons',
  'tech',
  'workshops',
  'sports',
  'food',
  'nightlife',
  'arts',
  'wellness',
  'community',
  'kids',
  'networking',
] as const;

export const CATEGORY_TAGLINES: Record<string, string> = {
  concerts: 'Live gigs, bands and DJ sets',
  music: 'Gigs, jams and listening rooms',
  comedy: 'Stand-up, improv and open mics',
  theatre: 'Stage plays and storytelling',
  film: 'Screenings and indie premieres',
  hackathons: 'Build weekends and coding sprints',
  tech: 'Meetups, demos and build nights',
  workshops: 'Hands-on classes and how-tos',
  sports: 'Runs, matches and fitness',
  food: 'Markets, tastings and pop-ups',
  nightlife: 'Late nights and after-hours',
  arts: 'Exhibitions and creative studios',
  wellness: 'Yoga, breathwork and calm',
  community: 'Neighbourhood meetups',
  kids: 'Family-friendly things to do',
  networking: 'Meet people in your field',
};

export type CategoryLike = { name: string; slug: string };

export function sortCategories<T extends CategoryLike>(categories: T[]): T[] {
  return [...categories].sort((a, b) => {
    const aIndex = CATEGORY_ORDER.indexOf(a.slug as (typeof CATEGORY_ORDER)[number]);
    const bIndex = CATEGORY_ORDER.indexOf(b.slug as (typeof CATEGORY_ORDER)[number]);
    const aRank = aIndex === -1 ? CATEGORY_ORDER.length : aIndex;
    const bRank = bIndex === -1 ? CATEGORY_ORDER.length : bIndex;
    return aRank - bRank || a.name.localeCompare(b.name);
  });
}

export function categoryTagline(slug: string): string {
  return CATEGORY_TAGLINES[slug] ?? 'Things happening nearby';
}
