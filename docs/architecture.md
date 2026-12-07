# Local Event Intelligence Platform — System Architecture

**Status:** proposed design  
**Goal:** one unified, location-aware event intelligence system that turns scattered public event data into a clean, searchable, personalized database.  
**Companion implementation:** the existing Next.js app in this repository is a working prototype of the browse/premium experience and a first-generation ingestion pipeline. This document describes the target architecture and the migration path from the prototype.

### Deliverables map

| Requested output | Section |
| --- | --- |
| 1. High-level system architecture | §1 |
| 2. Component-level architecture | §2 |
| 3. Data flow diagrams | §3 |
| 4. Event ingestion pipeline | §4 |
| 5. Database schema and entity relationships | §5 |
| 6. Backend service architecture | §6 |
| 7. API endpoint structure | §7 |
| 8. AI search and recommendation workflow | §8 |
| 9. Geolocation and distance workflow | §9 |
| 10. Deployment architecture | §10 |
| Source access and compliance | §11 |
| Security and privacy | §12 |
| Scalability and reliability | §13 |
| Migration from the current prototype | §14 |

### Why the current app only shows Portland

The prototype ships with Portland seed data and Portland-shaped defaults. That is a **data and configuration** limitation, not a search limitation: the nearby query already accepts any latitude/longitude. The path to “works anywhere” is:

1. Remove city fallbacks that silently relabel missing data (done in this repository).
2. Treat a city as a *coverage target* that is bootstrapped by source configuration, not a constant in code.
3. Add connectors and city bootstrap jobs (§4) so coverage grows without deploys.
4. Rank by distance from the visitor's own coordinates (§9), independent of any city name.

---

## 0. Design principles

1. **Source-agnostic.** Every platform is behind the same connector contract. Adding a source must not change search, storage, or UI code.
2. **Location-first, not city-first.** A city is configuration and a seed strategy, not a hard-coded assumption. Users can search anywhere on Earth; coverage grows by adding sources and city bootstrap jobs.
3. **Retrieval-first AI.** The LLM parses intent and re-ranks retrieved rows. It never invents events. Every answer is grounded in database rows with source links.
4. **Compliance by design.** Official APIs, authorized integrations, RSS/ICS feeds, and permitted public data only. No scraping of platforms whose terms forbid it.
5. **Idempotent, replayable pipeline.** Every fetch is keyed, every write is idempotent, and raw payloads can be replayed after a normalizer bug.
6. **Modular monolith first.** Start with one FastAPI deployment and separate worker pools. Split into services only when a module has a distinct scaling or failure profile.
7. **Privacy minimization.** Exact device coordinates are used for one query and discarded. Stored locations are coarse or explicitly saved by the user.
8. **Reliability over cleverness.** Per-source isolation, circuit breakers, retries with jitter, dead-letter queues, and visible ingestion health.

---

## 1. High-level system architecture

```mermaid
flowchart TB
  subgraph Clients
    WEB[React / Next.js web]
    MOB[Mobile web / PWA]
    ADMIN[Admin console]
  end

  subgraph Edge
    CDN[CDN + WAF]
    LB[Load balancer / API gateway]
  end

  subgraph API["FastAPI application tier"]
    AUTH[Auth & users]
    EVENTS[Event query & detail]
    SEARCH[Search & AI query]
    RECS[Recommendations]
    LOC[Location & geo]
    SAVED[Saved / registrations]
    NOTIF[Notifications]
    ADMINAPI[Admin & source management]
    WS[WebSocket / SSE hub]
  end

  subgraph Workers["Background workers"]
    SCHED[Scheduler / Celery Beat]
    ING[Ingestion workers per source]
    NORM[Normalizer & validator]
    DEDUPE[Dedupe / entity resolution]
    ENRICH[Geocoder, categorizer, embedder]
    REFRESH[Refresh & expiry worker]
    NOTIFW[Notification fan-out]
  end

  subgraph Data
    PG[(PostgreSQL + PostGIS + pgvector)]
    REDIS[(Redis: cache, queues, rate limits)]
    OBJ[(Object storage: raw payloads, images)]
    FTS[(Postgres FTS indexes)]
    VEC[(HNSW vector indexes)]
  end

  subgraph External
    SRC1[Ticketmaster / SeatGeek / Eventbrite]
    SRC2[Meetup / Luma / authorized partner feeds]
    SRC3[University & public ICS/RSS feeds]
    MAPS[Mapbox / Google geocoding]
    LLM[LLM + embedding provider]
  end

  WEB --> CDN --> LB
  MOB --> CDN
  ADMIN --> CDN
  LB --> AUTH & EVENTS & SEARCH & RECS & LOC & SAVED & NOTIF & ADMINAPI & WS
  AUTH & EVENTS & SEARCH & RECS & LOC & SAVED & NOTIF & ADMINAPI --> PG
  AUTH & SEARCH & RECS & LOC --> REDIS
  SEARCH & RECS --> LLM
  LOC --> MAPS
  SCHED --> REDIS
  REDIS --> ING
  ING --> SRC1 & SRC2 & SRC3
  ING --> OBJ
  ING --> NORM --> DEDUPE --> ENRICH --> PG
  PG --> FTS & VEC
  REFRESH --> PG
  PG --> NOTIFW --> REDIS
  WS --> REDIS
```

**Tiers**

| Tier | Responsibility | Scaling unit |
| --- | --- | --- |
| Edge | TLS, WAF, caching, compression | Managed CDN |
| API | Auth, query, search, recommendations, admin | Stateless containers |
| Workers | Fetch, normalize, dedupe, enrich, notify | Queue-driven pools |
| Data | Durable events, users, geo, vectors, raw payloads | Managed Postgres/Redis/S3 |
| External | Source APIs/feeds, maps, LLM | Per-provider quotas |

---

## 2. Component-level architecture

