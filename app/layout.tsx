import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { Providers } from '@/components/providers';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { SiteBanners } from '@/components/site-banners';
import { UpgradeStickyCta } from '@/components/upgrade-sticky-cta';
import { CookieConsent } from '@/components/cookie-consent';
import { getViewer } from '@/lib/guards';
import { getCitySummaries, getViewerLocation } from '@/lib/location-server';
import { isDevBillingEnabled } from '@/lib/env';
import { absoluteUrl } from '@/lib/utils';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL(absoluteUrl('/')),
  title: {
    default: 'Local-Event Hub — Find your next local thing',
    template: '%s · Local-Event Hub',
  },
  description:
    'Discover community events, workshops, and meetups near you — free to browse. Premium unlocks RSVPs, reminders, VIP events, and offline sync.',
  keywords: ['local events', 'events near me', 'community calendar', 'meetups', 'workshops'],
  applicationName: 'Local-Event Hub',
  authors: [{ name: 'Local-Event Hub' }],
  openGraph: {
    type: 'website',
    title: 'Local-Event Hub — Find your next local thing',
    description:
      'A free community calendar for music, tech, wellness, food, arts, and neighborhood events.',
    siteName: 'Local-Event Hub',
    locale: 'en_US',
    images: [{ url: '/og.png', width: 1200, height: 630, alt: 'Local-Event Hub' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Local-Event Hub',
    description: 'Find your next local thing. Browse free, RSVP with Premium.',
  },
  robots: { index: true, follow: true },
  icons: {
    icon: '/icons/icon.svg',
    apple: '/icons/icon.svg',
  },
  manifest: '/manifest.webmanifest',
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f8f6f1' },
    { media: '(prefers-color-scheme: dark)', color: '#0d1417' },
  ],
};

export const dynamic = 'force-dynamic';

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { user, entitlement } = await getViewer();
  const [location, cities] = await Promise.all([getViewerLocation(), getCitySummaries()]);
  const devBilling = isDevBillingEnabled();

  return (
    <html lang="en" suppressHydrationWarning className={inter.variable}>
      <body className="min-h-dvh font-sans">
        <Providers>
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
          >
            Skip to content
          </a>
          <SiteHeader
            user={
              user
                ? {
                    id: user.id,
                    name: user.name,
                    email: user.email,
                    image: user.image,
                    role: user.role,
                  }
                : null
            }
            isPremium={Boolean(entitlement?.isPremium)}
            location={location}
            cities={cities}
          />
          <SiteBanners user={user} entitlement={entitlement} />
          <main id="main-content" className="min-h-[60vh]">
            {children}
          </main>
          <SiteFooter />
          <UpgradeStickyCta
            isAuthenticated={Boolean(user)}
            isPremium={Boolean(entitlement?.isPremium)}
            devBilling={devBilling}
          />
          <CookieConsent />
        </Providers>
      </body>
    </html>
  );
}
