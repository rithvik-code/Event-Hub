import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Bell, CalendarCheck, CalendarDays, Check, Clock3, Download, MapPin, Users } from 'lucide-react';
import { RsvpButton } from '@/components/rsvp-button';
import { EventCard } from '@/components/event-card';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { getEntitlementForUser } from '@/lib/entitlement.server';
import { getEventDetail, getRelatedEvents } from '@/lib/events';
import { requirePremiumPage } from '@/lib/guards';
import { isDevBillingEnabled } from '@/lib/env';
import { formatEventDateLong, formatEventTime } from '@/lib/format';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Your RSVP',
  robots: { index: false, follow: false },
};

type Params = Promise<{ slug: string }>;

export default async function RsvpPage({ params }: { params: Params }) {
  const { slug } = await params;
  const { user } = await requirePremiumPage('rsvp', `/events/${slug}/rsvp`);
  const entitlement = await getEntitlementForUser(user.id);
  const detail = await getEventDetail(slug, { premium: entitlement.isPremium, userId: user.id });

  if (!detail) notFound();
  if (detail.locked) notFound();

  const event = detail.event;
  const viewer = detail.viewer;
  const related = await getRelatedEvents(true, { categoryId: event.categoryId, excludeId: event.id, limit: 3 });
  const status = viewer?.rsvpStatus;

  return (
    <div className="container-page py-10 sm:py-12">
      <Link
        href={`/events/${event.slug}`}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Back to event
      </Link>

      <div className="mt-6 grid gap-8 lg:grid-cols-[1.4fr_1fr]">
        <div>
          <div className="rounded-2xl border bg-card p-6 shadow-soft sm:p-8">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={status === 'GOING' ? 'success' : status === 'WAITLIST' ? 'warning' : 'secondary'}>
                {status === 'GOING' ? 'Going' : status === 'WAITLIST' ? 'Waitlisted' : 'Not RSVP’d'}
              </Badge>
              {event.isVip ? <Badge variant="vip">VIP event</Badge> : null}
            </div>
            <h1 className="mt-4 text-balance text-3xl">{event.title}</h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{event.summary}</p>

            <dl className="mt-6 grid gap-4 border-t pt-5 sm:grid-cols-2">
              <div className="flex items-start gap-2.5">
                <CalendarDays className="mt-0.5 size-4 shrink-0 text-primary" />
                <div>
                  <dt className="text-xs text-muted-foreground">Date</dt>
                  <dd className="text-sm font-medium">
                    {formatEventDateLong(event.startAt, event.timezone)}
                  </dd>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Clock3 className="mt-0.5 size-4 shrink-0 text-primary" />
                <div>
                  <dt className="text-xs text-muted-foreground">Time</dt>
                  <dd className="text-sm font-medium">
                    {formatEventTime(event.startAt, event.endAt, event.timezone)}
                  </dd>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 size-4 shrink-0 text-primary" />
                <div>
                  <dt className="text-xs text-muted-foreground">Venue</dt>
                  <dd className="text-sm font-medium">
                    {event.venue.name}
                    <span className="block text-xs font-normal text-muted-foreground">
                      {event.venueDetail.addressLine}, {event.venue.city}
                    </span>
                  </dd>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Users className="mt-0.5 size-4 shrink-0 text-primary" />
                <div>
                  <dt className="text-xs text-muted-foreground">Capacity</dt>
                  <dd className="text-sm font-medium">
                    {event.capacity ? `${event.goingCount} of ${event.capacity} going` : `${event.goingCount} going`}
                  </dd>
                </div>
              </div>
            </dl>

            <div className="mt-6 flex flex-col gap-2 border-t pt-6 sm:flex-row">
              <RsvpButton
                eventSlug={event.slug}
                capacity={event.capacity}
                goingCount={event.goingCount}
                initialStatus={status ?? null}
                isAuthenticated
                isPremium
                isVerified={Boolean(user.emailVerifiedAt)}
                nextPath={`/events/${event.slug}/rsvp`}
                devBilling={isDevBillingEnabled()}
                size="lg"
                className="sm:flex-1"
              />
              <Link
                href={`/reminders?event=${event.slug}`}
                className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'gap-2 sm:flex-1')}
              >
                <Bell className="size-4" /> Reminders
              </Link>
            </div>
            {status === 'GOING' ? (
              <p className="mt-3 flex items-center gap-1.5 text-xs text-success">
                <Check className="size-3.5" /> Your spot is held. Set a reminder so it does not sneak up.
              </p>
            ) : null}
            <div className="mt-4 flex flex-wrap gap-3 text-sm">
              <Link
                href={`/api/events/${event.slug}/ics`}
                className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"
              >
                <Download className="size-4" /> Add to your calendar
              </Link>
              <Link
                href={`/events/${event.slug}`}
                className="inline-flex items-center gap-1.5 font-medium text-muted-foreground hover:text-foreground"
              >
                <CalendarCheck className="size-4" /> Event details
              </Link>
            </div>
          </div>
        </div>

        <aside className="space-y-4">
          <div className="rounded-2xl border bg-primary-soft/40 p-5">
            <h2 className="text-lg">Need to change plans?</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Cancel your RSVP above and your spot is released immediately. If the event is full,
              the next person on the waitlist is promoted automatically.
            </p>
          </div>
          <div className="rounded-2xl border bg-card p-5 shadow-soft">
            <h2 className="text-sm font-semibold uppercase tracking-[0.1em] text-muted-foreground">
              More like this
            </h2>
            <div className="mt-3 space-y-3">
              {related.length ? (
                related.map((item) => (
                  <div key={item.id}>
                    <EventCard
                      event={item}
                      isPremium
                      isAuthenticated
                      isVerified={Boolean(user.emailVerifiedAt)}
                      devBilling={isDevBillingEnabled()}
                    />
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted-foreground">Nothing similar coming up yet.</p>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