| Component | Responsibilities | Key design choices |
| --- | --- | --- |
| **API gateway / BFF** | Routing, authn, rate limits, request IDs, OpenAPI | One public origin; versioned `/v1`; no business logic |
| **Auth service** | Registration, login, OAuth, refresh, revocation, roles | Argon2id, short-lived access JWT, rotating refresh tokens, session version |
| **User/preference service** | Profile, interests, radius, currency, locale, notification settings | Explicit interests + learned weights |
| **Location service** | Geocoding, autocomplete, coarse coordinate handling, saved locations | Mapbox/Google; store geohash, not raw device points |
| **Event query service** | Filters, pagination, detail, occurrences, source attribution | PostGIS + FTS; cursor pagination |
| **Search service** | Keyword, structured, and natural-language search | LLM parse → validated filters → hybrid retrieval |
| **Recommendation service** | Personalized ranking and cold-start | Interest vector + behavior signals + proximity |
| **Ingestion orchestrator** | Schedule jobs, assign cursors, enforce quotas | Per-source queues; idempotency keys |
| **Connector workers** | Fetch from one source family | Token bucket, ETag cache, retries, circuit breaker |
| **Normalizer** | Map provider payloads to canonical schema | Pydantic models; unit-testable per source |
| **Validator** | Required fields, dates, coordinates, URLs, spam | Reject or quarantine; never publish invalid rows |
| **Dedupe service** | Candidate blocking, similarity scoring, merge policy | Exact keys first, fuzzy second, human review third |
| **Enrichment service** | Geocode, categorize, extract price, embed | Batch embeddings; cache geocodes |
| **Refresh/expiry worker** | Re-fetch changed events, mark cancelled/expired | TTL by source; cancellation detection |
| **Notification service** | Reminders, saved-event updates, digests | Queue + provider adapters; opt-in |
| **Admin service** | Source CRUD, run history, quarantine review, merges | Same-origin, RBAC, audit log |
| **WebSocket hub** | Live ingestion status, new-event pushes | Redis pub/sub; fallback to polling |
| **Observability** | Traces, metrics, logs, job dashboards | OpenTelemetry + Sentry + Prometheus |

### Suggested repository layout (FastAPI)

```text
backend/
  app/
    main.py
    api/v1/            # routers: auth, users, locations, events, search, recs, saved, admin
    core/              # config, security, logging, rate limits, errors
    db/                # async engine, session, models, migrations
    schemas/           # Pydantic request/response/canonical models
    services/          # auth, events, search, recs, locations, notifications
    ingestion/
      base.py          # Connector protocol
      registry.py
      connectors/      # ticketmaster.py, seatgeek.py, eventbrite.py, ics.py, rss.py, ...
      normalize/
      validate/
      dedupe/
      enrich/
    workers/           # Celery app, tasks, schedules
    realtime/          # WebSocket/SSE
  alembic/
  tests/
```

---

## 3. Data flow diagrams

### 3.1 End-to-end ingestion

```mermaid
sequenceDiagram
  participant Beat as Scheduler
  participant Q as Redis queue
  participant W as Connector worker
  participant S as External source
  participant Raw as Object storage
  participant N as Normalizer
  participant V as Validator
  participant D as Dedupe
  participant E as Enricher
  participant DB as Postgres

  Beat->>Q: enqueue source job (cursor, quota)
  Q->>W: deliver job
  W->>S: authorized request / feed fetch
  S-->>W: payload (JSON / ICS / RSS)
  W->>Raw: store raw + content hash
  W->>N: canonicalize
  N->>V: validate fields
  alt invalid
    V->>DB: quarantine item + reason
  else valid
    V->>D: find duplicates
    D->>DB: match cluster / merge decision
    D->>E: enrich geo, category, price, embedding
    E->>DB: upsert event, occurrences, sources, indexes
  end
  W->>DB: record run stats + cursor
```

### 3.2 Search request

```mermaid
sequenceDiagram
  participant U as Client
  participant API as Search API
  participant LLM as LLM parser
  participant DB as Postgres
  participant R as Ranker

  U->>API: query + location + prefs
  API->>LLM: parse intent (structured output)
  LLM-->>API: filters + keywords + sort
  API->>DB: SQL filters + PostGIS distance + FTS + vector
  DB-->>API: candidate rows (top N)
  API->>R: score candidates
  R-->>API: ranked results + explanations
  API-->>U: events, distances, source links, facets
```

### 3.3 Geolocation search

```mermaid
flowchart LR
  A[User clicks "Use my location"] --> B[Browser permission]
  B -->|granted| C[Coordinates]
  B -->|denied| D[Manual city / address]
  C --> E[Round to coarse grid ~1 km]
  D --> F[Geocode]
  E --> G[PostGIS ST_DWithin + ST_Distance]
  F --> G
  G --> H[Rank by distance + relevance]
  H --> I[Return events with distance labels]
  C -. never persisted .-> J[(Discard after request)]
```

### 3.4 Recommendation loop

```mermaid
flowchart LR
  A[Stated interests] --> D[User profile vector]
  B[Saves / RSVPs / clicks] --> C[Behavior signals]
  C --> D
  D --> E[Candidate generation: nearby + category + similar users]
  E --> F[Rank: proximity, interest, freshness, popularity, price]
  F --> G[Explainable recommendations]
  G --> H[Impressions / clicks]
  H --> C
```

---

## 4. Event ingestion pipeline

### 4.1 Connector contract

Every source implements one interface. The pipeline never knows provider-specific details.

```python
from typing import Protocol, AsyncIterator
from pydantic import BaseModel
from datetime import datetime

class SourceConfig(BaseModel):
    source_id: str
    kind: str                      # api | ics | rss | partner
    base_url: str | None = None
    city: str | None = None
    lat: float | None = None
    lng: float | None = None
    radius_km: int | None = None
    cursor: str | None = None
    options: dict = {}

class RawItem(BaseModel):
    external_id: str
    payload: dict | str
    fetched_at: datetime
    content_hash: str

class Connector(Protocol):
    source_kind: str
    async def fetch(self, cfg: SourceConfig) -> AsyncIterator[RawItem]: ...
    def normalize(self, item: RawItem) -> "CanonicalEvent": ...
```

`CanonicalEvent` is the only shape the rest of the system sees:

