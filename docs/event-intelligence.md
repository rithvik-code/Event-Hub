# Event intelligence engine

The discovery pipeline turns messy listings from several calendars into one
canonical event catalogue: classified, geocoded, de-duplicated, ranked, and
continuously re-verified. It is deterministic by design — no model key is
required, so it runs on a free Vercel plan and every decision is auditable.

## Pipeline

```
connector → normalize → classify → price/availability → upsert + provenance
         → duplicate scan → auto-merge or review queue → verify on a cadence
```

1. **Connectors** (`lib/ingest/connectors/*`) fetch from Ticketmaster, SeatGeek,
   Eventbrite, public ICS/RSS feeds, Devfolio's public JSON, or a manual admin
   import. Each returns `NormalizedEvent` objects with a stable external id.
2. **Normalisation** strips HTML, caps text, validates URLs, and rejects
   non-HTTPS or non-allowlisted image hosts (`lib/ingest/sanitize.ts`).
3. **Classification** (`lib/ingest/categories.ts`) scores the title, tags,
   summary and description against a curated rule set. It returns one of the 16
   browsing categories, a subcategory, a confidence value, and the terms that
   fired. An LLM can be added later as an extra scorer without changing the
   pipeline.
4. **Canonical fields** — organiser, subcategory, price range, currency,
   booking URL, age restriction, and availability — are filled where the source
   provides them. `extractPrice` only trusts explicit currency markers or the
   phrase "entry is free".
5. **Upsert + provenance** writes the event, an `EventSourceLink` row per source
   (`[sourceId, externalId]` remains the idempotency key), and an `EventChange`
   audit row for every field that actually changed.
6. **Duplicate scan** compares new events against nearby upcoming events with
   `lib/ingest/dedupe.ts`.
7. **Verification** re-reads sources on an adaptive cadence and closes out
   finished events.

## Category taxonomy

`concerts, music, comedy, theatre, film, hackathons, tech, workshops, sports,
food, nightlife, arts, wellness, community, kids, networking`

Old connector slugs still normalise correctly (`concert → concerts`,
`technology → tech`, `hackathon → hackathons`).

## Duplicate detection

`dedupeConfidence()` combines six signals:

| Signal | Weight | Notes |
| --- | --- | --- |
| Title | 0.38 | Token Jaccard, trigram Dice, and containment |
| Time | 0.22 | Same start within an hour scores 1; no overlap after 72h scores 0 |
| Venue | 0.14 | Normalised name overlap |
| Geo | 0.10 | Haversine distance |
| Organiser | 0.06 | Name overlap |
| Semantic | 0.10 | Description token overlap |

- `AUTO_MERGE_CONFIDENCE = 0.82` — merged automatically.
- `REVIEW_CONFIDENCE = 0.55` — queued in the admin review UI.

Merging never deletes a row: the duplicate keeps its data and source links, is
hidden from public queries via `mergedIntoId`, and the primary event gains the
surviving provenance. Distinct dates are hard-capped at 0.30 confidence, so a
weekly meetup series is never collapsed into one event.

## Verification

`lib/ingest/verify.ts` implements the cadence:

| Time until start | Re-check interval |
| --- | --- |
| ≤ 24 hours | 6 hours |
| ≤ 7 days | 1 day |
| ≤ 30 days | 3 days |
| later | 7 days |

A source is re-synced when its soonest event falls due. `expirePastEvents()`
marks events whose `endAt` has passed as `ENDED`; that is the only status
inferred without the source's confirmation. An event disappearing from one feed
never marks it cancelled — cancellation requires the source to say so.

Sources report reliability from the last 30 `IngestRun` rows, shown on
`/admin/intelligence`.

## Location and distance

Every event carries venue coordinates. Radius search uses a bounding-box
pre-filter in Postgres, then exact haversine distance in the server function —
no PostGIS or pgvector dependency. The UI exposes 1/5/10/25/50/100 km presets,
"entire city", and "near me" (geolocation only after a click). Distances are
displayed in kilometres.

## Natural-language search

`lib/search/natural.ts` parses phrases like:

- `hackathons within 15 km under ₹1000 this weekend`
- `free concerts within 10 miles near me`
- `stand-up tonight`

It extracts category, date window, radius (km or miles), price ceiling, free
events, and "near me". Words that were not understood stay a keyword query, so
`jazz` or `horror themed` still search titles and descriptions. The browse page
and `/api/events` show the interpretation as chips above the results.

## Ranking and recommendations

`lib/recommend.ts` scores each candidate 0–100 from eight normalised components:

| Component | Default weight |
| --- | --- |
| Location | 0.22 |
| Interest | 0.18 |
| Quality | 0.13 |
| Time | 0.13 |
| Collaborative | 0.10 |
| Budget | 0.10 |
| Popularity | 0.08 |
| Availability | 0.06 |

Weights are configurable per call or per environment
(`RECOMMENDATION_WEIGHTS='{"location":0.3,"interest":0.25}'`). Viewer taste is
built from `EventInteraction` rows, saved events, and RSVPs; collaborative
signal comes from other viewers who engaged with the same seeds. Anonymous
viewers get a neutral, quality- and location-led list rather than an empty one.

Surfaces: `sort=recommended` on `/events`, `GET /api/recommendations`, and the
"Picked for you" heading.

## Admin intelligence

`/admin/intelligence` shows discovered/active/updated counts, source
reliability, failed runs, the duplicate review queue with merge/keep-both
actions, and the recent change history. `app/actions/intelligence.ts` performs
merge, reject, and an on-demand verification pass; every action is rate-limited
and audited.

## Crons

`vercel.json` schedules (daily on the free plan):

| Endpoint | Schedule | Purpose |
| --- | --- | --- |
| `/api/cron/reminders` | 02:00 | RSVP reminders |
| `/api/cron/ingest` | 03:00 | Full connector sync |
| `/api/cron/verify` | 09:00 | Adaptive verification + expiry |

All cron endpoints require `Authorization: Bearer $CRON_SECRET` in production.

## Resilience

`lib/ingest/http.ts` wraps every connector request:

- hard 20 s timeout per attempt;
- up to three attempts on network failures and on `408/425/429/5xx`;
- `Retry-After` honoured (capped at 20 s), otherwise exponential backoff with
  jitter;
- `401/400/404` fail immediately instead of burning the sync window;
- responses are size-capped and error messages never echo the request URL, so
  an API key cannot leak into logs.

A failed source records `lastError` and a failed `IngestRun` but never aborts
the other sources in the same pass.

## Adding a connector

Implement `SourceConnector` (`lib/ingest/connectors/types.ts`) and register it in
`lib/ingest/connectors/index.ts`. Return normalised events; the pipeline handles
sanitisation, classification, provenance, dedupe, and auditing. Only add sources
that are official APIs, authorised feeds, public JSON, or manual imports — never
scraped consumer ticketing or social sites.
