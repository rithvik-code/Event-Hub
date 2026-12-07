# Security Policy

## Reporting a vulnerability

Please **do not open a public issue** for security problems.

Email **security@localhub.dev** with:

- a description of the issue and its impact;
- steps to reproduce (URL, account role, request/response if possible);
- the affected version or commit;
- any suggested fix or mitigation.

You should receive an acknowledgement within 3 business days. We aim to provide
a remediation timeline within 10 business days. Please give us a reasonable
window to fix the issue before public disclosure.

---

## Supported versions

| Version | Supported |
| --- | --- |
| `main` (current) | Yes |
| Older deployments | Best effort |

---

## Threat model and controls

Local-Event Hub separates a **public browse tier** from a **paid membership
tier**. The primary security goal is that premium content, mutations, and VIP
data cannot be reached by URL editing, API calls, or client-side manipulation.

### Authentication

- Passwords hashed with **Argon2id** via `@node-rs/argon2` (OWASP-aligned:
  `m=19456`, `t=2`, `p=1`). Argon2id hashes are self-describing, so existing
  hashes continue to verify.
- **Auth.js v5** with JWT sessions. Passwords are never stored or logged.
- **Email verification** is required before actions that send mail (RSVP,
  reminders). It is deliberately **not** required to pay for Premium or to view
  Premium content: billing is gated by an admin-reviewed UPI reference, and
  blocking checkout on email delivery would stop paying members. Unverified
  users receive `403 email_unverified` from those mail-sending APIs.
- **Session revocation**: every user row has a `sessionVersion`. Password resets
  increment it; `getSessionUser()` compares the JWT value with the database and
  rejects stale sessions.
- **No account enumeration**: login failures use a dummy Argon2 hash to equalize
  timing and return a generic error. Forgot-password always reports the same
  response.
- **Google OAuth** is optional and only enabled when both client ID and secret
  are configured. OAuth-verified emails are marked verified server-side.
- Cookie flags: `httpOnly`, `sameSite=lax`, `secure` in production, path `/`.
- Auth pages and API callbacks are rate limited by IP and by account identifier.

### Authorization and entitlement

- `lib/entitlement.ts` is pure and is the **only** place premium rules live.
  Every page and API calls it with the subscription row loaded from the database.
- `lib/guards.ts` centralizes page and API checks. API failures return
  consistent `401` / `403` JSON with `Cache-Control: no-store`.
- **VIP filtering happens in SQL/server code**, not in the client. Free users do
  not receive VIP rows in list or calendar payloads, and VIP detail responses
  omit description, venue, RSVP, and calendar links.
- Admin routes require `role === 'ADMIN'` in both middleware and server guards.
- Stripe Price IDs are server-only. Clients submit `monthly` / `annual`; the
  server maps that to a configured Price ID.
- Development billing simulation (`ENABLE_DEV_BILLING`) is hard-disabled in
  production and returns `404` when off.

### Billing webhooks

- Raw request body is verified with `stripe.webhooks.constructEvent` and
  `STRIPE_WEBHOOK_SECRET`. Invalid signatures return `400`.
- `WebhookEvent` enforces idempotency: an event ID is claimed before any
  mutation. Duplicates are acknowledged without side effects. Failed processing
  releases the claim so Stripe retries can recover.
- Subscription state is read from Stripe's authoritative subscription object,
  never from request query/body fields.
- Handled events: checkout completed, subscription created/updated/deleted,
  invoice succeeded/failed. Unhandled event types are recorded as ignored.
- Billing state changes and account actions are written to the audit log.

### Manual UPI payments

- UPI is an optional, one-time payment path. Payments settle directly to the
  configured `UPI_ID`; the app never receives or stores payment credentials.
- The member submits a self-reported UTR. Submitting alone grants **no access** —
  only an admin approval at `/admin/payments` writes the subscription row.
- Approval runs in a transaction and claims the row with
  `updateMany({ status: 'PENDING' })`, so concurrent approvals cannot double-grant
  membership. UTRs are unique at the database level to prevent reuse.
- Only admins can approve or reject. Both actions require a same-origin
  `Origin` header, are rate-limited per admin and per hashed IP, audited, and
  validated (rejection reason required).
- **An admin cannot approve their own payment.** The check runs in the pure
  `checkManualApproval` rule and again inside the approval transaction.
