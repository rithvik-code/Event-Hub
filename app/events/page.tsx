import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, CalendarSearch, Lock, Sparkles, Star } from 'lucide-react';
import { EventCard } from '@/components/event-card';
import { FilterBar } from '@/components/filter-bar';
import { Pagination } from '@/components/pagination';
import { EmptyState } from '@/components/empty-state';
import { buttonVariants } from '@/components/ui/button';
import { eventQuerySchema } from '@/lib/validation';
import { getCategories, getCities, getVipEventCount, listEvents } from '@/lib/events';
import { getViewer } from '@/lib/guards';
import { isDevBillingEnabled } from '@/lib/env';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Browse local events',
  description: 'Search community events by category, date, and neighborhood. Free to browse.',
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function EventsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const parsed = eventQuerySchema.safeParse({
    q: first(params.q) ?? '',
    category: first(params.category) ?? '',
    city: first(params.city) ?? '',
    when: first(params.when) ?? 'all',
    lat: first(params.lat) ?? '',
    lng: first(params.lng) ?? '',
    radius: first(params.radius) ?? '',
    page: first(params.page) ?? 1,
    pageSize: first(params.pageSize) ?? 12,
  });

  const filters = parsed.success
    ? parsed.data
    : {
        q: '',
        category: '',
        city: '',
        when: 'all' as const,
        lat: undefined,
        lng: undefined,
        radius: 25,
        page: 1,
        pageSize: 12,
      };

  const { user, entitlement } = await getViewer();
  const isPremium = Boolean(entitlement?.isPremium);
  const [result, categories, cities, vipCount] = await Promise.all([
    listEvents(isPremium, filters),
    getCategories(),
    getCities(),
    isPremium ? Promise.resolve(0) : getVipEventCount(),
  ]);
  const devBilling = isDevBillingEnabled();

  const nearby = typeof filters.lat === 'number' && typeof filters.lng === 'number';
  const heading = nearby
    ? `Events within ${filters.radius} miles`
    : filters.category
      ? (categories.find((category) => category.slug === filters.category)?.name ?? 'Events')
      : 'All events';

  // When a radius search comes back empty, offer the widest supported radius
  // instead of dropping the visitor back into an unfiltered list.
  const widerRadiusHref = nearby
    ? (() => {
        const params = new URLSearchParams();
        if (filters.q) params.set('q', filters.q);
        if (filters.category) params.set('category', filters.category);
        if (filters.when !== 'all') params.set('when', filters.when);
        params.set('lat', String(filters.lat));
        params.set('lng', String(filters.lng));
        params.set('radius', '100');
        return `/events?${params.toString()}`;
      })()
    : '/events';

  return (
    <div className="container-page py-10 sm:py-12">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Browse</p>
          <h1 className="mt-2 text-3xl sm:text-4xl">{heading}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            {result.total} {result.total === 1 ? 'event' : 'events'} coming up
            {filters.q ? ` matching “${filters.q}”` : ''}
            {filters.city ? ` in ${filters.city}` : ''}
            {nearby ? ` within ${filters.radius} miles of you` : ''}. Browsing is always free.
          </p>
        </div>
        <Link href="/calendar" className={cn(buttonVariants({ variant: 'outline' }), 'gap-2 self-start')}>
          <CalendarSearch className="size-4" /> Calendar view
        </Link>
      </div>

      <div className="mt-6">
        <FilterBar
          categories={categories}
          cities={cities}
          current={{
            q: filters.q,
            category: filters.category,
            city: filters.city,
            when: filters.when,
            lat: filters.lat,
            lng: filters.lng,
            radius: filters.radius,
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
                {vipCount} members-only {vipCount === 1 ? 'event is' : 'events are'} hidden from this view
              </p>
              <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                VIP events are filtered out for free accounts on the server. Premium unlocks them.
              </p>
            </div>
          </div>
          <Link href="/pricing?locked=vip" className={cn(buttonVariants({ size: 'sm', variant: 'vip' }), 'shrink-0 gap-1.5')}>
            <Lock className="size-3.5" /> Unlock VIP
          </Link>
        </div>
      ) : null}

      {result.events.length > 0 ? (
        <>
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
          <Pagination
            page={result.page}
            totalPages={result.totalPages}
            basePath="/events"
            searchParams={{
              q: filters.q || undefined,
              category: filters.category || undefined,
              city: filters.city || undefined,
              when: filters.when !== 'all' ? filters.when : undefined,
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
            title={nearby ? `No events within ${filters.radius} miles` : 'No events match those filters'}
            description={
              nearby
                ? 'Try a wider radius or a different area. Coverage grows as new event sources are connected.'
                : 'Try a broader date range, a different category, or clear the search. New events are added every week.'
            }
            actionLabel={nearby ? 'Search 100 miles' : 'Clear filters'}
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
              <Link href="/pricing?locked=vip" className={cn(buttonVariants({ size: 'sm' }), 'gap-1.5')}>
                See Premium <ArrowRight className="size-3.5" />
              </Link>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
