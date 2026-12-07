import Link from 'next/link';
import { Filter, Search, SlidersHorizontal, X } from 'lucide-react';
import { LocationSearch } from '@/components/location-search';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const WHEN_OPTIONS = [
  ['all', 'Any time'],
  ['today', 'Today'],
  ['weekend', 'This weekend'],
  ['week', 'Next 7 days'],
  ['month', 'Next 30 days'],
] as const;

export function FilterBar({
  categories,
  cities,
  current,
}: {
  categories: Array<{ id: string; name: string; slug: string; color: string }>;
  cities: string[];
  current: {
    q: string;
    category: string;
    city: string;
    when: string;
    lat?: number;
    lng?: number;
    radius: number;
  };
}) {
  const hasFilters = Boolean(
    current.q ||
      current.category ||
      current.city ||
      current.when !== 'all' ||
      (typeof current.lat === 'number' && typeof current.lng === 'number'),
  );

  return (
    <div className="rounded-2xl border bg-card p-4 shadow-soft sm:p-5">
      <form action="/events" className="grid gap-3 md:grid-cols-[1.6fr_1fr_1fr_auto]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <label htmlFor="event-search" className="sr-only">
            Search events
          </label>
          <input
            id="event-search"
            name="q"
            type="search"
            defaultValue={current.q}
            placeholder="Search events, venues, categories…"
            className="h-10 w-full rounded-lg border border-input bg-background pl-9 pr-3 text-sm placeholder:text-muted-foreground focus-visible:border-ring"
          />
        </div>

        <div>
          <label htmlFor="filter-city" className="sr-only">
            City
          </label>
          <input
            id="filter-city"
            name="city"
            type="text"
            list="filter-city-options"
            defaultValue={current.city}
            maxLength={80}
            placeholder="Any city"
            className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm placeholder:text-muted-foreground focus-visible:border-ring"
          />
          <datalist id="filter-city-options">
            {cities.map((city) => (
              <option key={city} value={city} />
            ))}
          </datalist>
        </div>

        <div>
          <label htmlFor="filter-when" className="sr-only">
            Date range
          </label>
          <select
            id="filter-when"
            name="when"
            defaultValue={current.when}
            className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:border-ring"
          >
            {WHEN_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <Button type="submit" className="gap-2">
          <Filter className="size-4" /> Apply
        </Button>

        {current.category ? <input type="hidden" name="category" value={current.category} /> : null}
        {typeof current.lat === 'number' && typeof current.lng === 'number' ? (
          <>
            <input type="hidden" name="lat" value={current.lat} />
            <input type="hidden" name="lng" value={current.lng} />
            <input type="hidden" name="radius" value={current.radius} />
          </>
        ) : null}
      </form>

      <div className="mt-3">
        <LocationSearch filters={current} />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-4">
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <SlidersHorizontal className="size-3.5" /> Categories
        </span>
        <Link
          href={buildHref({ ...current, category: '' })}
          className={cn(
            'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
            !current.category
              ? 'border-primary bg-primary text-primary-foreground'
              : 'bg-background hover:bg-secondary',
          )}
        >
          All
        </Link>
        {categories.map((category) => (
          <Link
            key={category.id}
            href={buildHref({ ...current, category: category.slug })}
            className={cn(
              'flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
              current.category === category.slug
                ? 'border-primary bg-primary text-primary-foreground'
                : 'bg-background hover:bg-secondary',
            )}
          >
            <span className="size-1.5 rounded-full" style={{ backgroundColor: category.color }} />
            {category.name}
          </Link>
        ))}
        {hasFilters ? (
          <Link
            href="/events"
            className="ml-auto flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <X className="size-3" /> Clear
          </Link>
        ) : null}
      </div>
    </div>
  );
}

function buildHref(filters: {
  q: string;
  category: string;
  city: string;
  when: string;
  lat?: number;
  lng?: number;
  radius: number;
}) {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.category) params.set('category', filters.category);
  if (filters.city) params.set('city', filters.city);
  if (filters.when && filters.when !== 'all') params.set('when', filters.when);
  if (typeof filters.lat === 'number' && typeof filters.lng === 'number') {
    params.set('lat', String(filters.lat));
    params.set('lng', String(filters.lng));
    params.set('radius', String(filters.radius));
  }
  const query = params.toString();
  return query ? `/events?${query}` : '/events';
}
