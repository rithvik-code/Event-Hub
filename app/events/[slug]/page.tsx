import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import {
  ArrowLeft,
  CalendarDays,
  CalendarPlus,
  Clock3,
  Download,
  ExternalLink,
  Lock,
  MapPin,
  Navigation,
  Star,
  Ticket,
  Users,
  Bell,
  Check,
} from 'lucide-react';
import { EventCard } from '@/components/event-card';
import { LockedFeature } from '@/components/locked-feature';
import { RsvpButton } from '@/components/rsvp-button';
import { SaveButton } from '@/components/save-button';
import { VipBadge } from '@/components/subscription-badge';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { getEventDetail, getRelatedEvents } from '@/lib/events';
import { getViewer } from '@/lib/guards';
import { isDevBillingEnabled } from '@/lib/env';
import { formatInr, getUpiPlan, isUpiConfigured } from '@/lib/payments/upi';
import {
  formatEventDateLong,
  formatEventDateTime,
  formatEventTime,
} from '@/lib/format';
import { cn } from '@/lib/utils';

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const { entitlement } = await getViewer();
  const detail = await getEventDetail(slug, { premium: Boolean(entitlement?.isPremium) });
  if (!detail) return { title: 'Event not found', robots: { index: false } };
  if (detail.locked) {
    return {
      title: detail.event.title,
      description: 'This is a members-only VIP event. Unlock with Local-Event Hub Premium.',
      robots: { index: false, follow: false },
    };
  }
  return {
    title: detail.event.title,
    description: detail.event.summary,
    alternates: { canonical: `/events/${detail.event.slug}` },
    openGraph: {
      title: detail.event.title,
      description: detail.event.summary,
      images: detail.event.heroImageUrl ? [{ url: detail.event.heroImageUrl }] : undefined,
    },
    robots: detail.event.isVip ? { index: false, follow: false } : { index: true, follow: true },
  };
}