- The persisted plan/duration pair is re-validated before approval. PostgreSQL
  CHECK constraints (`ManualPayment_duration_matches_plan`,
  `ManualPayment_amount_positive`) independently reject mismatched durations or
  non-positive amounts, so a tampered row cannot grant an oversized period.
- Submitting a payment does not require email verification; the admin review is
  the control that prevents access changes. UTRs are normalized
  (trimmed, uppercased), validated as 8–30 alphanumerics, and unique at the
  database level. A CHECK constraint (`ManualPayment_utr_normalized`) enforces
  the canonical uppercase format so case variants cannot bypass uniqueness.
  Audit entries store only the last four UTR characters.
- A UTR collision with another member's submission returns a generic error, so
  the endpoint cannot be used to confirm that a particular reference exists.
- The admin must verify the UTR against the bank/UPI statement. This is a manual
  trust boundary by design; it is not suitable for unattended, high-volume sales.
- `UPI_ID` is validated as `local@bank` at startup, and `UPI_QR_IMAGE_PATH` must
  be a same-origin absolute path (`//host`, schemes, and `..` are rejected), so
  configuration cannot turn the QR slot into an external image source.

### Location and external event feeds

- **Geolocation is opt-in.** The browser permission is requested only after the
  visitor clicks “Use my location”. Coordinates are rounded to roughly 110 m
  before they enter the search URL, sent to the server for that search, used to
  build a bounding box and compute haversine distances, and are never written to
  the database, audit log, or application logs.
- Query coordinates are validated (`lat` −90…90, `lng` −180…180, both or
  neither) and the radius is clamped to 1–100 miles server-side, so a crafted URL
  cannot trigger unbounded scans.
- External ingestion is **admin-only**. Create/toggle/delete/sync actions require
  an admin role, a same-origin request, rate limiting, and are audited. Source
  configuration is validated with Zod on both creation and sync.
- **SSRF protection for ICS feeds**: HTTPS only, no embedded credentials, default
  port only, no redirects, private/link-local/loopback/metadata addresses and
  single-label hostnames rejected, and the host must appear in
  `ICS_ALLOWED_HOSTS`. Responses are capped at 2 MB (ICS) / 8 MB (JSON) with a
  20-second timeout.
- **Untrusted feed content** is sanitized: HTML and `script`/`style` blocks are
  stripped, text lengths are capped, links must be absolute `http(s)`, and images
  must be HTTPS from a known CDN allowlist that is also enforced in the CSP and
  `next/image` configuration. Imported events are always public, never VIP.
- Sync runs are recorded in `IngestRun` with counts and a truncated error message;
  API keys are read from the environment and never included in URLs echoed to the
  UI or logs.

### Input validation and CSRF

- **Zod** schemas validate auth, account, admin, RSVP, reminder, saved-event,
  billing, and offline-sync inputs.
- Cookie-authenticated custom APIs call `assertSameOrigin()`. In production, a
  missing or mismatched `Origin` is rejected with `403 csrf_failed`. The allowed
  origin comes only from `NEXT_PUBLIC_APP_URL`; the request Host is never trusted.
- Next.js Server Actions have built-in Origin checks; payment Server Actions call
  `assertSameOriginAction()` as defense-in-depth. Auth.js validates its own
  endpoints. Request bodies are size-limited to 512 KB.
- Production environment validation requires HTTPS app URLs and rejects
  development placeholder secrets (`AUTH_SECRET`, `RATE_LIMIT_SALT`).
- Event slugs are normalized and looked up server-side; IDs are never trusted
  from the client for ownership decisions.

### Rate limiting

- Implemented in PostgreSQL with an atomic upsert (`RateLimit` table), fail-closed
  if the limiter cannot be reached. No additional service is required.
- Identity keys (IPs, emails) are hashed with `RATE_LIMIT_SALT` before storage,
  so raw identifiers are not persisted.
- Reserved Upstash env fields exist for a future distributed limiter; they are
  not required by the current implementation.

### Headers and browser hardening

- Nonce-based **Content-Security-Policy** in production
  (`script-src 'self' 'nonce-…' 'strict-dynamic'`); framework scripts receive the
  nonce. Development relaxes `unsafe-eval`/`unsafe-inline` for HMR only.
- `Strict-Transport-Security` (2 years, includeSubDomains, preload),
  `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy: strict-origin-when-cross-origin`, restrictive
  `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin`.