```python
class CanonicalEvent(BaseModel):
    source_id: str
    external_id: str
    title: str
    summary: str | None
    description: str | None
    category_slug: str
    tags: list[str] = []
    starts_at: datetime          # UTC
    ends_at: datetime | None     # UTC
    timezone: str                # IANA
    venue_name: str
    address_line: str | None
    city: str
    region: str | None
    country: str | None
    postal_code: str | None
    lat: float | None
    lng: float | None
    is_free: bool | None
    price_min_cents: int | None
    price_max_cents: int | None
    currency: str | None
    registration_url: str | None
    source_url: str
    image_url: str | None
    organizer: str | None
    status: str = "scheduled"     # scheduled | cancelled | postponed | sold_out
```

### 4.2 Pipeline stages

| Stage | What happens | Failure behavior |
| --- | --- | --- |
| **Schedule** | Beat enqueues one job per enabled source with jitter; cursors persisted | Missed run → next run catches up |
| **Fetch** | Auth, ETag/If-Modified-Since, per-source token bucket, timeout, size cap | Retry with backoff; circuit breaker after N failures |
| **Raw capture** | Store payload + hash in object storage (TTL 30–90 days) | Pipeline continues even if object store is degraded |
| **Normalize** | Provider → canonical schema; strip HTML; decode entities; normalize URLs | Item quarantined, run marked partial |
| **Validate** | Required title/date/city; date sanity; coordinate bounds; URL allowlist; spam score | Invalid items quarantined with reason |
| **Dedupe** | Exact `(source, external_id)`; then fuzzy blocking and scoring | Ambiguous pairs go to review queue |
| **Enrich** | Geocode missing venue; infer category; extract price; embed text | Enrichment failures do not block publication |
| **Upsert** | Idempotent write of event, occurrence, source link, media | Transactional per item |
| **Index** | FTS trigger, vector insert, PostGIS index | Async; search sees eventual consistency |
| **Refresh** | Re-fetch near-term events; detect cancellation keywords/status | Mark `cancelled`/`expired`, never hard-delete immediately |

### 4.3 Idempotency and cursors

- Unique key: `(source_id, external_id)`.
- Content hash: `sha256(canonical_json + source_updated_at)`.
- Job key: `(source_id, run_window_start)`.
- Cursor: opaque provider token or ISO timestamp of the last successful window.
- Writes use `INSERT ... ON CONFLICT (source_id, external_id) DO UPDATE` and only touch fields the source owns.
- Human edits are stored separately and are never overwritten by ingestion.

### 4.4 Retry and rate-limit policy

```text
attempt 1: immediate
attempt 2: 30 s  ± jitter
attempt 3: 2 min ± jitter
attempt 4: 10 min ± jitter
attempt 5: 1 h   ± jitter
then: dead-letter queue + alert

per-source limiter: Redis token bucket
circuit breaker: open after 5 consecutive failures, half-open after 10 min
global concurrency: capped per provider and per worker pool
```

### 4.5 Cancellation and expiry

- Provider status wins (`cancelled`, `postponed`, `sold_out`).
- If a previously seen event disappears from a source, do not delete immediately. Mark `stale_after = now + source_ttl`; a refresh worker re-checks.
- Events with `ends_at < now - 24h` become `expired` and drop out of default search.
- Keep expired rows for analytics and for dedupe history; purge raw payloads on a shorter TTL.

### 4.6 Duplicate detection

**Blocking** (cheap, indexed):

- Same normalized venue or geohash-7 cell (~150 m).
- Start time within ±2 hours.
- Normalized title trigram similarity ≥ 0.45.

**Scoring**:

```text
score =
  0.35 * title_similarity
+ 0.20 * venue_match
+ 0.15 * time_proximity
+ 0.15 * description_embedding_cosine
+ 0.10 * registration_url_match
+ 0.05 * organizer_match
```

**Decision**:

| Score | Action |
| --- | --- |
| ≥ 0.90 | Auto-merge into canonical event |
| 0.75–0.90 | Queue for admin review |
| < 0.75 | Keep separate |

**Merge policy**: canonical row keeps the highest-trust source's core fields, unions source links and tags, keeps the earliest complete description, and never overwrites admin edits. Recurring series are matched first, then occurrences.

---

## 5. Central event database

### 5.1 Extensions

```sql
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
```

### 5.2 Core DDL

