import Link from 'next/link';
import { ArrowRight, CalendarDays, Check, MapPin, Search, Sparkles, Star } from 'lucide-react';
import { EventCard } from '@/components/event-card';
import { EventRail } from '@/components/event-rail';
import { CategoryIcon } from '@/components/category-icon';
import { LocationPicker } from '@/components/location-picker';
import { buttonVariants } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  getCategories,
  getCityRails,
  getUpcomingEvents,
  getVipEventCount,
} from '@/lib/events';
import { getRecommendedEvents } from '@/lib/recommend.server';
import { getViewer } from '@/lib/guards';
import { findNearestCity, getCitySummaries, getViewerLocation } from '@/lib/location-server';
import { isDevBillingEnabled } from '@/lib/env';
import { cn } from '@/lib/utils';

const DATE_CHIPS = [
  ['today', 'Today'],
  ['tomorrow', 'Tomorrow'],
  ['weekend', 'This weekend'],
  ['week', 'Next 7 days'],
  ['month', 'Next 30 days'],
] as const;

function eventsHref(city: string, extra: Record<string, string | undefined> = {}) {
  const params = new URLSearchParams();
  params.set('city', city || 'all');
  for (const [key, value] of Object.entries(extra)) {
    if (value) params.set(key, value);
  }
  return `/events?${params.toString()}`;
}

