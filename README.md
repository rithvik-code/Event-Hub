# Local-Event Hub

A production-minded community events calendar with a **free browsing tier** and a
**server-enforced Premium membership**. Browse local events for free; Premium
unlocks VIP events, RSVPs, reminders, saved events, offline sync, and a personal
schedule. Visitors can search by distance from their location, and admins can
ingest public events from Ticketmaster, SeatGeek, Eventbrite, ICS feeds, and
Devfolio.

Built with Next.js 15 (App Router), TypeScript (strict), Tailwind CSS,
shadcn/ui-style primitives, Prisma + PostgreSQL (Neon-compatible), Auth.js v5,
Stripe Billing, Zod, and Resend.

---

## Contents

- [Quick start](#quick-start)
- [Demo accounts](#demo-accounts)
- [How Premium works](#how-premium-works)
- [Routes](#routes)
- [Environment variables](#environment-variables)
- [Email setup (Resend)](#email-setup-resend)
- [Nearby discovery and event ingestion](#nearby-discovery-and-event-ingestion)
- [Event intelligence engine](docs/event-intelligence.md)
- [Target platform architecture](docs/architecture.md)
- [Stripe setup](#stripe-setup)
- [Testing](#testing)
- [Security notes](#security-notes)
- [Project structure](#project-structure)
- [Deployment](#deployment)

---

## Quick start

**Requirements:** Node.js 20.9+, npm, and PostgreSQL 15+ (local Docker or Neon).

```bash
# 1. Install dependencies
npm install

# 2. Create your environment file
cp .env.example .env
# Edit DATABASE_URL, AUTH_SECRET, and NEXT_PUBLIC_APP_URL at minimum.

# 3. Apply the schema and generate the client
npx prisma migrate deploy
npx prisma generate

# 4. Seed categories, venues, events, and demo users
npm run db:seed

# 5. Start the app (defaults to port 3100)
npm run dev
# → http://localhost:3100
```

A local PostgreSQL container used during development:

```bash
docker run --name localhub-postgres \
  -e POSTGRES_USER=localhub \
  -e POSTGRES_PASSWORD=localhub_dev_password \
  -e POSTGRES_DB=localhub \
  -p 5433:5432 -d postgres:16-alpine
```

```env
DATABASE_URL="postgresql://localhub:localhub_dev_password@localhost:5433/localhub?schema=public"
DIRECT_URL="postgresql://localhub:localhub_dev_password@localhost:5433/localhub?schema=public"
```

If the dev server exits with `JavaScript heap out of memory` while compiling,
raise Node's heap limit:

```powershell
$env:NODE_OPTIONS="--max-old-space-size=3072"
npm run dev
```

Keeping the repository inside a OneDrive-synced folder also makes Next.js
compiles much slower and increases memory pressure. Excluding `.next` from sync,
or moving the project to a non-synced path, gives the best development
experience.

### Useful scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Start Next.js on port 3100 |
| `npm run build` | `prisma generate` + production build |
| `npm run start` | Serve the production build on port 3100 |
| `npm run typecheck` | TypeScript, no emit |
| `npm run lint` | ESLint via `next lint` |
| `npm test` | Vitest unit + guard integration tests |
| `npm run db:push` / `db:migrate` | Apply schema changes |
| `npm run db:deploy` | Apply committed migrations (production) |
| `npm run db:seed` | Seed demo data (idempotent, Portland showcase) |
| `npm run db:seed:cities` | Add multi-city demo events + full category set (additive) |
| `npm run db:studio` | Open Prisma Studio |
| `npm run db:reset` | Drop, migrate, and reseed |

---

## Demo accounts

Seeded by `prisma/seed.ts`. **Development only — never use these credentials in
production.**

| Role | Email | Password | Membership |
| --- | --- | --- | --- |
| Admin | `admin@localhub.dev` | `Admin12345!` | Free (admin console access) |
| Premium | `premium@localhub.dev` | `Premium12345!` | Active monthly |
| Free | `free@localhub.dev` | `Free12345!` | No subscription |
| Past due | `pastdue@localhub.dev` | `Premium12345!` | `past_due` inside grace |
| Canceled | `canceled@localhub.dev` | `Premium12345!` | Canceled, active until period end |
| Unverified | `unverified@localhub.dev` | `Free12345!` | Free, email not verified |

The seed also creates RSVPs, reminders, saved events, and audit-log entries so
each dashboard has realistic content.

> In development, `ENABLE_DEV_BILLING=true` enables a billing simulator at
> `POST /api/billing/dev-upgrade`. It grants an active 30-day membership without
> Stripe. It returns `404` when disabled and is always disabled in production.

> The seed also creates one **pending UPI payment** for the free demo user. Sign in
> as the admin and open `/admin/payments` to approve or reject it and watch premium
> access change.

---

## How Premium works

`lib/entitlement.ts` is the **single source of truth**. Every page, server
action, and API route resolves entitlement from the subscription row in the
database — never from a cookie, query parameter, or client value.

Premium access is granted when:

| Subscription status | Access |
| --- | --- |
| `active` / `trialing` | Premium until `currentPeriodEnd` |
| `active` with `cancelAtPeriodEnd` | Premium until `currentPeriodEnd` |
| `canceled` | Premium until `currentPeriodEnd` |
| `past_due` | Premium until `currentPeriodEnd + 3 days` (dunning grace) |
| `unpaid`, `incomplete`, `incomplete_expired`, `paused` | Free |
| Any status after its window | Free |

Guards in `lib/guards.ts` enforce this consistently:

- Pages: `requirePremiumPage(feature, nextPath)` → redirect to
  `/pricing?locked=<feature>`.
- APIs: `requireApiPremium(feature)` → `403 premium_required`; unauthenticated
  requests → `401 unauthenticated`. Email verification is not required for
  Premium access or billing — only for actions that send mail (RSVP, reminders).
- Admin pages/APIs require `role === 'ADMIN'`.

VIP content is filtered **server-side**. Free users:

- never receive VIP rows from `/api/events` or `/calendar`;
- see only a count/teaser lock on browse pages;
- get a locked VIP detail page with no description, venue, RSVP, or calendar
  links;
- receive `403` from `/api/events/<vip-slug>` and the `.ics` endpoint.

Stripe price IDs (`STRIPE_PRICE_MONTHLY`, `STRIPE_PRICE_ANNUAL`) are read only on
the server. The client sends `monthly` or `annual`, never a price ID.

Manual UPI payments use the same subscription row: approval sets `status` to
`active`, writes `priceId` `upi_manual_monthly` / `upi_manual_yearly`, and extends
`currentPeriodEnd` by 30 or 365 days. Renewing early stacks on top of remaining
paid time. The same entitlement helper therefore gates both payment methods.

---

## Routes

### Public

| Route | Description |
| --- | --- |
| `/` | Marketing home with featured events |
| `/events` | Searchable, filterable event browse |
| `/events/[slug]` | Event detail (VIP detail is locked for free users) |
| `/calendar` | Month/week calendar |
| `/pricing` | Free vs Premium plans |
| `/login`, `/signup` | Email/password auth |
| `/forgot-password`, `/reset-password` | Password reset |
| `/verify-email` | Email verification |
| `/privacy`, `/terms`, `/cookies`, `/security` | Legal and security pages |
| `/offline` | Offline/PWA explanation (premium sync) |

### Authenticated / Premium

| Route | Access |
| --- | --- |
| `/dashboard` | Premium |
| `/events/[slug]/rsvp` | Signed in; Premium for VIP |
| `/reminders` | Premium |
| `/vip` | Premium |
| `/account` | Signed in |
| `/account/billing` | Signed in |
| `/admin`, `/admin/events/*` | Admin |
| `/admin/payments` | Admin — approve/reject UPI payments |
| `/admin/sources` | Admin — configure and sync external event feeds |

### APIs

| Route | Notes |
| --- | --- |
| `GET /api/events` | Public list; accepts `lat`/`lng`/`radius` for nearby results |
| `GET /api/events/[slug]` | VIP detail returns `403` for free users |
| `POST /api/events/[slug]/rsvp` | Verified user; Premium for VIP |
| `GET /api/events/[slug]/ics` | Premium for VIP |
| `GET/POST/DELETE /api/reminders` | Premium |
| `GET/POST/DELETE /api/saved` | Premium |
| `POST /api/billing/checkout` | Signed in |
| `GET /api/billing/return` | Stripe success return; reconciles the session |
| `POST /api/billing/portal` | Signed in |
| `POST /api/billing/dev-upgrade` | Development only |
| `POST /api/offline/sync` | Premium |
| `GET /api/account/export` | GDPR data export |
| `POST /api/webhooks/stripe` | Raw-body signature verification |
| `GET /api/cron/reminders` | Requires `CRON_SECRET` in production |
| `GET /api/cron/ingest` | Requires `CRON_SECRET` in production; syncs all enabled sources |
| `GET /api/cron/verify` | Requires `CRON_SECRET` in production; re-reads due sources and closes finished events |
| `GET /api/events` | Public browse JSON; supports NL query, price/date/radius filters, sorts |
| `GET /api/recommendations` | Personalised (or quality-first anonymous) ranking |
| `/api/auth/[...nextauth]` | Auth.js handlers |

---

## Environment variables

See [`.env.example`](./.env.example) for the full annotated list.

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Pooled PostgreSQL connection string |
| `DIRECT_URL` | Recommended | Direct connection for migrations |
| `AUTH_SECRET` | Yes | Auth.js JWT/session signing secret |
| `AUTH_URL` / `NEXT_PUBLIC_APP_URL` | Yes | Canonical app origin |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Optional | Enables Google sign-in |
| `STRIPE_SECRET_KEY` | Card payments | Stripe API key |
| `STRIPE_WEBHOOK_SECRET` | Card payments | Endpoint signing secret |
| `STRIPE_PRICE_MONTHLY` / `STRIPE_PRICE_ANNUAL` | Card payments | Recurring Price IDs |
| `UPI_ID` | UPI payments | GPay/PhonePe/Paytm ID that receives money |
| `UPI_PAYEE_NAME` | No | Name shown in the UPI app |
| `UPI_QR_IMAGE_PATH` | No | Optional static QR image in `/public` |
| `UPI_MONTHLY_PRICE_INR` / `UPI_YEARLY_PRICE_INR` | No | Plan prices in rupees (default 99 / 499) |
| `RESEND_API_KEY` / `EMAIL_FROM` | Recommended | Transactional email |
| `ENABLE_DEV_BILLING` | No | `true` only for local demos |
| `RATE_LIMIT_SALT` | Yes | Salt for hashed rate-limit identities |
| `CRON_SECRET` | Production | Bearer secret for reminder and ingestion crons |
| `TICKETMASTER_API_KEY` | Optional | Enables the Ticketmaster connector |
| `SEATGEEK_CLIENT_ID` | Optional | Enables the SeatGeek connector |
| `EVENTBRITE_TOKEN` | Optional | Enables the Eventbrite connector |
| `ICS_ALLOWED_HOSTS` | Optional | Comma-separated hosts allowed for ICS feeds (SSRF allowlist) |
| `UPSTASH_REDIS_REST_URL` / `_TOKEN` | Optional | Reserved; DB limiter is default |
| `RECOMMENDATION_WEIGHTS` | No | JSON overrides for ranking weights (see `docs/event-intelligence.md`) |

Production fails fast if required secrets are missing (`lib/env.ts`).

---

## Email setup (Resend)

Verification, password-reset, and reminder emails go through Resend. **No email
is sent until `RESEND_API_KEY` is set** — in development the message is printed
to the server console instead.

### Local development without email

Leave `RESEND_API_KEY` empty. Verification links appear in the dev server log
as `email.dev_console`. In any non-production environment, `/verify-email` and
`/account` also show an **Open verification link (dev)** button that creates a
fresh link and opens it directly. The shortcut never runs in production.

### Sending real email

1. Create a [Resend](https://resend.com) account and API key.
2. Verify a domain under **Resend → Domains** and set
   `EMAIL_FROM="Local-Event Hub <hello@your-domain.com>"`.
   For a quick test you can instead use
   `EMAIL_FROM="Local-Event Hub <onboarding@resend.dev>"`, but Resend's shared
   sender only delivers to the email address on your own Resend account.
3. Set `RESEND_API_KEY` and restart the server.
4. Sign up, or press **Resend link** on `/verify-email`. Delivery failures now
   surface as a notice on the account page and as `email.send_failed` in the
   server log with the provider's message.

### “I got no email” checklist

- `RESEND_API_KEY` is empty → development only logs the message.
- `EMAIL_FROM` uses a domain that is not verified in Resend.
- The shared `onboarding@resend.dev` sender is being used to email someone other
  than the Resend account owner.
- The message landed in spam; check the **Emails** log in the Resend dashboard
  for the actual delivery status and bounce reason.

---

## UPI setup (India, no gateway fee)

1. Put the UPI ID that should receive payments in `UPI_ID` (this build uses
   `itzrithvik769@okaxis`, payee `Itz Rithvik`). Money settles directly to that
   account — there is no gateway and no platform fee.
2. Optionally set `UPI_MONTHLY_PRICE_INR` and `UPI_YEARLY_PRICE_INR`.
3. If you only have a QR **image** (the GPay scanner), save it under `public/`
   and set `UPI_QR_IMAGE_PATH="/your-qr.png"`. Otherwise a QR is generated that
   already includes the plan amount. Dynamic QR wins when both are set.
4. Members pay from `/account/billing#upi` and submit the 12-digit UTR.
5. Verify the UTR in your bank/UPI app, then approve it at `/admin/payments`.
   Approval extends premium time; rejection asks the member to try again.

Security properties of this path:

- Submitting a UTR never grants access; only an admin approval does.
- Approval is transactional and idempotent, and an admin cannot approve their
  own payment.
- Duration is derived from the plan and enforced by a database CHECK constraint.
- Submit and review actions are rate-limited per user/admin and per hashed IP.
- Payment actions require a same-origin request. Email verification is not a
  prerequisite for paying: the admin reviews every UTR before access changes.
- UTRs are unique and audit logs keep only the last four characters.

Manual payments are intentionally **one-time**: each approved payment grants 30
or 365 days. There is no auto-renew, so a member simply pays again when it ends.

Production validation accepts either a complete Stripe configuration or a UPI
destination, so a UPI-only deployment is valid.

---

## Nearby discovery and event ingestion

### Location and “near me”

The app is **city-first**. The header always shows a location control that can:

- ask the browser for a position (only after a click — geolocation is never
  requested on load) and resolve it to the nearest covered city;
- reverse-geocode the place with OpenStreetMap Nominatim when the device is
  outside current coverage, so the UI can name it honestly;
- search for any city by name (local cities first, then Nominatim);
- pick from the cities that already have events.

The chosen city is stored in an `httpOnly` cookie (`hub_location`) for 180 days,
so the home rails, `/events`, and search are all scoped to it. Exact coordinates
are used for distance ordering and are never written to the database or linked
to the account. “All cities” (`/events?city=all`) is always one click away.

When a device location falls outside coverage, the UI names the place, shows the
nearest city with events, and offers a one-click jump instead of an empty list.

Radius search is still available on `/events` (1/5/10/25/50/100 km presets,
server-clamped to 1–100 miles internally). Distance uses the haversine formula
with a bounding-box pre-filter in PostgreSQL.

The home page sorts every upcoming event in the chosen city into category rails
(concerts, comedy, hackathons, workshops, theatre, film, food, sports, and so
on), with date tabs for today, tomorrow, this weekend, and the next 30 days.
Imported events use the venue city returned by the source; when a source omits a
city, the event is skipped rather than mislabelled.

`npm run db:seed:cities` adds demo events across Bengaluru, Mumbai, New Delhi,
Hyderabad, Pune, and Chennai, plus the full category set. It is additive and
never deletes accounts, payments, or saved events. See
[`docs/architecture.md`](docs/architecture.md) for the target multi-city,
multi-source design.

### External sources

Admins configure sources at `/admin/sources`. Five connectors are included:

| Connector | Requires | Notes |
| --- | --- | --- |
| Ticketmaster | `TICKETMASTER_API_KEY` | Discovery API, paginated by date |
| SeatGeek | `SEATGEEK_CLIENT_ID` | Public API, radius search |
| Eventbrite | `EVENTBRITE_TOKEN` | Private token with event search scope |
| ICS / iCalendar | `ICS_ALLOWED_HOSTS` | Any public calendar feed |
| Devfolio | Nothing | Public hackathon directory; cover images and descriptions |

A source is configured with either a search area (latitude, longitude, radius,
optional keyword), a feed URL plus a fallback city/region for ICS, or nothing
for Devfolio. Imported events are published automatically, deduplicated per
source via `[sourceId, externalId]`, and attributed to the source on the public
event page. Recurring ICS events (`RRULE`, `EXDATE`) are expanded over a
120-day horizon.

ICS sources can set `strictCity` to drop events an aggregate feed carries from
another city or country, and city-wide feeds derive the venue city from
`LOCATION` when it names a known Indian city. Devfolio imports only in-person
hackathons by default, because browsing is city-first; the source config accepts
`pages` (how many 20-item result pages to scan) and `includeOnline`.

Each sync writes an `IngestRun` row with counts and an error message. Run a sync
from the admin page, or schedule the cron endpoint:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://your-app.example/api/cron/ingest
```

In development the endpoint is open when `CRON_SECRET` is unset; in production it
always requires the bearer secret.

### Event intelligence

Every import is classified into one of 16 categories, given a subcategory and
price range where the source provides it, and linked back to its source. New
events are scored against nearby upcoming events for duplicates; obvious matches
merge automatically, borderline ones queue for admin review, and merges preserve
rows and source links. Sources are then re-read on an adaptive cadence and
finished events close out automatically.

Natural-language search understands phrases such as `hackathons within 15 km
under ₹1000 this weekend`, and `sort=recommended` ranks events by location,
interests, quality, time, budget, and collaborative signals. Admins monitor the
whole pipeline at `/admin/intelligence` and can merge duplicates, keep both, or
run a verification pass on demand.

See [`docs/event-intelligence.md`](docs/event-intelligence.md) for the scoring
rules, cadence table, and ranking weights.

Safety properties:

- ICS feeds must be HTTPS, on an explicitly allowlisted host, with no
  credentials, non-default ports, redirects, or private/link-local addresses.
  This blocks SSRF against cloud metadata and internal networks.
- Third-party titles, descriptions, URLs, and images are treated as untrusted:
  HTML is stripped, lengths are capped, links must be absolute `http(s)`, and
  images must be HTTPS from a known CDN allowlist (also reflected in the CSP and
  `next/image` remote patterns).
- Imported events are always public, never VIP, and never overwrite an existing
  source's event outside its own `[sourceId, externalId]` key.

To add a source you need real API credentials or a public ICS feed. Without them
the connector stays visible in the admin UI but reports that its key is missing.

---

## Stripe setup

1. Create two recurring Prices in Stripe: monthly ($7) and annual ($60).
2. Set `STRIPE_SECRET_KEY`, `STRIPE_PRICE_MONTHLY`, and `STRIPE_PRICE_ANNUAL`.
3. Forward webhooks locally:

   ```bash
   stripe listen --forward-to http://localhost:3100/api/webhooks/stripe
   ```

   Copy the printed `whsec_...` into `STRIPE_WEBHOOK_SECRET`.

4. In production, add the endpoint
   `https://your-domain/api/webhooks/stripe` and subscribe to:

   - `checkout.session.completed`
   - `customer.subscription.created`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
   - `invoice.payment_succeeded`
   - `invoice.payment_failed`

### Webhook guarantees

- Raw request body is passed to `stripe.webhooks.constructEvent` — no JSON
  re-serialization.
- `WebhookEvent` provides idempotency: the event ID is claimed before any
  mutation. Duplicate deliveries return `{ status: "duplicate" }` with no side
  effects. Failed events release their claim so Stripe retries can succeed.
- Subscription updates are normalized from the live Stripe subscription object,
  not from client-submitted values.
- `invoice.payment_failed` marks the subscription `past_due`, which triggers the
  3-day grace window. A later `invoice.payment_succeeded` restores `active`.
- Deletions force `canceled`; access still runs through the period end.

---

## Testing

```bash
npm test
```

| Suite | Coverage |
| --- | --- |
| `tests/entitlement.test.ts` | Active/trialing/canceled, period-end expiry, dunning grace boundaries, invalid dates, messages |
| `tests/gating.test.ts` | API 401/403 behavior, revoked session versions, page redirects, CSRF origin checks, error serialization |
| `tests/webhook.test.ts` | Idempotency, duplicates, checkout fallback, subscription lifecycle, invoice dunning, failure/retry |
| `tests/manual-payment.test.ts` | UPI period stacking/expiry rules and UTR/rejection validation |
| `tests/manual-rules.test.ts` | Self-approval block, plan/duration integrity, amount sanity, plan metadata |
| `tests/geo.test.ts` | Haversine distance, bounding box (dateline/poles), radius clamping, coordinate parsing |
| `tests/ingest.test.ts` | Feed sanitization, category inference, SSRF allowlist, ICS parsing/expansion |
| `tests/ingest-run.test.ts` | Sync validation, dedupe, upsert/venue creation, failed-run recording |

Suggested manual acceptance checks:

1. Sign in as `free@localhub.dev`; `/vip`, `/dashboard`, and `/reminders`
   redirect to `/pricing?locked=…`.
2. Confirm `/api/events?limit=100` contains no VIP slugs for the free user.
3. Open a VIP detail page as free: title and teaser only, no description/venue.
4. Sign in as `premium@localhub.dev`; VIP pages, RSVP, reminders, and offline
   sync work.
5. Run the dev upgrade as the free user; access becomes instant without
   re-login.
6. Send test webhook events with `stripe trigger` and confirm subscription state
   changes in `/account/billing`.
7. Submit a UPI payment as the free user, approve it at `/admin/payments`, and
   confirm premium access appears without re-login.
8. Open the location picker in the header, choose a city (or “Use my current
   location”), and confirm the home rails, `/events`, and search are all scoped
   to it. Pick a city with no coverage and confirm the nearest-city fallback.
   Deny the geolocation permission once and confirm the inline message explains
   how to recover.
9. As an admin, add an ICS source whose host is in `ICS_ALLOWED_HOSTS`, sync it,
   and confirm imported events appear on `/events` with “Listed via …”.
   Temporarily use a host outside the allowlist and confirm the sync fails with a
   clear error instead of fetching it.

---

## Security notes

See [`SECURITY.md`](./SECURITY.md) for the full policy and threat model.

Highlights:

- Argon2id password hashing (`@node-rs/argon2`, OWASP-aligned parameters).
- Auth.js JWT sessions with database-backed `sessionVersion` revocation.
- Email verification required for mutations; no account enumeration on
  login/forgot-password.
- Postgres-backed, atomic, fail-closed rate limiting; IPs are hashed with
  `RATE_LIMIT_SALT`.
- Zod validation on every mutation.
- Same-origin checks on cookie-authenticated custom APIs.
- Nonce-based CSP, HSTS, `X-Frame-Options: DENY`, `nosniff`, and noindex headers
  for private routes.
- Audit log for auth, billing, account deletion, and admin actions.
- GDPR export (`/api/account/export`) and account deletion with cascading data
  removal.
- The chosen **city** is kept in a first-party `httpOnly` cookie so browse pages
  stay scoped; exact coordinates are used for distance ordering and are never
  written to the database or linked to the account.
- External feeds are sanitized and fetched only from allowlisted HTTPS hosts
  (SSRF protection).
- No premium content is present in free HTML or JSON payloads.

---

## Project structure

```
app/
  (auth)/               Sign-in, sign-up, reset, verify
  account/              Profile and billing
  admin/                Admin console, event CRUD, UPI review
  api/                  Route handlers (events, billing, webhooks, sync…)
  actions/              Server actions (auth, account, admin, payments)
  events/               Browse, detail, RSVP
  calendar/ dashboard/ pricing/ reminders/ vip/ offline/
components/
  ui/                   Button, card, dialog, tabs, etc.
  *                     Feature components
lib/
  entitlement.ts        Pure entitlement rules (single source of truth)
  entitlement.server.ts DB-backed resolver
  guards.ts             Page/API guards, CSRF, error responses
  billing/              Stripe client, checkout/portal, webhook processor
  payments/             UPI plans, QR generation, manual approval rules
  ingest/               External connectors, ICS parser, SSRF/sanitization, sync runner
  geo.ts                Distance and bounding-box helpers
  location.ts           City-first location types and cookie encoding
  location-server.ts    Saved city, city summaries, Nominatim geocoding
  categories.ts         Category order and browse copy
  timezones.ts          City → IANA timezone for date filters
  auth.ts               Auth.js configuration
  db.ts env.ts validation.ts rate-limit.ts tokens.ts email.ts events.ts
prisma/
  schema.prisma seed.ts seed-cities.ts
  migrations/           Initial migration + lock file
tests/                  Vitest suites
legacy/                 Preserved Pages-Router prototype (excluded from build)
```

---

## Deployment

Target: **Vercel + Neon**.

1. Create a Neon Postgres database; set `DATABASE_URL` (pooled) and
   `DIRECT_URL` (direct).
2. Add all production environment variables in Vercel. Set
   `ENABLE_DEV_BILLING=false`.
3. Run `npx prisma migrate deploy`, then
   `SEED_CATEGORIES_ONLY=1 npm run db:seed:cities` to provision the category
   list (or `npm run db:seed:cities` to also add demo events).
4. Deploy. `vercel.json` schedules `/api/cron/reminders`,
   `/api/cron/ingest`, and `/api/cron/verify`; set `CRON_SECRET` and Vercel
   signs each request with
   `Authorization: Bearer $CRON_SECRET`. Vercel Hobby allows one run per day, so
   use an external scheduler if reminders need to fire more often.
5. Create your account on the live site, then run
   `npm run db:promote -- you@example.com` to unlock `/admin` (UPI review, events,
   ingestion sources).
6. Verify:
   - `/api/auth/session` works over HTTPS;
   - Stripe Checkout → webhook → premium access;
   - free users cannot reach `/vip` or VIP JSON;
   - security headers and CSP are present;
   - “near me” returns distance-sorted events and geolocation is denied cleanly.

### Production checklist

- [ ] Strong, unique `AUTH_SECRET` and `RATE_LIMIT_SALT`
- [ ] `ENABLE_DEV_BILLING` unset or `false`
- [ ] Stripe live keys and webhook secret configured
- [ ] `CRON_SECRET` set and cron authorized
- [ ] Ingestion keys set only for the connectors you use; `ICS_ALLOWED_HOSTS`
      contains only trusted feed hosts
- [ ] Demo users removed or passwords rotated
- [ ] HTTPS enforced; HSTS active
- [ ] Email provider verified (Resend domain)
- [ ] Database backups enabled
- [ ] Logs/alerts reviewed for auth and webhook failures

---

## License

Private project. All rights reserved.
"# Event-Hub" 