```sql
-- Users and preferences
CREATE TABLE users (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email           citext UNIQUE NOT NULL,
  password_hash   text,
  email_verified  timestamptz,
  role            text NOT NULL DEFAULT 'user',   -- user | admin
  session_version int  NOT NULL DEFAULT 1,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  deleted_at      timestamptz
);

CREATE TABLE user_preferences (
  user_id          uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  default_radius_m int NOT NULL DEFAULT 25000,
  currency         char(3) NOT NULL DEFAULT 'INR',
  locale           text NOT NULL DEFAULT 'en-IN',
  distance_unit    text NOT NULL DEFAULT 'km',     -- km | mi
  email_opt_in     boolean NOT NULL DEFAULT true,
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE categories (
  id    serial PRIMARY KEY,
  slug  text UNIQUE NOT NULL,
  name  text NOT NULL,
  color text
);

CREATE TABLE user_interests (
  user_id     uuid REFERENCES users(id) ON DELETE CASCADE,
  category_id int  REFERENCES categories(id) ON DELETE CASCADE,
  weight      real NOT NULL DEFAULT 1.0,
  PRIMARY KEY (user_id, category_id)
);

-- Saved / coarse locations (never raw device points)
CREATE TABLE user_locations (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label       text NOT NULL,
  location    geography(Point, 4326) NOT NULL,
  geohash     text NOT NULL,
  precision_m int NOT NULL DEFAULT 1000,
  is_default  boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Venues
CREATE TABLE venues (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text NOT NULL,
  address_line  text,
  city          text NOT NULL,
  region        text,
  country       char(2),
  postal_code   text,
  timezone      text NOT NULL DEFAULT 'UTC',
  location      geography(Point, 4326),
  geocode_source text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX venues_location_gix ON venues USING gist (location);
CREATE INDEX venues_city_idx ON venues (lower(city));
CREATE INDEX venues_name_trgm ON venues USING gin (name gin_trgm_ops);

-- Sources
CREATE TABLE event_sources (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name              text NOT NULL,
  kind              text NOT NULL,              -- ticketmaster | seatgeek | eventbrite | ics | rss | partner
  base_url          text,
  config            jsonb NOT NULL DEFAULT '{}',
  auth_ref          text,                       -- secret-manager key, never the secret itself
  enabled           boolean NOT NULL DEFAULT true,
  trust_score       real NOT NULL DEFAULT 0.8,
  rate_limit_per_min int NOT NULL DEFAULT 60,
  refresh_minutes   int NOT NULL DEFAULT 360,
  last_success_at   timestamptz,
  last_error        text,
  created_at        timestamptz NOT NULL DEFAULT now()
);

-- Events (series)
CREATE TABLE events (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug               text UNIQUE NOT NULL,
  title              text NOT NULL,
  summary            text,
  description        text,
  category_id        int REFERENCES categories(id),
  venue_id           uuid REFERENCES venues(id),
  location           geography(Point, 4326),
  timezone           text NOT NULL,
  starts_at          timestamptz NOT NULL,
  ends_at            timestamptz,
  status             text NOT NULL DEFAULT 'scheduled', -- scheduled | cancelled | postponed | sold_out | expired
  is_free            boolean,
  price_min_cents    int,
  price_max_cents    int,
  currency           char(3),
  registration_url   text,
  source_url         text,
  image_url          text,
  organizer          text,
  is_vip             boolean NOT NULL DEFAULT false,
  is_published       boolean NOT NULL DEFAULT true,
  canonical_event_id uuid REFERENCES events(id) ON DELETE SET NULL,
  dedupe_cluster_id  uuid,
  search_tsv         tsvector GENERATED ALWAYS AS (
                       setweight(to_tsvector('simple', coalesce(title,'')), 'A') ||
                       setweight(to_tsvector('simple', coalesce(summary,'')), 'B') ||
                       setweight(to_tsvector('simple', coalesce(description,'')), 'C')
                     ) STORED,
  embedding          vector(1536),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX events_location_gix ON events USING gist (location);
CREATE INDEX events_starts_idx ON events (starts_at) WHERE is_published;
CREATE INDEX events_status_idx ON events (status);
CREATE INDEX events_category_idx ON events (category_id);
CREATE INDEX events_search_gin ON events USING gin (search_tsv);
CREATE INDEX events_embedding_hnsw ON events USING hnsw (embedding vector_cosine_ops);

-- Recurring instances
CREATE TABLE event_occurrences (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id    uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  starts_at   timestamptz NOT NULL,
  ends_at     timestamptz,
  status      text NOT NULL DEFAULT 'scheduled',
  UNIQUE (event_id, starts_at)
);
CREATE INDEX occurrences_starts_idx ON event_occurrences (starts_at);

-- Source links and raw provenance
CREATE TABLE event_source_links (
  event_id     uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  source_id    uuid NOT NULL REFERENCES event_sources(id) ON DELETE CASCADE,
  external_id  text NOT NULL,
  source_url   text,
  raw_ref      text,                 -- object-storage key
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (source_id, external_id)
);
CREATE UNIQUE INDEX event_source_links_event_source
  ON event_source_links (event_id, source_id);

-- Ingestion jobs and item outcomes
CREATE TABLE ingestion_runs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id     uuid NOT NULL REFERENCES event_sources(id) ON DELETE CASCADE,
  status        text NOT NULL DEFAULT 'running',  -- running | success | partial | failed
  scheduled_for timestamptz NOT NULL,
  started_at    timestamptz NOT NULL DEFAULT now(),
  finished_at   timestamptz,
  cursor        text,
  fetched       int NOT NULL DEFAULT 0,
  created       int NOT NULL DEFAULT 0,
  updated       int NOT NULL DEFAULT 0,
  skipped       int NOT NULL DEFAULT 0,
  failed        int NOT NULL DEFAULT 0,
  error         text
);

CREATE TABLE ingestion_items (
  id          bigserial PRIMARY KEY,
  run_id      uuid NOT NULL REFERENCES ingestion_runs(id) ON DELETE CASCADE,
  external_id text,
  status      text NOT NULL,          -- created | updated | skipped | invalid | quarantined | failed
  reason      text,
  raw_ref     text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- User actions
CREATE TABLE saved_events (
  user_id  uuid REFERENCES users(id) ON DELETE CASCADE,
  event_id uuid REFERENCES events(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, event_id)
);

CREATE TABLE registrations (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_id     uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  status       text NOT NULL DEFAULT 'clicked',  -- clicked | registered | cancelled
  external_url text,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE search_history (
  id             bigserial PRIMARY KEY,
  user_id        uuid REFERENCES users(id) ON DELETE SET NULL,
  query          text NOT NULL,
  parsed_filters jsonb,
  coarse_geohash text,
  result_count   int,
  clicked_event_id uuid REFERENCES events(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);
```

### 5.3 Entity relationships

```mermaid
erDiagram
  USERS ||--o{ USER_LOCATIONS : saves
  USERS ||--|| USER_PREFERENCES : has
  USERS ||--o{ USER_INTERESTS : declares
  CATEGORIES ||--o{ USER_INTERESTS : in
  CATEGORIES ||--o{ EVENTS : classifies
  VENUES ||--o{ EVENTS : hosts
  EVENTS ||--o{ EVENT_OCCURRENCES : recurs
  EVENTS ||--o{ EVENT_SOURCE_LINKS : sourced_from
  EVENT_SOURCES ||--o{ EVENT_SOURCE_LINKS : provides
  EVENT_SOURCES ||--o{ INGESTION_RUNS : runs
  INGESTION_RUNS ||--o{ INGESTION_ITEMS : contains
  USERS ||--o{ SAVED_EVENTS : saves
  EVENTS ||--o{ SAVED_EVENTS : saved
  USERS ||--o{ REGISTRATIONS : registers
  EVENTS ||--o{ REGISTRATIONS : registered
  USERS ||--o{ SEARCH_HISTORY : searches
```