export default async function EventDetailPage({ params }: { params: Params }) {
  const { slug } = await params;
  const { user, entitlement } = await getViewer();
  const isPremium = Boolean(entitlement?.isPremium);
  const detail = await getEventDetail(slug, { premium: isPremium, userId: user?.id });

  if (!detail) notFound();

  const devBilling = isDevBillingEnabled();
  const nextPath = `/events/${slug}`;
  const monthlyPriceLabel = isUpiConfigured()
    ? `${formatInr(getUpiPlan('monthly').amountInr)}/month`
    : null;

  if (detail.locked) {
    return (
      <div className="container-page py-10 sm:py-12">
        <Link
          href="/events"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> Back to events
        </Link>

        <div className="mt-6 grid gap-6 lg:grid-cols-[1.5fr_1fr]">
          <div className="overflow-hidden rounded-3xl border bg-card shadow-soft">
            <div className="relative aspect-[16/9]">
              {detail.event.heroImageUrl ? (
                <Image
                  src={detail.event.heroImageUrl}
                  alt=""
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 60vw"
                  className="object-cover blur-[2px]"
                />
              ) : (
                <div
                  className="size-full"
                  style={{ background: `linear-gradient(135deg, ${detail.event.category.color}55, #111827)` }}
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-black/10" />
              <div className="absolute left-5 top-5 flex gap-2">
                <span className="rounded-full bg-vip px-3 py-1 text-xs font-semibold text-vip-foreground">
                  VIP
                </span>
                <span className="rounded-full bg-black/40 px-3 py-1 text-xs font-medium text-white backdrop-blur">
                  {detail.event.category.name}
                </span>
              </div>
              <div className="absolute inset-x-5 bottom-5 text-white">
                <p className="text-sm text-white/75">
                  {formatEventDateLong(detail.event.startAt, detail.event.timezone)}
                </p>
                <h1 className="mt-1 text-balance text-2xl sm:text-4xl">{detail.event.title}</h1>
                <p className="mt-2 text-sm text-white/80">{detail.event.summary}</p>
              </div>
            </div>
            <div className="p-6">
              <div className="flex flex-wrap gap-3 text-sm text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Clock3 className="size-4" />
                  {formatEventTime(detail.event.startAt, detail.event.endAt, detail.event.timezone)}
                </span>
                <span className="flex items-center gap-1.5">
                  <Star className="size-4 text-vip" /> Members-only event
                </span>
              </div>
              <p className="mt-4 text-sm leading-6 text-muted-foreground">
                The full description, venue details, and RSVP are available to Premium members. VIP
                content is never included in the free page payload.
              </p>
            </div>
          </div>

          <div>
            <LockedFeature
              title="This one is for members"
              description="Unlock VIP events, RSVP, reminders, and your personal schedule."
              feature="vip"
              isAuthenticated={Boolean(user)}
              devBilling={devBilling}
              height="min-h-[360px]"
            />
          </div>
        </div>
      </div>
    );
  }

  const event = detail.event;
  const viewer = detail.viewer;
  const full = event.capacity !== null && event.goingCount >= event.capacity;
  // Feeds without a description fall back to the title; don't print it twice.
  const hasSummary = Boolean(event.summary?.trim()) && event.summary.trim() !== event.title.trim();
  const hasDescription =
    Boolean(event.description?.trim()) && event.description.trim() !== event.title.trim();
  const related = await getRelatedEvents(isPremium, {
    categoryId: event.categoryId,
    excludeId: event.id,
    limit: 3,
  });

  const nonce = (await headers()).get('x-nonce') ?? undefined;
  const jsonLd = !event.isVip
    ? {
        '@context': 'https://schema.org',
        '@type': 'Event',
        name: event.title,
        startDate: event.startAt,
        endDate: event.endAt,
        eventStatus: 'https://schema.org/EventScheduled',
        eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
        description: event.summary,
        image: event.heroImageUrl ?? undefined,
        location: {
          '@type': 'Place',
          name: event.venue.name,
          address: {
            '@type': 'PostalAddress',
            streetAddress: event.venueDetail.addressLine,
            addressLocality: event.venue.city,
            addressRegion: event.venue.region,
            postalCode: event.venueDetail.postalCode,
          },
        },
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
          availability: full ? 'https://schema.org/Waitlist' : 'https://schema.org/InStock',
          url: `/events/${event.slug}`,
        },
      }
    : null;

  return (
    <div className="container-page py-8 sm:py-10">
      {jsonLd ? (
        <script
          type="application/ld+json"
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
        />
      ) : null}

      <nav aria-label="Breadcrumb" className="mb-4 text-sm">
        <ol className="flex flex-wrap items-center gap-1.5 text-muted-foreground">
          <li>
            <Link href="/" className="hover:text-foreground">
              Home
            </Link>
          </li>
          <li aria-hidden>/</li>
          <li>
            <Link href="/events" className="hover:text-foreground">
              Events
            </Link>
          </li>
          <li aria-hidden>/</li>
          <li>
            <Link href={`/events?category=${event.category.slug}`} className="hover:text-foreground">
              {event.category.name}
            </Link>
          </li>
          <li aria-hidden>/</li>
          <li className="max-w-[16rem] truncate text-foreground" aria-current="page">
            {event.title}
          </li>
        </ol>
      </nav>

      <div className="overflow-hidden rounded-3xl border bg-card shadow-soft">
        <div className="relative aspect-[16/9] max-h-[460px] sm:aspect-[21/9]">
          {event.heroImageUrl ? (
            <Image
              src={event.heroImageUrl}
              alt=""
              fill
              priority
              sizes="100vw"
              className="object-cover"
            />
          ) : (
            <div
              className="size-full"
              style={{ background: `linear-gradient(135deg, ${event.category.color}55, ${event.category.color}cc)` }}
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
          <div className="absolute left-4 top-4 flex gap-2 sm:left-6 sm:top-6">
            <span className="rounded-full bg-black/45 px-3 py-1 text-xs font-medium text-white backdrop-blur">
              {event.category.name}
            </span>
            {event.isVip ? <VipBadge /> : null}
          </div>
          <div className="absolute right-4 top-4 sm:right-6 sm:top-6">
            <SaveButton eventId={event.id} isPremium={isPremium} />
          </div>
          <div className="absolute inset-x-4 bottom-4 text-white sm:inset-x-6 sm:bottom-6">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/80">
              <span className="flex items-center gap-1.5">
                <CalendarDays className="size-4" />
                {formatEventDateLong(event.startAt, event.timezone)}
              </span>
              <span className="flex items-center gap-1.5">
                <Clock3 className="size-4" />
                {formatEventTime(event.startAt, event.endAt, event.timezone)}
              </span>
            </div>
            <h1 className="mt-2 max-w-3xl text-balance text-2xl leading-tight sm:text-4xl">
              {event.title}
            </h1>
            {hasSummary ? (
              <p className="mt-2 max-w-2xl text-pretty text-sm leading-6 text-white/85 sm:text-base">
                {event.summary}
              </p>
            ) : null}
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-8 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-8">
          <section aria-labelledby="about-heading">
            <h2 id="about-heading" className="text-xl">
              About this event
            </h2>
            {hasDescription ? (
              <div className="prose-event mt-3">{event.description}</div>
            ) : (
              <div className="mt-3 rounded-xl border bg-secondary/40 p-4 text-sm leading-6 text-muted-foreground">
                <p>
                  This listing came from a public calendar, and the organizer did not include a full
                  description. The date, venue, and category on this page are taken from the listing
                  itself.
                </p>
                {event.sourceUrl ? (
                  <a
                    href={event.sourceUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="mt-3 inline-flex items-center gap-1.5 font-medium text-primary hover:underline"
                  >
                    <ExternalLink className="size-3.5" /> Open the original listing for the agenda and
                    registration
                  </a>
                ) : null}
              </div>
            )}
            {event.sourceName ? (
              <p className="mt-3 text-xs text-muted-foreground">
                Listing source:{' '}
                {event.sourceUrl ? (
                  <a
                    href={event.sourceUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="font-medium text-primary hover:underline"
                  >
                    {event.sourceName}
                  </a>
                ) : (
                  event.sourceName
                )}
                {event.lastVerifiedAt
                  ? ` · last checked ${formatEventDateTime(event.lastVerifiedAt, event.timezone)}`
                  : ''}
                . Always confirm details with the organizer.
              </p>
            ) : (
              <p className="mt-3 text-xs text-muted-foreground">
                Manually listed — this event has no automated source to re-check. Always confirm
                details with the organizer.
              </p>
            )}
          </section>

          <section aria-labelledby="venue-heading" className="rounded-2xl border bg-card p-5 shadow-soft">
            <h2 id="venue-heading" className="text-lg">
              Venue
            </h2>
            <div className="mt-3 flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                <MapPin className="size-5" />
              </span>
              <div>
                <p className="font-medium">{event.venue.name}</p>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {event.venueDetail.addressLine}, {event.venue.city}, {event.venue.region}{' '}
                  {event.venueDetail.postalCode}
                </p>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                    `${event.venue.name} ${event.venueDetail.addressLine} ${event.venue.city} ${event.venue.region}`,
                  )}`}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                >
                  <Navigation className="size-3.5" /> Open directions
                </a>
              </div>
            </div>
          </section>

          {related.length > 0 ? (
            <section aria-labelledby="related-heading">
              <div className="flex items-center justify-between">
                <h2 id="related-heading" className="text-xl">
                  More like this
                </h2>
                <Link
                  href={`/events?category=${event.category.slug}`}
                  className="text-sm font-medium text-primary hover:underline"
                >
                  See all
                </Link>
              </div>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {related.map((item) => (
                  <EventCard
                    key={item.id}
                    event={item}
                    isPremium={isPremium}
                    isAuthenticated={Boolean(user)}
                    isVerified={Boolean(user?.emailVerifiedAt)}
                    devBilling={devBilling}
                  />
                ))}
              </div>
            </section>
          ) : null}
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-2xl border bg-card p-5 shadow-lift">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  {event.isVip ? 'VIP event' : 'Community event'}
                </p>
                <p className="mt-1 text-lg font-semibold">
                  {formatEventDateTime(event.startAt, event.timezone)}
                </p>
              </div>
              {event.isVip ? <VipBadge /> : <Badge variant="success">Free</Badge>}
            </div>

            <div className="mt-4 space-y-2.5 border-y py-4 text-sm">
              <p className="flex items-start gap-2 text-muted-foreground">
                <MapPin className="mt-0.5 size-4 shrink-0" />
                <span>
                  {event.venue.name}
                  <br />
                  {event.venue.city}, {event.venue.region}
                </span>
              </p>
              <p className="flex items-center gap-2 text-muted-foreground">
                <Users className="size-4 shrink-0" />
                {event.capacity
                  ? `${event.goingCount} of ${event.capacity} spots claimed`
                  : `${event.goingCount} neighbors going`}
              </p>
              <p className="flex items-center gap-2 text-muted-foreground">
                <Ticket className="size-4 shrink-0" />
                {event.capacity && full ? 'Full — waitlist open' : 'No ticket needed'}
              </p>
            </div>

            {event.capacity ? (
              <div className="mt-4">
                <div className="h-2 overflow-hidden rounded-full bg-secondary" role="presentation">
                  <div
                    className={cn('h-full rounded-full', full ? 'bg-warning' : 'bg-primary')}
                    style={{ width: `${Math.min(100, Math.round((event.goingCount / event.capacity) * 100))}%` }}
                  />
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {full ? 'Capacity reached. Join the waitlist and we will email you.' : 'Spots are limited but not gone.'}
                </p>
              </div>
            ) : null}

            {viewer?.rsvpStatus === 'GOING' ? (
              <div className="mt-4 flex items-center gap-2 rounded-xl bg-success-soft p-3 text-sm font-medium text-success">
                <Check className="size-4" /> You’re going
              </div>
            ) : viewer?.rsvpStatus === 'WAITLIST' ? (
              <div className="mt-4 flex items-center gap-2 rounded-xl bg-warning-soft p-3 text-sm font-medium text-warning">
                <Users className="size-4" /> You’re on the waitlist
              </div>
            ) : null}

            <div className="mt-4 space-y-2">
              <RsvpButton
                eventSlug={event.slug}
                capacity={event.capacity}
                goingCount={event.goingCount}
                initialStatus={viewer?.rsvpStatus ?? null}
                isAuthenticated={Boolean(user)}
                isPremium={isPremium}
                isVerified={Boolean(user?.emailVerifiedAt)}
                nextPath={nextPath}
                devBilling={devBilling}
                size="lg"
                className="w-full"
              />
              {event.sourceUrl ? (
                <a
                  href={event.sourceUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className={cn(buttonVariants({ variant: 'outline' }), 'w-full gap-2')}
                >
                  <ExternalLink className="size-4" /> Open original listing
                </a>
              ) : null}
              {isPremium ? (
                <>
                  <Link
                    href={`/reminders?event=${event.slug}`}
                    className={cn(buttonVariants({ variant: 'outline' }), 'w-full gap-2')}
                  >
                    <Bell className="size-4" />
                    {viewer?.reminderChannels.length ? 'Manage reminder' : 'Add a reminder'}
                  </Link>
                  <Link
                    href={`/api/events/${event.slug}/ics`}
                    className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'w-full gap-2')}
                  >
                    <Download className="size-3.5" /> Add to calendar (.ics)
                  </Link>
                </>
              ) : (
                <Link
                  href="/pricing?locked=reminders"
                  className={cn(buttonVariants({ variant: 'outline' }), 'w-full gap-2')}
                >
                  <Lock className="size-4" /> Reminders with Premium
                </Link>
              )}
            </div>

            {!isPremium ? (
              <div className="mt-4 rounded-xl border border-vip/20 bg-vip-soft/50 p-3 text-xs leading-5 text-muted-foreground">
                <span className="flex items-center gap-1.5 font-semibold text-vip">
                  <Star className="size-3.5 fill-current" /> Premium members get more
                </span>
                <p className="mt-1">
                  RSVP, waitlists, reminders, calendar invites, and all VIP events.
                  {monthlyPriceLabel ? ` ${monthlyPriceLabel}, cancel anytime.` : ''}
                </p>
                <Link href="/pricing" className="mt-1.5 inline-block font-medium text-primary underline underline-offset-2">
                  See what’s included
                </Link>
              </div>
            ) : (
              <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
                <Lock className="size-3" /> RSVP protected by your membership
              </p>
            )}
          </div>

          <div className="mt-4 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <CalendarPlus className="size-3.5" /> Times shown in {event.timezone.replace('_', ' ')}
          </div>
        </aside>
      </div>
    </div>
  );
}
