'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Crosshair, Loader2, MapPin, X } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type Filters = {
  q: string;
  category: string;
  city: string;
  when: string;
  lat?: number;
  lng?: number;
  radius: number;
  priceMax?: number;
  free?: boolean;
  sort?: string;
  subcategory?: string;
};

/** Presets in kilometres; the app stores miles because distance maths is in miles. */
const RADIUS_OPTIONS = [1, 5, 10, 25, 50, 100] as const;
const KM_PER_MILE = 1.609344;

function milesFor(km: number) {
  return Math.max(1, Math.round(km / KM_PER_MILE));
}

function kmFor(miles: number) {
  return Math.round(miles * KM_PER_MILE);
}

function buildHref(filters: Filters, coords?: { lat: number; lng: number }, radius?: number) {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.category) params.set('category', filters.category);
  if (filters.subcategory) params.set('subcategory', filters.subcategory);
  // A radius search is centered on the device, so it must not also be pinned to
  // a saved city (which would AND the two filters together and hide results).
  if (filters.city && !coords) params.set('city', filters.city);
  if (filters.when && filters.when !== 'all') params.set('when', filters.when);
  if (filters.free) params.set('free', '1');
  if (!filters.free && filters.priceMax) params.set('priceMax', String(filters.priceMax));
  if (filters.sort && filters.sort !== 'soonest') params.set('sort', filters.sort);

  if (coords) {
    // ~110 m precision is plenty for a radius search and keeps the URL from
    // carrying an unnecessarily exact home location.
    params.set('lat', coords.lat.toFixed(3));
    params.set('lng', coords.lng.toFixed(3));
    params.set('radius', String(radius ?? filters.radius));
  }

  const query = params.toString();
  return query ? `/events?${query}` : '/events';
}

function geolocationMessage(error: GeolocationPositionError) {
  switch (error.code) {
    case error.PERMISSION_DENIED:
      return 'Location permission was denied. Allow it in your browser settings, or search by neighborhood instead.';
    case error.POSITION_UNAVAILABLE:
      return 'Your device could not determine a location. Try again, or search by neighborhood.';
    case error.TIMEOUT:
      return 'Location took too long. Try again, or search by neighborhood.';
    default:
      return 'Location is unavailable right now. Search by neighborhood instead.';
  }
}

export function LocationSearch({
  filters,
  className,
}: {
  filters: Filters;
  className?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [locating, setLocating] = useState(false);
  const [radius, setRadius] = useState(() =>
    RADIUS_OPTIONS.some((km) => milesFor(km) === filters.radius) ? filters.radius : milesFor(25),
  );
  const [error, setError] = useState<string | null>(null);
  const active = typeof filters.lat === 'number' && typeof filters.lng === 'number';

  function locate() {
    setError(null);

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('This browser does not support location. Search by neighborhood instead.');
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        const coords = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        };
        startTransition(() => {
          router.push(buildHref(filters, coords, radius));
        });
      },
      (geoError) => {
        setLocating(false);
        setError(geolocationMessage(geoError));
      },
      { enableHighAccuracy: false, timeout: 12_000, maximumAge: 5 * 60_000 },
    );
  }

  return (
    <div className={cn('rounded-xl border bg-background/70 p-3 sm:p-4', className)}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
            <Crosshair className="size-4" />
          </span>
          <div>
            <p className="text-sm font-medium">
              {active ? `Showing events within ${kmFor(filters.radius)} km` : 'Find events near you'}
            </p>
            <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
              {active
                ? 'Your coordinates are used for this search only and are never stored.'
                : 'Uses your device location for this search only. Nothing is saved to your account.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="location-radius" className="sr-only">
            Search radius
          </label>
          <select
            id="location-radius"
            value={radius}
            onChange={(event) => {
              const next = Number(event.target.value);
              setRadius(next);
              if (active && filters.lat !== undefined && filters.lng !== undefined) {
                startTransition(() => {
                  router.push(
                    buildHref(filters, { lat: filters.lat as number, lng: filters.lng as number }, next),
                  );
                });
              }
            }}
            className="h-9 rounded-lg border border-input bg-background px-2.5 text-sm focus-visible:border-ring"
          >
            {RADIUS_OPTIONS.map((option) => (
              <option key={option} value={milesFor(option)}>
                Within {option} km
              </option>
            ))}
          </select>

          {active ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={locate}
                disabled={locating || pending}
                className="gap-1.5"
              >
                {locating || pending ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <MapPin className="size-3.5" />
                )}
                Update
              </Button>
              <Link
                href={buildHref({ ...filters, lat: undefined, lng: undefined })}
                className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'gap-1')}
              >
                <X className="size-3.5" /> Entire city
              </Link>
            </>
          ) : (
            <Button
              type="button"
              size="sm"
              onClick={locate}
              disabled={locating || pending}
              className="gap-1.5"
            >
              {locating || pending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Crosshair className="size-3.5" />
              )}
              {locating ? 'Locating…' : 'Use my location'}
            </Button>
          )}
        </div>
      </div>

      {error ? (
        <p role="alert" className="mt-3 rounded-lg bg-warning-soft px-3 py-2 text-xs leading-5 text-warning">
          {error}
        </p>
      ) : null}
      <p className="sr-only" role="status" aria-live="polite">
        {locating ? 'Requesting your location' : active ? `Showing events within ${kmFor(filters.radius)} km` : ''}
      </p>
    </div>
  );
}