### 5.4 Retention and privacy

| Data | Retention |
| --- | --- |
| Raw source payloads | 30–90 days, then delete |
| Expired events | 12 months for analytics/dedupe, then purge |
| Search history | 90 days; opt-out; coarse geohash only |
| Ephemeral device coordinates | Request lifetime only; never written |
| Saved locations | Until user deletes them |
| Audit logs | 12 months (configurable) |
| Account deletion | Hard-delete or anonymize within 30 days |

---

## 6. Backend service architecture

### 6.1 Runtime shape

Start as a **modular monolith**:

- One FastAPI app for synchronous APIs.
- One Celery worker image with queues: `ingest_api`, `ingest_feed`, `enrich`, `notify`, `maintenance`.
- Celery Beat for schedules.
- Redis for cache, rate limits, queues, pub/sub.
- Postgres for durable state.

Split later only if a module needs independent scaling, deployment cadence, or failure isolation. Likely first splits: ingestion workers, search/recommendations (GPU/LLM latency), notifications.

### 6.2 Module boundaries

```text
api/v1/auth.py          -> services/auth.py
api/v1/users.py         -> services/users.py
api/v1/locations.py     -> services/locations.py
api/v1/events.py        -> services/events.py
api/v1/search.py        -> services/search.py
api/v1/recommendations.py -> services/recommendations.py
api/v1/saved.py         -> services/saved.py
api/v1/notifications.py -> services/notifications.py
api/v1/admin.py         -> services/admin.py
```

Rules:

- Routers only validate input and call one service.
- Services own transactions and authorization.
- Repositories encapsulate SQL/PostGIS.
- No cross-service imports of ORM models; use DTOs.

### 6.3 Auth and authorization

- Email/password with Argon2id; optional Google OAuth.
- Short-lived access token (15 min) + rotating refresh token (30 days) in `httpOnly`, `Secure`, `SameSite=Lax` cookies.
- `session_version` on the user row invalidates all sessions on password reset.
- Roles: `user`, `admin`. Admin actions require both role and same-origin checks.
- Rate limits per IP, per user, per endpoint class.
- Email verification required before mutations that send notifications or create registrations.

### 6.4 Caching

| Cache | Key | TTL |
| --- | --- | --- |
| Event detail | `event:{id}:{locale}` | 5 min |
| Search results | hash(query + coarse geohash + filters) | 2–5 min |
| Category list | `categories` | 1 h |
| Geocode | normalized address | 30 days |
| Embedding | normalized text hash | 90 days |
| Source health | `source:{id}:health` | 1 min |

Invalidate on event update and ingestion completion for affected cells.

### 6.5 Real-time

- WebSocket channel `/v1/ws` for: ingestion run progress (admin), saved-event updates, new events in a subscribed area.
- Redis pub/sub fans out from workers.
- Clients fall back to polling every 30–60 s.
- Never push precise user coordinates through shared channels; use coarse area IDs.

---

## 7. API endpoint structure

### 7.1 Conventions

- Base path `/v1`.
- JSON only; UTC ISO-8601 timestamps; IANA timezone names.
- Cursor pagination: `?cursor=...&limit=20`.
- Errors: `{ "error": { "code": "validation_error", "message": "...", "request_id": "..." } }`.
- Idempotency: `Idempotency-Key` header on POSTs that create state.
- Rate-limit headers: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `Retry-After`.
- ETags for event detail.
- OpenAPI 3.1 generated from FastAPI.

### 7.2 Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/v1/auth/register` | Create account |
| POST | `/v1/auth/login` | Password login |
| POST | `/v1/auth/refresh` | Rotate session |
| POST | `/v1/auth/logout` | Revoke session |
| GET | `/v1/me` | Current user |
| PATCH | `/v1/me` | Profile update |
| GET/PATCH | `/v1/me/preferences` | Radius, units, currency, interests |
| GET | `/v1/locations/autocomplete?q=` | Address/city suggestions |
| GET | `/v1/locations/reverse?lat=&lng=` | Resolve a point to a city |
| GET/POST | `/v1/me/locations` | List/save a coarse location |
| DELETE | `/v1/me/locations/{id}` | Remove a saved location |
| GET | `/v1/categories` | Category list |
| GET | `/v1/events` | Filter/search events |
| GET | `/v1/events/{id}` | Event detail |
| GET | `/v1/events/{id}/occurrences` | Recurring instances |
| GET | `/v1/events/{id}/similar` | Content-based similar events |
| POST/DELETE | `/v1/events/{id}/save` | Save/unsave |
| POST | `/v1/events/{id}/register` | Record registration intent, return external URL |
| GET | `/v1/recommendations` | Personalized feed |
| POST | `/v1/search` | Natural-language search |
| GET | `/v1/search/suggest?q=` | Typeahead |
| GET | `/v1/saved` | Saved events |
| GET/PATCH | `/v1/notifications` | List/read notifications |
| GET/POST | `/v1/admin/sources` | List/create sources |
| PATCH/DELETE | `/v1/admin/sources/{id}` | Update/delete source |
| POST | `/v1/admin/sources/{id}/sync` | Trigger a run |
| GET | `/v1/admin/ingestion/runs` | Run history |
| GET | `/v1/admin/quarantine` | Invalid/ambiguous items |
| POST | `/v1/admin/events/{id}/merge` | Merge duplicates |
| WS | `/v1/ws` | Live updates |

### 7.3 Example: natural-language search

```http
POST /v1/search
{
  "query": "free AI hackathons near me this weekend",
  "location": { "lat": 12.9716, "lng": 77.5946 },
  "radius_m": 20000,
  "locale": "en-IN"
}
```

```json
{
  "interpretation": {
    "keywords": ["AI", "hackathon"],
    "categories": ["tech"],
    "is_free": true,
    "starts_after": "2026-12-11T00:00:00+05:30",
    "starts_before": "2026-12-13T23:59:59+05:30",
    "radius_m": 20000,
    "sort": "relevance"
  },
  "results": [
    {
      "id": "…",
      "title": "AI Builders Hackathon",
      "starts_at": "2026-12-12T09:00:00+05:30",
      "distance_m": 3400,
      "is_free": true,
      "source": "Luma",
      "source_url": "https://lu.ma/…",
      "why": "Matches AI/hackathon, free, 3.4 km away"
    }
  ],
  "relaxed": false,
  "next_cursor": null
}
```

