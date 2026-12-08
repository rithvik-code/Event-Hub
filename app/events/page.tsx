import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, CalendarSearch, Lock, Sparkles, Star } from 'lucide-react';
import { EventCard } from '@/components/event-card';
import { FilterBar } from '@/components/filter-bar';
import { LocationPicker } from '@/components/location-picker';
import { Pagination } from '@/components/pagination';
import { EmptyState } from '@/components/empty-state';
import { buttonVariants } from '@/components/ui/button';
import { eventQuerySchema } from '@/lib/validation';
import {
  getCategories,
  getVipEventCount,
  listEvents,
  filterTimezone,
  type EventCardData,
} from '@/lib/events';
import { getRecommendedEvents } from '@/lib/recommend.server';
import { parseNaturalQuery } from '@/lib/search/natural';
import { coordinatesForCity } from '@/lib/ingest/city-coords';
import { getCitySummaries, getViewerLocation } from '@/lib/location-server';
import { getViewer } from '@/lib/guards';
import { isDevBillingEnabled } from '@/lib/env';
import { groupByLocalDay } from '@/lib/format';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Browse local events',
  description: 'Search community events by city, category, and date. Free to browse.',
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function groupByDay(events: EventCardData[], timezone: string) {
  return groupByLocalDay(events, (event) => event.startAt, timezone).map((group) => ({
    key: group.key,
    label: group.label,
    events: group.items,
  }));
}

