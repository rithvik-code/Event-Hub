export type SourceKind = 'TICKETMASTER' | 'SEATGEEK' | 'EVENTBRITE' | 'ICS' | 'DEVFOLIO';

export type IngestCategorySlug =
  | 'music'
  | 'tech'
  | 'wellness'
  | 'food'
  | 'arts'
  | 'community';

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
