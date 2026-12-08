export type SourceKind = 'TICKETMASTER' | 'SEATGEEK' | 'EVENTBRITE' | 'ICS' | 'DEVFOLIO';

/**
 * Browsing categories. These map 1:1 to the rails the UI already knows about
 * (see `lib/categories.ts`), so an imported event lands in a rail a person can
 * actually browse. Finer-grained form (concert vs festival, conference vs
 * hackathon) is preserved separately as `subcategory`.
 */
export type IngestCategorySlug =
  | 'concerts'
  | 'music'
  | 'comedy'
  | 'theatre'
  | 'film'
  | 'hackathons'
  | 'tech'
  | 'workshops'
  | 'sports'
  | 'food'
  | 'nightlife'
  | 'arts'
  | 'wellness'
  | 'community'
  | 'kids'
  | 'networking';

export type EventAvailability =
  | 'UNKNOWN'
  | 'AVAILABLE'
  | 'SOLD_OUT'
  | 'WAITLIST'
  | 'CANCELLED'
  | 'POSTPONED'
  | 'ENDED';

export type NormalizedVenue = {
  name: string;
  addressLine: string;
  city: string;
  region: string;
  postalCode: string;
  lat: number | null;
  lng: number | null;
};

export type NormalizedEvent = {
  externalId: string;
  title: string;
  summary: string;
  description: string;
  startAt: Date;
  endAt: Date;
  timezone: string;
  categorySlug: IngestCategorySlug;
  venue: NormalizedVenue;
  heroImageUrl: string | null;
  sourceUrl: string | null;

  /** Optional canonical fields connectors can supply. */
  organiser?: string | null;
  subcategory?: string | null;
  priceMin?: number | null;
  priceMax?: number | null;
  currency?: string | null;
  bookingUrl?: string | null;
  ageRestriction?: string | null;
  availability?: EventAvailability | null;
  /** Free-text tags from the source, used by the classifier. */
  tags?: string[];
};

export type ConnectorEnv = {
  TICKETMASTER_API_KEY?: string;
  SEATGEEK_CLIENT_ID?: string;
  EVENTBRITE_TOKEN?: string;
  ICS_ALLOWED_HOSTS?: string;
};

export type ConnectorContext = {
  now: Date;
  horizonDays: number;
  fetchImpl: typeof fetch;
  env: ConnectorEnv;
};

export type EventConnector = {
  kind: SourceKind;
  fetchEvents: (config: unknown, context: ConnectorContext) => Promise<NormalizedEvent[]>;
};