export default async function EventsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const explicitCity = first(params.city);
  const [location, citySummaries] = await Promise.all([getViewerLocation(), getCitySummaries()]);

  // `city=all` is an explicit escape hatch; otherwise fall back to the saved
  // location so the app is always scoped to the visitor's city.
  const resolvedCity =
    explicitCity === 'all'
      ? ''
      : explicitCity && explicitCity.trim()
        ? explicitCity.trim()
        : (location?.city ?? '');

  const rawQuery = first(params.q) ?? '';
  const natural = parseNaturalQuery(rawQuery);
  const explicitWhen = first(params.when);
  const explicitCategory = first(params.category);
  const explicitRadius = first(params.radius);
  const rawLat = first(params.lat);
  const rawLng = first(params.lng);

  // "within 15 km" needs a centre. Without device coordinates, use the known
  // centre of the city being browsed so the phrase still works.
  const cityCenter =
    !rawLat && !rawLng && natural.radiusMiles && resolvedCity
      ? coordinatesForCity(resolvedCity)
      : null;

  // A device-radius search must not also be pinned to the saved city: the
  // nearest event is often just across a municipal boundary.
  const deviceRadius = Boolean(rawLat && rawLng);
  const scopedCity = deviceRadius ? '' : resolvedCity;

  const parsed = eventQuerySchema.safeParse({
    q: natural.q || rawQuery,
    category: explicitCategory || natural.category || '',
    subcategory: first(params.subcategory) || natural.subcategory || '',
    organiser: first(params.organiser) ?? '',
    venue: first(params.venue) ?? '',
    city: scopedCity,
    when: explicitWhen || natural.when || 'all',
    lat: rawLat || (cityCenter ? cityCenter.lat.toFixed(3) : ''),
    lng: rawLng || (cityCenter ? cityCenter.lng.toFixed(3) : ''),
    radius:
      explicitRadius || (natural.radiusMiles ? String(natural.radiusMiles) : ''),
    priceMin: first(params.priceMin) ?? '',
    priceMax: first(params.priceMax) || (natural.priceMax ? String(natural.priceMax) : ''),
    free: first(params.free) || (natural.free ? '1' : ''),
    availability: first(params.availability),
    sort: first(params.sort) ?? (rawLat && rawLng ? 'nearest' : 'soonest'),
    page: first(params.page) ?? 1,
    pageSize: first(params.pageSize) ?? 12,
  });

  const filters = parsed.success
    ? parsed.data
    : {
        q: '',
        category: '',
        subcategory: '',
        organiser: '',
        venue: '',
        city: scopedCity,
        when: 'all' as const,
        lat: undefined,
        lng: undefined,
        radius: 25,
        priceMin: undefined,
        priceMax: undefined,
        free: false,
        availability: undefined,
        sort: 'soonest' as const,
        page: 1,
        pageSize: 12,
      };

  const { user, entitlement } = await getViewer();
  const isPremium = Boolean(entitlement?.isPremium);
  const recommended = filters.sort === 'recommended';

  const [result, categories, vipCount] = await Promise.all([
    recommended
      ? getRecommendedEvents({
          premium: isPremium,
          userId: user?.id ?? null,
          city: filters.city || undefined,
          center:
            typeof filters.lat === 'number' && typeof filters.lng === 'number'
              ? { lat: filters.lat, lng: filters.lng }
              : null,
          radiusMiles: filters.radius,
          budgetMax: filters.priceMax ?? null,
          limit: filters.pageSize,
        }).then((events) => ({
          events,
          total: events.length,
          page: 1,
          pageSize: filters.pageSize,
          totalPages: 1,
        }))
      : listEvents(isPremium, filters),
    getCategories(),
    isPremium ? Promise.resolve(0) : getVipEventCount(),
  ]);
  const devBilling = isDevBillingEnabled();

  const nearby = typeof filters.lat === 'number' && typeof filters.lng === 'number';
  const radiusKm = Math.round(filters.radius * 1.609344);
  const categoryName = filters.category
    ? categories.find((category) => category.slug === filters.category)?.name
    : null;
  const heading =
    filters.sort === 'recommended'
      ? `Picked for you${filters.city ? ` in ${filters.city}` : ''}`
      : nearby
        ? `${categoryName ?? 'Events'} within ${radiusKm} km`
        : filters.city
          ? `${categoryName ?? 'Events'} in ${filters.city}`
          : (categoryName ?? 'All events');

  const cityParam = explicitCity === 'all' ? 'all' : filters.city || undefined;
  const groupCity = filters.city || location?.city;
  const groupTimezone = groupCity
    ? filterTimezone({ city: groupCity })
    : (result.events[0]?.timezone ?? filterTimezone());
  const groups =
    !nearby && filters.when === 'all' && filters.sort === 'soonest'
      ? groupByDay(result.events, groupTimezone)
      : null;

  const widerRadiusHref = nearby
    ? (() => {
        const next = new URLSearchParams();
        if (filters.q) next.set('q', filters.q);
        if (filters.category) next.set('category', filters.category);
        if (filters.when !== 'all') next.set('when', filters.when);
        next.set('lat', String(filters.lat));
        next.set('lng', String(filters.lng));
        next.set('radius', '100');
        return `/events?${next.toString()}`;
      })()
    : '/events?city=all';

  return (
    <div className="container-page py-8 sm:py-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Browse</p>
            <LocationPicker
              location={location}
              cities={citySummaries}
              className="border bg-background"
            />
          </div>
          <h1 className="mt-2 text-3xl sm:text-4xl">{heading}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            {result.total} {result.total === 1 ? 'event' : 'events'} coming up
            {filters.q ? ` matching “${filters.q}”` : ''}
            {filters.city ? ` in ${filters.city}` : ''}
            {nearby ? ` within ${radiusKm} km of you` : ''}. Browsing is always free.
          </p>
          {natural.explanation.length > 0 && rawQuery ? (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
              <span className="font-medium text-foreground">Interpreted as</span>
              {natural.explanation.map((part) => (
                <span key={part} className="rounded-full border bg-secondary/50 px-2 py-0.5">
                  {part}
                </span>
              ))}
            </div>
          ) : null}
        </div>
        <Link
          href="/calendar"
          className={cn(buttonVariants({ variant: 'outline' }), 'gap-2 self-start')}
        >
          <CalendarSearch className="size-4" /> Calendar view
        </Link>
      </div>

      <div className="mt-6">
        <FilterBar
          categories={categories}
          cities={citySummaries.map((summary) => summary.city)}
          current={{
            q: rawQuery || filters.q,
            category: filters.category,
            city: filters.city,
            when: filters.when,
            lat: filters.lat,
            lng: filters.lng,
            radius: filters.radius,
            priceMax: filters.priceMax,
            free: filters.free,
            sort: filters.sort,
            subcategory: filters.subcategory,
          }}
        />
      </div>

      {!isPremium && vipCount > 0 ? (
        <div className="mt-5 flex flex-col items-start justify-between gap-3 rounded-2xl border border-vip/25 bg-vip-soft/60 p-4 sm:flex-row sm:items-center sm:p-5">
          <div className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-vip text-vip-foreground">
              <Star className="size-4 fill-current" />
            </span>
            <div>
              <p className="text-sm font-semibold">
                {vipCount} members-only {vipCount === 1 ? 'event is' : 'events are'} hidden from this
                view
              </p>
              <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                VIP events are filtered out for free accounts on the server. Premium unlocks them.
              </p>
            </div>
          </div>
          <Link
            href="/pricing?locked=vip"
            className={cn(buttonVariants({ size: 'sm', variant: 'vip' }), 'shrink-0 gap-1.5')}
          >
            <Lock className="size-3.5" /> Unlock VIP
          </Link>
        </div>
      ) : null}

      {result.events.length > 0 ? (
        <>
          {groups ? (
            <div className="mt-7 space-y-8">
              {groups.map((group) => (
                <section key={group.key} aria-label={group.label}>
                  <div className="mb-3 flex items-center gap-3">
                    <h2 className="text-lg font-semibold">{group.label}</h2>
                    <span className="text-xs text-muted-foreground">
                      {group.events.length} {group.events.length === 1 ? 'event' : 'events'}
                    </span>
                    <span className="h-px flex-1 bg-border" aria-hidden />
                  </div>
                  <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                    {group.events.map((event) => (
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
              ))}
            </div>
          ) : (
            <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {result.events.map((event) => (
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
          )}

          <Pagination
            page={result.page}
            totalPages={result.totalPages}
            basePath="/events"
            searchParams={{
              q: filters.q || undefined,
              category: filters.category || undefined,
              subcategory: filters.subcategory || undefined,
              city: cityParam,
              when: filters.when !== 'all' ? filters.when : undefined,
              priceMax: filters.priceMax ? String(filters.priceMax) : undefined,
              free: filters.free ? '1' : undefined,
              sort: filters.sort !== 'soonest' ? filters.sort : undefined,
              lat: nearby ? String(filters.lat) : undefined,
              lng: nearby ? String(filters.lng) : undefined,
              radius: nearby ? String(filters.radius) : undefined,
            }}
          />
        </>
      ) : (
        <div className="mt-6">
          <EmptyState
            icon={<CalendarSearch className="size-6" />}
            title={
              nearby
                ? `No events within ${filters.radius} miles`
                : filters.city
                  ? `No events in ${filters.city} yet`
                  : 'No events match those filters'
            }
            description={
              nearby
                ? 'Try a wider radius or a different area. Coverage grows as new event sources are connected.'
                : filters.city
                  ? 'We only list events we can place in a city. Try another city, or browse everything while coverage grows.'
                  : 'Try a broader date range, a different category, or clear the search. New events are added every week.'
            }
            actionLabel={
              nearby ? 'Search 100 miles' : filters.city ? 'Browse all cities' : 'Clear filters'
            }
            actionHref={widerRadiusHref}
          />
          {!isPremium ? (
            <div className="mt-6 flex flex-col items-center justify-between gap-3 rounded-2xl border bg-card p-5 text-center sm:flex-row sm:text-left">
              <div className="flex items-center gap-3">
                <span className="flex size-9 items-center justify-center rounded-full bg-vip-soft text-vip">
                  <Sparkles className="size-4" />
                </span>
                <p className="text-sm">
                  Looking for something smaller and members-only? There are {vipCount} VIP events
                  this season.
                </p>
              </div>
              <Link
                href="/pricing?locked=vip"
                className={cn(buttonVariants({ size: 'sm' }), 'gap-1.5')}
              >
                See Premium <ArrowRight className="size-3.5" />
              </Link>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