---

## 8. AI search and recommendation workflow

### 8.1 Query understanding

Use structured output / function calling:

```json
{
  "intent": "find_events",
  "keywords": ["ai", "hackathon"],
  "categories": ["tech"],
  "tags": ["hackathon", "beginner-friendly"],
  "date_range": { "from": "2026-12-11", "to": "2026-12-13" },
  "price": { "max": 0, "is_free": true },
  "radius_m": 20000,
  "audience": null,
  "sort": "relevance"
}
```

Rules:

- Validate with Pydantic; clamp radius; reject unknown categories.
- If the LLM is unavailable, fall back to keyword extraction + rule-based date parsing.
- Never let the LLM emit SQL or raw filters.
- Cache parsing for repeated queries (normalized query hash).

### 8.2 Retrieval

Three channels, fused:

1. **Structured/geo**: `status='scheduled'`, date window, price, category, `ST_DWithin(location, :point, :radius)`.
2. **Full-text**: `websearch_to_tsquery` / `ts_rank_cd` on title, summary, description, tags.
3. **Semantic**: cosine similarity between query embedding and `events.embedding`.

Fusion: reciprocal rank fusion (RRF) is robust and needs no score calibration.

```text
rrf = Σ 1 / (k + rank_i)   with k = 60
```

### 8.3 Ranking

```text
score =
  0.30 * proximity_score          # 1 - distance/radius
+ 0.25 * interest_match           # user interest vector · event category/tags
+ 0.20 * text_relevance           # FTS + vector fusion
+ 0.10 * freshness                # sooner + recently updated
+ 0.08 * popularity               # saves, RSVPs, clicks, normalized
+ 0.05 * price_fit                # free/within budget
+ 0.02 * source_trust
- penalties                       # cancelled, stale, low-quality description
```

Default sort is **distance ascending** when a location is supplied; users can switch to date, popularity, price, or relevance. Personalization reorders within the same distance band rather than hiding nearby events.

### 8.4 Personalization

- **Cold start:** stated interests + location + recency.
- **Warm:** weighted category vector from saves, RSVPs, clicks, dwell time; decay 30–90 days.
- **Diversity:** cap results per category/venue to avoid a single source dominating.
- **Explanations:** “Because you follow Tech”, “3.4 km away”, “Free”.
- **Feedback:** store impressions and clicks; train a learning-to-rank model later, not in v1.

### 8.5 Guardrails and cost

- Ground every answer in retrieved rows; no generative event facts.
- Show source attribution and last-verified timestamp.
- Refuse or clarify when the query has no location and no city.
- Cache embeddings and parsed queries.
- Batch embeddings nightly for new/changed events.
- Budget per user/IP; degrade to keyword search when the LLM budget is exhausted.
- Evaluation set: 100+ labeled queries per city; measure nDCG@10, recall@50, zero-result rate, latency.

---

## 9. Geolocation and distance workflow

### 9.1 Permission UX

1. Show a location control with “Use my location” and a manual city/address input.
2. Request permission only after an explicit click.
3. Explain: “Used for this search only. We don’t save your exact location.”
4. On denial, keep manual search fully functional.
5. Never block browsing on location.

### 9.2 Storage minimization

| Data | Handling |
| --- | --- |
| Device coordinates | Used for one request; never persisted |
| Query coordinates in URL | Rounded to ~3 decimal places (~110 m) |
| Saved location | Explicit user action; stored as coarse point + geohash |
| Search history | Coarse geohash only; 90-day TTL; opt-out |
| Logs | No coordinates; request IDs only |

### 9.3 PostGIS query

```sql
-- Nearby events, nearest first
SELECT e.id, e.title, e.starts_at,
       ST_Distance(e.location, :point::geography) AS distance_m
FROM events e
WHERE e.is_published
  AND e.status = 'scheduled'
  AND e.starts_at >= now()
  AND ST_DWithin(e.location, :point::geography, :radius_m)
ORDER BY e.location <-> :point::geography, e.starts_at
LIMIT :limit;
```

Use `ST_DWithin` (index-assisted) for the filter and `ST_Distance` for display. Use KNN `<->` for “nearest N” without a radius.

### 9.4 Radius and units

- Store meters internally.
- UI presets: 1, 5, 10, 25, 50 km (or 1, 5, 10, 25, 50 mi for US users).
- Server clamps to 100 km (or 100 mi) to bound query cost.
- Distance labels respect `user_preferences.distance_unit`.

### 9.5 Missing coordinates

1. Use provider coordinates.
2. Else geocode the venue address (cached).
3. Else geocode city centroid and flag `location_precision='city'`.
4. Else exclude from “near me” but keep searchable by city/keyword.

Never fabricate a precise venue point.

### 9.6 Timezones and recurring events

- Store `timestamptz` in UTC plus the event's IANA timezone.
- Expand recurrence in the event's timezone, then convert to UTC for storage.
- “This weekend” is computed in the user's timezone, not the server's.

---

## 10. Deployment architecture

```mermaid
flowchart TB
  subgraph Edge
    DNS[Route 53 / Cloudflare]
    CDN[CDN + WAF]
  end

  subgraph VPC
    ALB[Application load balancer]
    API1[FastAPI container x N]
    WORK1[Ingest workers x N]
    WORK2[Enrich/notify workers x N]
    BEAT[Celery Beat x 1]
    REDIS[(Managed Redis)]
    PG[(Managed Postgres + PostGIS + pgvector)]
    REPL[(Read replica)]
    S3[(Object storage)]
  end

  subgraph Managed
    MAPS[Mapbox / Google]
    LLM[LLM + embeddings]
    MAIL[Email / push provider]
    OBS[Logs, metrics, traces, Sentry]
  end

  DNS --> CDN --> ALB --> API1
  API1 --> PG
  API1 --> REPL
  API1 --> REDIS
  API1 --> S3
  API1 --> MAPS & LLM & MAIL
  BEAT --> REDIS
  REDIS --> WORK1 & WORK2
  WORK1 --> PG & S3
  WORK2 --> PG & LLM & MAIL
  API1 & WORK1 & WORK2 --> OBS
```

