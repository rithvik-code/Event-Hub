import Link from 'next/link';
import { ArrowUpDown, IndianRupee, MapPin, Search, SlidersHorizontal, X } from 'lucide-react';
import { LocationSearch } from '@/components/location-search';
import { Button } from '@/components/ui/button';
import { CategoryIcon } from '@/components/category-icon';
import { cn } from '@/lib/utils';

const WHEN_OPTIONS = [
  ['all', 'Any date'],
  ['today', 'Today'],
  ['tomorrow', 'Tomorrow'],
  ['weekend', 'This weekend'],
  ['week', 'Next 7 days'],
  ['month', 'Next 30 days'],
] as const;

const SORT_OPTIONS = [
  ['soonest', 'Soonest'],
  ['nearest', 'Nearest'],
  ['cheapest', 'Cheapest'],
  ['popular', 'Most popular'],
  ['recommended', 'Best for you'],
] as const;

const PRICE_OPTIONS = [
  ['', 'Any price'],
  ['free', 'Free'],
  ['500', 'Under ₹500'],
  ['1000', 'Under ₹1,000'],
  ['2000', 'Under ₹2,000'],
] as const;

type CurrentFilters = {
  q: string;
  category: string;
  city: string;
  when: string;
  lat?: number;
  lng?: number;
  radius: number;
  priceMax?: number;
  free?: boolean;
  sort: string;
  subcategory?: string;
};

export function FilterBar({
  categories,
  cities,
  current,
}: {
  categories: Array<{ id: string; name: string; slug: string; color: string }>;
  cities: string[];
  current: CurrentFilters;
}) {
  const hasFilters = Boolean(
    current.q ||
      current.category ||
      current.when !== 'all' ||
      current.priceMax ||
      current.free ||
      (typeof current.lat === 'number' && typeof current.lng === 'number'),
  );

  const priceKey = current.free ? 'free' : current.priceMax ? String(current.priceMax) : '';

  return (
    <div className="space-y-4">
      <form action="/events" className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <label htmlFor="event-search" className="sr-only">
            Search events
          </label>
          <input
            id="event-search"
            name="q"
            type="search"
            defaultValue={current.q}
            placeholder="Try “hackathons within 15 km under ₹1000 this weekend”"
            className="h-11 w-full rounded-xl border border-input bg-background pl-9 pr-3 text-sm placeholder:text-muted-foreground focus-visible:border-ring"
          />
        </div>
        <Button type="submit" className="h-11 gap-2 sm:px-6">
          <Search className="size-4" /> Search
        </Button>

        {current.category ? <input type="hidden" name="category" value={current.category} /> : null}
        {current.city ? <input type="hidden" name="city" value={current.city} /> : null}
        {current.when !== 'all' ? <input type="hidden" name="when" value={current.when} /> : null}
        {current.priceMax ? <input type="hidden" name="priceMax" value={current.priceMax} /> : null}
        {current.free ? <input type="hidden" name="free" value="1" /> : null}
        {current.sort && current.sort !== 'soonest' ? (
          <input type="hidden" name="sort" value={current.sort} />
        ) : null}
        {typeof current.lat === 'number' && typeof current.lng === 'number' ? (
          <>
            <input type="hidden" name="lat" value={current.lat} />
            <input type="hidden" name="lng" value={current.lng} />
            <input type="hidden" name="radius" value={current.radius} />
          </>
        ) : null}
      </form>

      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <MapPin className="size-3.5" /> City
        </span>
        <FilterChip
          href={buildHref({ ...current, city: 'all', lat: undefined, lng: undefined })}
          active={!current.city}
        >
          All cities
        </FilterChip>
        {cities.slice(0, 8).map((city) => (
          <FilterChip
            key={city}
            href={buildHref({ ...current, city, lat: undefined, lng: undefined })}
            active={current.city.toLowerCase() === city.toLowerCase()}
          >
            {city}
          </FilterChip>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <SlidersHorizontal className="size-3.5" /> When
        </span>
        {WHEN_OPTIONS.map(([value, label]) => (
          <FilterChip
            key={value}
            href={buildHref({ ...current, when: value })}
            active={current.when === value}
          >
            {label}
          </FilterChip>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <IndianRupee className="size-3.5" /> Price
        </span>
        {PRICE_OPTIONS.map(([value, label]) => (
          <FilterChip
            key={label}
            href={buildHref({
              ...current,
              free: value === 'free',
              priceMax: value && value !== 'free' ? Number(value) : undefined,
            })}
            active={priceKey === value}
          >
            {label}
          </FilterChip>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <ArrowUpDown className="size-3.5" /> Sort
        </span>
        {SORT_OPTIONS.map(([value, label]) => (
          <FilterChip
            key={value}
            href={buildHref({ ...current, sort: value })}
            active={(current.sort || 'soonest') === value}
          >
            {label}
          </FilterChip>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <SlidersHorizontal className="size-3.5" /> Category
        </span>
        <FilterChip href={buildHref({ ...current, category: '' })} active={!current.category}>
          Everything
        </FilterChip>
        {categories.map((category) => (
          <Link
            key={category.id}
            href={buildHref({ ...current, category: category.slug })}
            className={cn(
              'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
              current.category === category.slug
                ? 'border-primary bg-primary text-primary-foreground'
                : 'bg-background hover:bg-secondary',
            )}
          >
            <CategoryIcon slug={category.slug} className="size-3.5" />
            {category.name}
          </Link>
        ))}
        {hasFilters ? (
          <Link
            href={buildHref({
              q: '',
              category: '',
              city: current.city || 'all',
              when: 'all',
              radius: current.radius,
              sort: 'soonest',
            })}
            className="ml-auto flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <X className="size-3" /> Clear filters
          </Link>
        ) : null}
      </div>

      <LocationSearch filters={current} className="bg-secondary/30" />
    </div>
  );
}

function FilterChip({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
        active ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-secondary',
      )}
    >
      {children}
    </Link>
  );
}

function buildHref(filters: Partial<CurrentFilters> & { city?: string }) {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.category) params.set('category', filters.category);
  if (filters.subcategory) params.set('subcategory', filters.subcategory);
  if (filters.city) params.set('city', filters.city);
  if (filters.when && filters.when !== 'all') params.set('when', filters.when);
  if (filters.free) params.set('free', '1');
  if (!filters.free && filters.priceMax) params.set('priceMax', String(filters.priceMax));
  if (filters.sort && filters.sort !== 'soonest') params.set('sort', filters.sort);
  if (typeof filters.lat === 'number' && typeof filters.lng === 'number') {
    params.set('lat', String(filters.lat));
    params.set('lng', String(filters.lng));
    params.set('radius', String(filters.radius ?? 25));
  }
  const query = params.toString();
  return query ? `/events?${query}` : '/events';
}