export default async function HomePage() {
  const { user, entitlement } = await getViewer();
  const isPremium = Boolean(entitlement?.isPremium);
  const [location, citySummaries] = await Promise.all([getViewerLocation(), getCitySummaries()]);
  const city = location?.city ?? '';

  const [categories, vipCount, rails, weekend, featured, picked] = await Promise.all([
    getCategories(),
    getVipEventCount(),
    city ? getCityRails(isPremium, city, 8) : Promise.resolve([]),
    getUpcomingEvents(isPremium, { city: city || undefined, when: 'weekend', limit: 6 }),
    getUpcomingEvents(isPremium, { city: city || undefined, limit: 12 }),
    getRecommendedEvents({
      premium: isPremium,
      userId: user?.id ?? null,
      city: city || undefined,
      center:
        typeof location?.lat === 'number' && typeof location.lng === 'number'
          ? { lat: location.lat, lng: location.lng }
          : null,
      radiusMiles: 25,
      limit: 6,
    }),
  ]);

  const hasCityEvents = rails.length > 0;
  const nearest =
    location && typeof location.lat === 'number' && typeof location.lng === 'number' && !hasCityEvents
      ? await findNearestCity(location.lat, location.lng)
      : null;

  // Never dead-end a visitor whose city has no coverage yet.
  const fallbackEvents = !hasCityEvents
    ? await getUpcomingEvents(isPremium, { limit: 6 })
    : featured;
  const comingUp = (featured.length > 0 ? featured : fallbackEvents).slice(0, 6);
  const weekendPicks = (weekend.length >= 3 ? weekend : comingUp).slice(0, 6);
  const totalCityEvents = rails.reduce((sum, rail) => sum + rail.total, 0);
  const devBilling = isDevBillingEnabled();
  const headingCity = location?.city || '';
  // Only claim a city in headings when we actually have events there; the
  // fallback list below deliberately shows every city.
  const sectionCity = hasCityEvents ? headingCity : '';

  return (
    <div>
      {/* Search-first hero */}
      <section className="relative overflow-hidden border-b bg-gradient-to-br from-primary/10 via-background to-accent/5">
        <div className="surface-grid absolute inset-0 -z-10" aria-hidden />
        <div className="container-page py-10 sm:py-14">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="gap-1.5 bg-background/70 px-3 py-1 text-xs backdrop-blur">
              <Sparkles className="size-3.5 text-accent" />
              Free to browse · {vipCount} VIP events
            </Badge>
            <LocationPicker
              location={location}
              cities={citySummaries}
              className="border bg-background/80 shadow-sm backdrop-blur"
            />
          </div>

          <h1 className="mt-4 max-w-3xl text-balance text-4xl leading-[1.05] sm:text-5xl lg:text-6xl">
            {headingCity ? (
              <>
                What&apos;s on in <span className="text-gradient">{headingCity}</span>
              </>
            ) : (
              <>
                Find your next <span className="text-gradient">local thing.</span>
              </>
            )}
          </h1>
          <p className="mt-3 max-w-xl text-pretty text-[15px] leading-7 text-muted-foreground">
            Concerts, comedy, hackathons, workshops, food, theatre and everything in between —
            sorted by category and close to you.
          </p>

          <form action="/events" className="mt-6 flex max-w-2xl flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <label htmlFor="hero-search" className="sr-only">
                Search local events
              </label>
              <input
                id="hero-search"
                name="q"
                type="search"
                placeholder="Try “jazz”, “hackathon”, or “pottery”"
                className="h-12 w-full rounded-xl border border-input bg-background pl-10 pr-4 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:border-ring"
              />
              <input type="hidden" name="city" value={city || 'all'} />
            </div>
            <button type="submit" className={cn(buttonVariants({ size: 'lg' }), 'h-12 gap-2')}>
              Explore events <ArrowRight className="size-4" />
            </button>
          </form>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">When:</span>
            {DATE_CHIPS.map(([value, label]) => (
              <Link
                key={value}
                href={eventsHref(city, { when: value })}
                className="rounded-full border bg-background/80 px-3 py-1.5 text-xs font-medium text-muted-foreground backdrop-blur transition-colors hover:border-primary/30 hover:text-foreground"
              >
                {label}
              </Link>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">Popular:</span>
            {categories.slice(0, 8).map((category) => (
              <Link
                key={category.id}
                href={eventsHref(city, { category: category.slug })}
                className="rounded-full border bg-background/80 px-3 py-1.5 text-xs font-medium text-muted-foreground backdrop-blur transition-colors hover:border-primary/30 hover:text-foreground"
              >
                {category.name}
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Category grid */}
      <section className="container-page py-8" aria-labelledby="categories-heading">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 id="categories-heading" className="text-2xl sm:text-3xl">
              Browse by category
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Every event is sorted into the kind of thing it is.
            </p>
          </div>
          <Link
            href={eventsHref(city)}
            className="hidden items-center gap-1 text-sm font-medium text-primary hover:underline sm:flex"
          >
            All events <ArrowRight className="size-4" />
          </Link>
        </div>

        <div className="mt-5 grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-8">
          {categories.map((category) => (
            <Link
              key={category.id}
              href={eventsHref(city, { category: category.slug })}
              className="group flex flex-col items-center gap-2 rounded-xl border bg-card p-3 text-center shadow-soft transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lift"
            >
              <span
                className="flex size-10 items-center justify-center rounded-full"
                style={{ backgroundColor: `${category.color}18`, color: category.color }}
              >
                <CategoryIcon slug={category.slug} className="size-5" />
              </span>
              <span className="text-[11px] font-semibold leading-tight sm:text-xs">
                {category.name}
              </span>
            </Link>
          ))}
        </div>
      </section>

      <EventRail
        title="Picked for you"
        subtitle={
          user
            ? 'Ranked by your city, interests, budget and what similar viewers liked.'
            : 'A quality-first mix near you — sign in and it learns what you like.'
        }
        href={eventsHref(city, { sort: 'recommended' })}
        events={picked}
        isPremium={isPremium}
      />

      {/* City rails */}
      {headingCity && hasCityEvents ? (
        <section className="border-y bg-secondary/20">
          <div className="container-page flex flex-col gap-3 py-8 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
                Around {headingCity}
              </p>
              <h2 className="mt-1 text-2xl sm:text-3xl">
                {totalCityEvents} upcoming {totalCityEvents === 1 ? 'event' : 'events'}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Grouped by category, soonest first.
              </p>
            </div>
            <Link
              href={eventsHref(headingCity)}
              className={cn(buttonVariants({ variant: 'outline' }), 'gap-2 self-start sm:self-auto')}
            >
              See everything in {headingCity} <ArrowRight className="size-4" />
            </Link>
          </div>

          <div className="divide-y">
            {rails.map((rail) => (
              <EventRail
                key={rail.category.id}
                title={`${rail.category.name} in ${headingCity}`}
                subtitle={`${rail.total} ${rail.total === 1 ? 'event' : 'events'}`}
                href={eventsHref(headingCity, { category: rail.category.slug })}
                events={rail.events}
                isPremium={isPremium}
              />
            ))}
          </div>
        </section>
      ) : null}

      {/* No coverage yet */}
      {headingCity && !hasCityEvents ? (
        <section className="container-page py-10">
          <div className="rounded-2xl border bg-card p-8 text-center shadow-soft">
            <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary">
              <MapPin className="size-6" />
            </span>
            <h2 className="mt-4 text-xl font-semibold">No events in {headingCity} yet</h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
              We only show events we can actually place in a city — no fake listings. Coverage
              grows as new sources are connected.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              {nearest && nearest.city.city.toLowerCase() !== headingCity.toLowerCase() ? (
                <Link
                  href={eventsHref(nearest.city.city)}
                  className={cn(buttonVariants(), 'gap-2')}
                >
                  Browse {nearest.city.city} <ArrowRight className="size-4" />
                </Link>
              ) : null}
              <Link
                href={eventsHref('all')}
                className={cn(buttonVariants({ variant: 'outline' }), 'gap-2')}
              >
                Browse all cities
              </Link>
            </div>
          </div>
        </section>
      ) : null}

      {/* Coming up */}
      {comingUp.length > 0 ? (
        <section className="container-page py-8 sm:py-10">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
                Don&apos;t miss
              </p>
              <h2 className="mt-1 text-2xl sm:text-3xl">
                Coming up{sectionCity ? ` in ${sectionCity}` : ''}
              </h2>
            </div>
            <Link
              href={eventsHref(sectionCity ? city : 'all')}
              className="flex items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              See all <ArrowRight className="size-4" />
            </Link>
          </div>
          <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {comingUp.map((event) => (
              <EventCard
                key={event.id}
                event={event}
                isPremium={isPremium}
                isAuthenticated={Boolean(user)}
                isVerified={Boolean(user?.emailVerifiedAt)}
                devBilling={devBilling}
              />
            ))}
          </div>
        </section>
      ) : null}

      {/* Weekend picks */}
      {weekendPicks.length > 0 ? (
        <section className="border-y bg-secondary/20">
          <div className="container-page py-8 sm:py-10">
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
                  This weekend
                </p>
                <h2 className="mt-1 text-2xl sm:text-3xl">Make a plan for Saturday</h2>
              </div>
              <Link
                href={eventsHref(sectionCity ? city : 'all', { when: 'weekend' })}
                className="flex items-center gap-1 text-sm font-medium text-primary hover:underline"
              >
                Weekend guide <ArrowRight className="size-4" />
              </Link>
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {weekendPicks.map((event) => (
                <EventCard
                  key={event.id}
                  event={event}
                  isPremium={isPremium}
                  isAuthenticated={Boolean(user)}
                  isVerified={Boolean(user?.emailVerifiedAt)}
                  devBilling={devBilling}
                />
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {/* Premium strip */}
      <section className="container-page py-8 sm:py-10">
        <div className="flex flex-col gap-5 rounded-2xl border bg-gradient-to-r from-primary/10 via-background to-accent/10 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-vip text-vip-foreground">
              <Star className="size-5 fill-current" />
            </span>
            <div>
              <h2 className="text-lg font-semibold">
                Browsing is free. Showing up is easier with Premium.
              </h2>
              <p className="mt-1 max-w-xl text-sm leading-6 text-muted-foreground">
                RSVPs, reminders that actually arrive, members-only VIP events, and offline sync.
                ₹99 for 30 days or ₹499 for a year.
              </p>
              <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                {['Unlimited RSVPs', 'Email + push reminders', 'VIP events', 'Offline week'].map(
                  (item) => (
                    <li key={item} className="flex items-center gap-1.5">
                      <Check className="size-3.5 text-success" /> {item}
                    </li>
                  ),
                )}
              </ul>
            </div>
          </div>
          <Link
            href={isPremium ? '/dashboard' : '/pricing'}
            className={cn(buttonVariants({ size: 'lg' }), 'shrink-0 gap-2')}
          >
            {isPremium ? 'Your membership' : 'See Premium'} <ArrowRight className="size-4" />
          </Link>
        </div>
      </section>

      {/* Explore cities */}
      {citySummaries.length > 1 ? (
        <section className="border-t bg-secondary/20">
          <div className="container-page py-8 sm:py-10">
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
                  Explore
                </p>
                <h2 className="mt-1 text-2xl sm:text-3xl">Other cities with events</h2>
              </div>
              <CalendarDays className="size-5 text-muted-foreground" aria-hidden />
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {citySummaries.slice(0, 12).map((summary) => (
                <Link
                  key={`${summary.city}-${summary.region}`}
                  href={eventsHref(summary.city)}
                  className={cn(
                    'flex items-center gap-2 rounded-full border bg-background px-3.5 py-2 text-sm font-medium transition-colors hover:border-primary/40 hover:text-primary',
                    summary.city.toLowerCase() === headingCity.toLowerCase() &&
                      'border-primary/40 bg-primary-soft text-primary',
                  )}
                >
                  <MapPin className="size-3.5" />
                  {summary.city}
                  <span className="rounded-full bg-secondary px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                    {summary.count}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