### 10.1 Environments

| Environment | Purpose | Data |
| --- | --- | --- |
| Local | Development | Docker Compose: Postgres/PostGIS, Redis, MinIO, API, worker |
| Staging | Integration and load tests | Anonymized subset; sandbox source keys |
| Production | Live | Managed Postgres, Redis, S3, secrets manager |

### 10.2 Infrastructure choices

- **Postgres:** managed service with PostGIS + pgvector (Neon, RDS, or Cloud SQL). PgBouncer in transaction mode. Read replica for search-heavy reads.
- **Redis:** managed (Upstash/ElastiCache) for queues, cache, rate limits, pub/sub.
- **Object storage:** S3-compatible for raw payloads and normalized images.
- **Secrets:** AWS Secrets Manager / GCP Secret Manager / Doppler. Never in env files or git.
- **IaC:** Terraform or Pulumi; one module per environment.
- **CI/CD:** lint → typecheck → unit tests → integration tests (PostGIS container) → build image → migrate → deploy.
- **Migrations:** Alembic, backward-compatible, run before rollout; no destructive changes in the same release.
- **Rollout:** blue/green or rolling with health checks; workers drain before termination.

### 10.3 Scaling

| Pressure | Response |
| --- | --- |
| More search traffic | Add API replicas; read replica; cache hot queries |
| More sources | Add worker replicas per queue; per-source concurrency caps |
| Large event table | Partition by `starts_at` month; archive expired partitions |
| Vector search growth | HNSW index; filter by city/date before ANN where possible |
| Geospatial growth | GiST indexes; city/region pre-filters; partition by region if needed |
| LLM cost/latency | Cache; batch embeddings; cheaper parser model; keyword fallback |
| Bursty ingestion | Queue-based backpressure; provider-specific token buckets |

### 10.4 Reliability targets

- API availability: 99.9%.
- Search p95: < 400 ms without LLM, < 1.5 s with LLM.
- Ingestion freshness: source-dependent; default refresh every 6 h, near-term events every 1–2 h.
- Recovery point objective: 15 min (PITR).
- Recovery time objective: 1 h.

### 10.5 Observability

- Structured JSON logs with request/job IDs; no PII or coordinates.
- OpenTelemetry traces across API → DB → LLM.
- Metrics: request rate/latency/errors, queue depth, job duration, per-source success rate, dedupe rate, zero-result searches, LLM tokens/cost.
- Alerts: source failure streak, queue backlog, migration failure, error budget burn, DB connections.
- Admin dashboard: per-source health, last run, counts, quarantine queue, dedupe review.

---

## 11. Source access and compliance matrix

**Policy:** only official APIs, authorized partner feeds, RSS/ICS, and public data whose terms permit automated access. No scraping of Instagram, Facebook, LinkedIn, BookMyShow, or District. Where no authorized path exists, the source stays disabled and the UI says so.

| Source | Access path | Auth | Coverage | Constraint |
| --- | --- | --- | --- | --- |
| **Ticketmaster** | Discovery API | API key | Global | Official; attribution required |
| **SeatGeek** | Platform API | Client ID | Mostly US | Official; rate limits |
| **Eventbrite** | Event Search API | OAuth token | Global | Official; public events only |
| **Meetup** | Official API / organizer ICS | OAuth / feed | Global | API access depends on plan/approval; prefer organizer-published ICS where available |
| **Luma** | Public calendar ICS where published | None | Global | No general discovery API; use organizer/calendar feeds with permission |
| **BookMyShow** | Partner/affiliate feed or manual import | Partner credentials | India | No public API; do not scrape |
| **District** | Partner/affiliate feed | Partner credentials | India | No public API; do not scrape |
| **LinkedIn Events** | Authorized partner/organizer export | Partner | Global | No public events API; do not scrape |
| **Instagram** | Graph API for owned/authorized accounts | OAuth | Global | No public event/hashtag discovery; do not scrape |
| **Facebook Events** | Graph API for managed pages / approved app | OAuth + review | Global | Heavily restricted; do not scrape |
| **College/university sites** | Official ICS/RSS/calendar pages | None | Per institution | Respect robots.txt and terms; per-site adapter |
| **Public listing sites** | RSS/ICS/JSON-LD/sitemaps where permitted | None | Varies | Respect robots.txt/ToS; allowlist; rate limit |

### Connector onboarding checklist

1. Confirm the access path is permitted in writing (API docs, partner agreement, or feed license).
2. Record attribution and caching requirements.
3. Implement the connector + fixtures + contract tests.
4. Add the source with `enabled=false` and a low rate limit.
5. Run a shadow sync; review normalization and dedupe output.
6. Enable and monitor error rate, duplicate rate, and freshness.
7. Document the source in the admin UI (name, coverage, terms link).

---

## 12. Security and privacy

### 12.1 Authentication and authorization

- Argon2id password hashing; breached-password checks optional.
- Access/refresh token rotation; revocation via `session_version`.
- RBAC for admin routes; same-origin checks for cookie-authenticated mutations.
- Email verification before notifications/registrations.
- Optional MFA for admins.

### 12.2 Input and content safety

- Pydantic validation on every request and every ingested item.
- URL allowlists for images and registration links; HTTPS-only for feeds.
- HTML stripping and length caps on third-party text.
- SSRF protection: no private/link-local/metadata hosts, no redirects, DNS resolution checks, host allowlist for feeds.
- File/type/size caps on any uploads.
- SQL via parameterized queries only; no LLM-generated SQL.

### 12.3 Rate limiting and abuse

- Redis token buckets per IP, user, API key, and source.
- Stricter limits on auth, search, NL search, registration, and admin sync.
- Bot protection at the edge; CAPTCHA only on abuse signals.
- Idempotency keys to prevent duplicate writes.

