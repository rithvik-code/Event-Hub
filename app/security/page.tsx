import type { Metadata } from 'next';
import { LegalList, LegalSection, LegalShell } from '@/components/legal-shell';

export const metadata: Metadata = {
  title: 'Security',
  description: 'How Local-Event Hub protects accounts, payments, and premium access.',
};

export default function SecurityPage() {
  return (
    <LegalShell
      eyebrow="Security"
      title="Security at Local-Event Hub"
      updated="December 6, 2026"
      intro="Security is part of the product, not a page we add at the end. Here is what we do and how to report a concern."
    >
      <LegalSection title="Accounts and sessions">
        <LegalList
          items={[
            'Passwords are hashed with Argon2id and never stored or logged in plain text.',
            'Sessions are HttpOnly, SameSite=Lax, and Secure in production. JWTs carry a session version that is checked against the database on every request.',
            'Changing or resetting a password revokes older sessions by incrementing the session version.',
            'Login, signup, password reset, and resend endpoints are rate-limited with hashed identifiers. The limiter fails closed.',
            'Email verification is required before RSVPs and billing.',
          ]}
        />
      </LegalSection>

      <LegalSection title="Premium access">
        <LegalList
          items={[
            'One pure entitlement function is the single source of truth for premium access.',
            'Every premium page, API route, and server action re-checks the entitlement against the database. Hiding a button is never the control.',
            'VIP events are filtered out of free browse, search, and calendar queries on the server. Free detail APIs return 403 without descriptions, venues, or attendee data.',
            'Active and trialing subscriptions require an unexpired period. Past-due subscriptions get a three-day grace window. Canceled subscriptions keep access until period end.',
          ]}
        />
      </LegalSection>

      <LegalSection title="Payments">
        <LegalList
          items={[
            'Card data is handled entirely by Stripe. It never touches our servers.',
            'Stripe webhooks are verified with the raw request body and the signing secret.',
            'Every webhook event ID is recorded before processing, making delivery idempotent. Failed events are left open for Stripe to retry.',
            'Entitlement changes are driven by signed webhooks, not browser callbacks.',
          ]}
        />
      </LegalSection>

      <LegalSection title="Application defenses">
        <LegalList
          items={[
            'A nonce-based Content Security Policy, HSTS, frame denial, nosniff, and a strict referrer policy.',
            'Same-origin checks on custom cookie-authenticated mutation endpoints.',
            'Zod validation on every input boundary, including search filters and admin event forms.',
            'No user enumeration: signup, password reset, and resend flows return neutral responses.',
            'Audit logs for authentication, billing, admin, RSVP, reminder, export, and deletion events.',
            'GDPR-style export and deletion flows with subscription cancellation before account removal.',
          ]}
        />
      </LegalSection>

      <LegalSection title="Reporting a vulnerability">
        <p>
          Please email{' '}
          <a href="mailto:security@localhub.dev" className="font-medium text-primary underline underline-offset-2">
            security@localhub.dev
          </a>{' '}
          with steps to reproduce and the impact. Do not open a public issue, access other users’
          data, or run disruptive tests. We will acknowledge receipt, investigate, and coordinate
          disclosure. We do not offer a bounty at this time, but we are grateful for responsible
          reports.
        </p>
      </LegalSection>

      <LegalSection title="Scope and limitations">
        <p>
          This is a demonstration application built to production standards. Third-party providers
          (Vercel, Neon, Stripe, Resend, Google) maintain their own security programs. No system is
          perfectly secure; use a unique password and keep your email account protected.
        </p>
      </LegalSection>
    </LegalShell>
  );
}
