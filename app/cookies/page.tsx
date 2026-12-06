import type { Metadata } from 'next';
import { LegalList, LegalSection, LegalShell } from '@/components/legal-shell';

export const metadata: Metadata = {
  title: 'Cookie Policy',
  description: 'The cookies and local storage Local-Event Hub uses, and how to control them.',
};

export default function CookiesPage() {
  return (
    <LegalShell
      eyebrow="Cookies"
      title="Cookie Policy"
      updated="December 6, 2026"
      intro="We use the smallest set of cookies that keeps you signed in and the site working. No advertising cookies, no cross-site tracking."
    >
      <LegalSection title="Essential cookies">
        <LegalList
          items={[
            'authjs.session-token (or __Secure-authjs.session-token in production): keeps you signed in. HttpOnly, SameSite=Lax, Secure in production.',
            'Auth.js CSRF token: protects sign-in and sign-out requests.',
            'next-themes preference: remembers light, dark, or system appearance. Stored in local storage.',
            'localhub:cookie-consent: remembers your banner choice. Stored in local storage.',
            'localhub:saved-events: stores events you bookmark on this device before upgrading.',
            'localhub:offline-schedule: stores a premium offline snapshot only when you explicitly sync.',
          ]}
        />
      </LegalSection>

      <LegalSection title="Optional analytics">
        <p>
          Product analytics are disabled by default. If enabled in a future release, they will only
          load after you choose “Accept all,” and they will not be used to build advertising
          profiles. Declining analytics does not limit any feature.
        </p>
      </LegalSection>

      <LegalSection title="Third-party services">
        <p>
          Stripe Checkout and the Stripe billing portal may set cookies on their own domains during
          payment. Their use is governed by Stripe’s privacy policy. Embedded images from Unsplash
          may receive standard request data such as your IP address.
        </p>
      </LegalSection>

      <LegalSection title="Managing cookies">
        <p>
          You can clear or block cookies in your browser settings. Blocking essential cookies will
          sign you out and may prevent RSVPs and billing. You can clear offline data from the offline
          sync page, and clear local preferences by clearing site data.
        </p>
        <p>
          To change your analytics choice, clear the <code>localhub:cookie-consent</code> local
          storage key and reload the page.
        </p>
      </LegalSection>
    </LegalShell>
  );
}
