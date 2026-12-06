import type { Metadata } from 'next';
import { LegalList, LegalSection, LegalShell } from '@/components/legal-shell';

export const metadata: Metadata = {
  title: 'Terms of Service',
  description: 'The terms that govern your use of Local-Event Hub and Premium memberships.',
};

export default function TermsPage() {
  return (
    <LegalShell
      eyebrow="Terms"
      title="Terms of Service"
      updated="December 6, 2026"
      intro="These terms cover browsing, accounts, and Premium memberships. By using Local-Event Hub you agree to them. If you do not agree, do not use the service."
    >
      <LegalSection title="The service">
        <p>
          Local-Event Hub is a community calendar. Browsing public events is free and does not
          require an account. Accounts add preferences, saved events, and (with Premium) RSVPs,
          reminders, VIP events, and offline sync.
        </p>
        <p>
          Event details are provided by organizers and venues. We aim for accuracy but do not
          guarantee that an event will occur as listed. Always confirm with the organizer before
          traveling.
        </p>
      </LegalSection>

      <LegalSection title="Accounts">
        <LegalList
          items={[
            'Provide accurate information and keep your password secure.',
            'You are responsible for activity under your account.',
            'Do not share accounts or use the service to harass, spam, scrape, or break the law.',
            'We may suspend or remove accounts that abuse the service or endanger other members.',
          ]}
        />
      </LegalSection>

      <LegalSection title="Premium membership">
        <LegalList
          items={[
            'Premium is $7 per month or $60 per year, with a 7-day free trial where offered.',
            'Payments are processed by Stripe. By starting a membership you authorize recurring charges until you cancel.',
            'Canceling stops future charges. Premium remains active until the end of the current billing period.',
            'If a payment fails, we may keep access for a short grace period while retrying. After that, the account returns to the free plan.',
            'Taxes may apply based on your location and are shown at checkout where required.',
          ]}
        />
      </LegalSection>

      <LegalSection title="Refunds">
        <p>
          Except where required by law, payments are non-refundable. If you believe you were charged
          in error, contact us within 14 days and we will investigate. You can cancel anytime in the
          Stripe billing portal.
        </p>
      </LegalSection>

      <LegalSection title="Acceptable use">
        <LegalList
          items={[
            'Do not attempt to access premium content or another member’s data by bypassing the UI, APIs, or access controls.',
            'Do not scrape, reverse engineer, or overload the service.',
            'Do not upload malicious code or use the service to distribute spam.',
            'Respect venues, organizers, and other attendees at in-person events.',
          ]}
        />
      </LegalSection>

      <LegalSection title="Content and intellectual property">
        <p>
          The site design, software, and original copy are owned by Local-Event Hub or its licensors.
          Event descriptions and images remain the property of their respective organizers. You may
          not reuse the service’s content at scale without permission.
        </p>
      </LegalSection>

      <LegalSection title="Disclaimers and liability">
        <p>
          The service is provided “as is” without warranties of any kind. To the maximum extent
          permitted by law, Local-Event Hub is not liable for indirect, incidental, or consequential
          damages, or for the acts of event organizers and venues. Our total liability for a claim
          is limited to the amount you paid us in the twelve months before the claim.
        </p>
      </LegalSection>

      <LegalSection title="Termination and changes">
        <p>
          You may delete your account at any time. We may suspend or terminate access for violations
          of these terms. We may update the service or these terms; material changes will be posted
          here with a new effective date.
        </p>
      </LegalSection>

      <LegalSection title="Governing law">
        <p>
          These terms are governed by the laws of the State of Oregon, without regard to conflict of
          law rules. Disputes will be handled in the state or federal courts located in Multnomah
          County, Oregon, unless applicable law requires otherwise.
        </p>
      </LegalSection>
    </LegalShell>
  );
}
