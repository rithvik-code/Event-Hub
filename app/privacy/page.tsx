import type { Metadata } from 'next';
import { LegalList, LegalSection, LegalShell } from '@/components/legal-shell';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'How Local-Event Hub collects, uses, stores, and deletes your data.',
};

export default function PrivacyPage() {
  return (
    <LegalShell
      eyebrow="Privacy"
      title="Privacy Policy"
      updated="December 6, 2026"
      intro="We keep this short because we collect very little. Browsing is free and does not require an account. An account is only needed for preferences, RSVPs, reminders, and billing."
    >
      <LegalSection title="What we collect">
        <p>Depending on how you use the service, we may store:</p>
        <LegalList
          items={[
            'Account details: name, email address, hashed password (Argon2id), and email verification time.',
            'Activity: RSVPs, waitlist status, reminders, saved events, and preference toggles.',
            'Billing status: Stripe customer and subscription identifiers, plan, status, and period end. We never receive or store full card numbers.',
            'Security logs: hashed IP addresses, user agent strings, authentication events, and administrative audit entries.',
            'Optional Google profile data if you choose Google sign-in (name, email, profile image).',
          ]}
        />
        <p>
          We do not run advertising trackers, sell personal data, or use third-party analytics that
          build cross-site profiles.
        </p>
      </LegalSection>

      <LegalSection title="Why we use it">
        <LegalList
          items={[
            'To authenticate you and keep your session secure.',
            'To show your RSVPs, reminders, saved events, and premium entitlement.',
            'To send transactional emails you request: verification, password resets, and reminders.',
            'To process subscription payments and respond to billing events through Stripe.',
            'To prevent abuse, rate-limit authentication, and investigate security incidents.',
          ]}
        />
      </LegalSection>

      <LegalSection title="Cookies and local storage">
        <p>
          We use a small number of essential cookies: an HttpOnly session cookie, a CSRF/auth cookie,
          and a theme preference. Optional analytics are off by default and can be declined in the
          cookie banner. Offline data is stored in your browser only when you explicitly sync it.
        </p>
      </LegalSection>

      <LegalSection title="Processors">
        <p>
          We rely on service providers to run the product. They process data on our instructions:
          Vercel (hosting), Neon or your configured PostgreSQL provider (database), Stripe
          (payments), Resend (transactional email), and optionally Google (OAuth). Each provider has
          its own security and retention commitments.
        </p>
      </LegalSection>

      <LegalSection title="Retention and deletion">
        <p>
          Account data is retained while your account exists. You can export a machine-readable copy
          from account settings at any time. Deleting your account removes your profile, RSVPs,
          reminders, saved events, and provider link, and cancels an active subscription first.
          Security and billing audit records may be retained for a limited period where required for
          fraud prevention, dispute resolution, or legal obligations.
        </p>
      </LegalSection>

      <LegalSection title="Your rights">
        <LegalList
          items={[
            'Access and portability: export your data from Account settings.',
            'Correction: update your name and preferences in Account settings.',
            'Deletion: delete your account from Account settings.',
            'Objection or restriction: email privacy@localhub.dev and we will review the request.',
          ]}
        />
        <p>
          If you are in the EEA or UK, you may also lodge a complaint with your local supervisory
          authority. We respond to verified requests within the time required by applicable law.
        </p>
      </LegalSection>

      <LegalSection title="Children">
        <p>
          The service is not directed to children under 13. If you believe a child created an
          account, contact us and we will remove it.
        </p>
      </LegalSection>

      <LegalSection title="Changes">
        <p>
          If we make a material change, we will update this page and, where appropriate, notify
          account holders by email. Continued use after the effective date means you accept the
          updated policy.
        </p>
      </LegalSection>
    </LegalShell>
  );
}