- `frame-ancestors 'none'`, `base-uri 'self'`, `object-src 'none'`.
- Private routes return `X-Robots-Tag: noindex, nofollow`.
- Auth/admin redirects use the configured canonical origin rather than the
  request Host, preventing Host-header open redirects.

### Privacy and GDPR

- `GET /api/account/export` returns the signed-in user's data as JSON
  (`Cache-Control: no-store`).
- Account deletion requires explicit confirmation, removes the user and cascaded
  records, increments session version, and writes an audit entry.
- Token values (verification, password reset) are stored hashed and expire.
- Logs redact passwords, secrets, tokens, cookies, authorization headers, and
  payment-card fields. Sensitive values are never echoed in errors.

### Audit logging

`AuditLog` records authentication outcomes, billing changes, admin mutations,
account export/deletion, and development billing simulations. Entries include
actor, action, target, IP, user agent, and redacted metadata.

---

## Secure deployment checklist

- [ ] Use a unique, high-entropy `AUTH_SECRET` and `RATE_LIMIT_SALT`.
- [ ] Set `NODE_ENV=production`; serve only over HTTPS.
- [ ] Set `ENABLE_DEV_BILLING=false` (or omit it).
- [ ] Configure Stripe live keys and `STRIPE_WEBHOOK_SECRET`; restrict the
      webhook endpoint to Stripe's expected events. Alternatively, set `UPI_ID`
      (and optionally `UPI_PAYEE_NAME`) for UPI-only payments.
- [ ] Keep the UPI ID under 2FA and review `/admin/payments` promptly; approval is
      the only thing that grants access.
- [ ] Use a separate admin account for reviews. Self-approval is blocked in code,
      but separation of duties is stronger.
- [ ] Confirm `prisma migrate deploy` applied the manual-payment CHECK
      constraints before accepting live payments.
- [ ] Set `CRON_SECRET` and require `Authorization: Bearer …` for the reminder and
      ingestion crons.
- [ ] Only allowlist feed hosts you trust in `ICS_ALLOWED_HOSTS`, and set only
      the ingestion API keys for connectors you actually use.
- [ ] Confirm imported images load through the configured CSP/`next/image`
      allowlist; review `/admin/sources` sync errors after enabling a source.
- [ ] Remove or rotate all seeded demo accounts and passwords.
- [ ] Verify the Resend sending domain and SPF/DKIM/DMARC.
- [ ] Enable PostgreSQL backups, connection limits, and least-privilege roles.
- [ ] Monitor `401`/`403` spikes, webhook failures, and rate-limit rejections.
- [ ] Keep Next.js, Prisma, Auth.js, Stripe SDK, and Argon2 dependencies patched.
- [ ] Run `npm audit` and review advisories before each release.

---

## Known limitations

- The in-repository rate limiter is Postgres-backed. For very high traffic,
  deploy a distributed limiter (the Upstash env fields are reserved for this).
- Development-only billing simulation exists solely for demos and is compiled
  out of production behavior via `isDevBillingEnabled()`.
- Email delivery falls back to server logs when `RESEND_API_KEY` is absent; this
  is intended for development only.
- The app does not process or store card data. Card collection is hosted by
  Stripe Checkout and the Stripe Billing Portal.
- Manual UPI payments are verified by a human against the bank/UPI statement. A
  fraudulent UTR is rejected, but approval is ultimately an admin decision. This
  path is one-time (30 or 365 days) rather than auto-renewing.
- Ingestion depends on third-party APIs and feed availability. Failed syncs are
  recorded and surfaced to admins but do not retry automatically beyond the next
  scheduled run. Ingested events reflect the provider's data and are attributed
  with a link back to the source.

### Dependency advisories

`npm audit` may report advisories that require a major-version upgrade. As of the
initial release:

- **PostCSS** is pulled in by Next.js 15 build tooling. The advisory concerns
  processing attacker-controlled CSS/source maps; this project's CSS is
  repository-authored. Revisit when upgrading to Next.js 16.
- **Zod 3.x** has an advisory for memory exhaustion on oversized constrained
  collections. All request bodies are capped at 512 KB and schemas are bounded;
  migrate to Zod 4 when the ecosystem upgrade is scheduled.
- **Prisma CLI transitive packages** (`deepmerge-ts`, `effect`) are used for
  schema tooling, not in the request-serving runtime path.

Run `npm audit` before each release and upgrade when a non-breaking fix is
available.