### 12.4 Secrets

- Secrets in a managed secret store; injected at runtime.
- API keys never in URLs logged to the UI; connector errors report host only.
- Rotate keys on a schedule; per-source credentials.

### 12.5 Privacy

- Explicit geolocation consent; manual fallback always available.
- No exact device coordinates in DB/logs/analytics.
- Search history coarse and time-limited; opt-out.
- Data export and deletion endpoints.
- GDPR/DPDP-aligned retention and processor agreements.
- Platform attribution and terms compliance.
- Admin audit log for source changes, merges, and data exports.

---

## 13. Scalability and reliability summary

| Concern | Design |
| --- | --- |
| Duplicate records | Exact keys + fuzzy dedupe + merge log |
| Source failure | Per-source queues, retries, circuit breakers, DLQ |
| Rate limits | Token buckets, ETag caching, incremental cursors |
| Hot search queries | Redis cache keyed by query + coarse geohash |
| Large tables | Time partitioning, partial indexes, archival |
| Geo performance | GiST + `ST_DWithin`; bbox pre-filter for wide radii |
| Vector performance | HNSW; filter by city/date before ANN |
| LLM cost | Parse caching, batch embeddings, cheap fallback |
| Traffic spikes | Stateless API autoscaling; queue backpressure |
| Data loss | PITR, backups, raw-payload replay |
| Observability | Traces, metrics, per-source dashboards, alerts |

---

## 14. Migration from the current repository

The current app is a solid prototype: Next.js 15, Prisma, Auth.js, manual UPI billing, a first ingestion pipeline (`lib/ingest`), and a 96-test suite. It is **not** the target architecture yet.

### Gap analysis

| Area | Current | Target |
| --- | --- | --- |
| Geo | Bounding box + haversine in JS; lat/lng columns | PostGIS `geography`, GiST, `ST_DWithin` |
| Location coverage | Portland seed data; connector fallbacks | Any location; city bootstrap + sources |
| Events | Single `Event` row | Series + occurrences + price/currency/status |
| Sources | Ticketmaster, SeatGeek, Eventbrite, ICS | + RSS/partner connectors, source health, quarantine |
| Dedupe | Exact `(sourceId, externalId)` | Fuzzy clustering + merge review |
| AI | None | Query parsing + hybrid retrieval + ranking |
| Users | Accounts + subscription | Preferences, interests, saved locations, search history |
| Jobs | Cron route | Celery/Redis queues, retries, DLQ, dashboards |
| Search | SQL `contains` + filters | FTS + pgvector + RRF + ranking |
| Realtime | None | WebSocket/SSE for admin and saved updates |

### Recommended path

**Option A — evolve the current stack (fastest to value).**  
Keep Next.js as the frontend and API/BFF. Add PostGIS and pgvector to the existing Postgres. Move geo and search queries to raw SQL. Add Redis + a worker process (BullMQ/Node or a Python worker) for ingestion. Introduce the canonical event model and occurrence table. Add LLM query parsing behind a feature flag.

**Option B — target stack (long-term).**  
Build the FastAPI + Celery backend alongside Next.js; route `/v1` traffic to it; keep Next.js as the UI. Migrate tables with dual-write/backfill. Retire Next.js API routes incrementally. This follows the requested stack without a big-bang rewrite.

**Option C — full rewrite.**  
Only if the team is prepared to pause feature work. Highest risk; not recommended while the prototype has working auth, billing, and ingestion.

### Phase plan

| Phase | Scope | Exit criteria |
| --- | --- | --- |
| **0. Unblock coverage** *(partially shipped)* | Removed hard-coded city fallbacks; free-text city filter; location-aware empty state with radius widening; ICS verified end-to-end. Still to do: city bootstrap flow and city-request capture | A user anywhere can search; a new city can be bootstrapped without code changes |
| **1. Geo foundation** | PostGIS extension, `geography` columns, GiST indexes, `ST_DWithin` queries; km/mi support | Nearby search uses PostGIS; p95 < 300 ms for 100k events |
| **2. Canonical model** | Events + occurrences + price/currency/status + source links; migration/backfill | Recurring events and prices render correctly |
| **3. Connector platform** | Connector contract, registry, per-source queues, retries, quarantine, admin health | 5+ sources run independently; failures isolated |
| **4. Dedupe** | Blocking + scoring + merge review | Duplicate rate < 2% in sampled cities |
| **5. AI search** | LLM parser, FTS + pgvector, RRF, ranking, explanations | nDCG@10 beats keyword baseline; zero-result rate < 8% |
| **6. Personalization** | Interests, behavior signals, recommendation feed | CTR lift over distance-only baseline |
| **7. Scale** | Partitioning, read replica, caching, observability, load tests | 10× traffic with no SLO breach |

---

## 15. Decisions needed before build

1. **Stack:** evolve Next.js (Option A) or add FastAPI/Celery (Option B)?
2. **Launch geography:** which city/country first? This determines source priorities and currency/locale defaults.
3. **Source partnerships:** can we obtain authorized feeds for BookMyShow, District, Luma, or LinkedIn? If not, they stay out of v1.
4. **LLM provider and budget:** hosted frontier model vs. smaller parser model + embeddings.
5. **Maps provider:** Mapbox vs. Google (cost, India coverage, autocomplete quality).
6. **Location storage policy:** coarse geohash only, or allow users to save an exact home address?
7. **Moderation:** who reviews dedupe merges and quarantined events?
8. **Premium scope:** which features stay paid, and how does that interact with AI recommendations?

---

## 16. What “done” looks like

- A user in any supported city opens the app, grants or enters a location, and sees real events from multiple sources sorted by distance.
- Every event has a source link, a last-verified timestamp, and a normalized category/price.
- Duplicate events are merged; cancelled/expired events disappear from default results.
- Natural-language queries return grounded, explainable results in under 1.5 s.
- Adding a new source requires only a connector, fixtures, and a config row.
- Source failures are isolated, visible, and retried without blocking other sources.
- Exact device coordinates never appear in the database, logs, or analytics.
