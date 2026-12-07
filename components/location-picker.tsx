'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, ChevronDown, Crosshair, Loader2, MapPin, Search, X } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import {
  clearLocationAction,
  detectDeviceLocationAction,
  setCityAction,
  suggestLocationsAction,
} from '@/app/actions/location';
import type { CitySummary, LocationSuggestion, ViewerLocation } from '@/lib/location';
import { cn } from '@/lib/utils';

function geolocationMessage(error: GeolocationPositionError) {
  switch (error.code) {
    case error.PERMISSION_DENIED:
      return 'Location permission was denied. Allow it in your browser settings, or pick a city below.';
    case error.POSITION_UNAVAILABLE:
      return 'Your device could not determine a location. Pick a city below instead.';
    case error.TIMEOUT:
      return 'Location took too long. Try again, or pick a city below.';
    default:
      return 'Location is unavailable right now. Pick a city below instead.';
  }
}

export function LocationPicker({
  location,
  cities,
  className,
}: {
  location: ViewerLocation | null;
  cities: CitySummary[];
  className?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<LocationSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const requestId = useRef(0);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setSuggestions([]);
      setError(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setSearching(false);
      return;
    }

    const id = ++requestId.current;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const results = await suggestLocationsAction(trimmed);
        if (requestId.current === id) setSuggestions(results);
      } catch {
        if (requestId.current === id) setSuggestions([]);
      } finally {
        if (requestId.current === id) setSearching(false);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [query, open]);

  function choose(suggestion: LocationSuggestion) {
    setError(null);
    startTransition(async () => {
      const result = await setCityAction({
        city: suggestion.city,
        region: suggestion.region,
        country: suggestion.country,
        lat: suggestion.lat ?? undefined,
        lng: suggestion.lng ?? undefined,
      });
      if (result.ok) {
        setOpen(false);
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  function locate() {
    setError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('This browser does not support location. Pick a city below instead.');
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        startTransition(async () => {
          const result = await detectDeviceLocationAction({
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          });
          setLocating(false);
          if (result.ok) {
            setOpen(false);
            router.refresh();
          } else {
            setError(result.error);
          }
        });
      },
      (geoError) => {
        setLocating(false);
        setError(geolocationMessage(geoError));
      },
      { enableHighAccuracy: false, timeout: 12_000, maximumAge: 5 * 60_000 },
    );
  }

  function clear() {
    setError(null);
    startTransition(async () => {
      await clearLocationAction();
      setOpen(false);
      router.refresh();
    });
  }

  const busy = pending || locating;
  const active = Boolean(location?.city);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          className={cn(
            'inline-flex h-9 max-w-[13rem] items-center gap-1.5 rounded-lg border border-transparent px-2.5 text-sm font-medium transition-colors hover:bg-secondary/70',
            className,
          )}
          aria-label={active ? `Change location, currently ${location?.label}` : 'Choose your location'}
        >
          <MapPin className="size-4 shrink-0 text-primary" aria-hidden />
          <span className="truncate">{active ? location?.label : 'Choose location'}</span>
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        </button>
      </DialogTrigger>

      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Where are you looking?</DialogTitle>
          <DialogDescription>
            Pick a city so every list is sorted around you. Your exact coordinates are never stored.
          </DialogDescription>
        </DialogHeader>

        <Button type="button" onClick={locate} disabled={busy} className="h-11 w-full justify-start gap-2">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Crosshair className="size-4" />}
          {locating ? 'Finding your city…' : 'Use my current location'}
        </Button>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search for a city…"
            className="h-10 w-full rounded-lg border border-input bg-background pl-9 pr-9 text-sm placeholder:text-muted-foreground focus-visible:border-ring"
            autoComplete="off"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
              aria-label="Clear city search"
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>

        {error ? (
          <p role="alert" className="rounded-lg bg-warning-soft px-3 py-2 text-xs leading-5 text-warning">
            {error}
          </p>
        ) : null}

        <div className="-mx-1 max-h-72 overflow-y-auto px-1">
          {query.trim().length >= 2 ? (
            searching && suggestions.length === 0 ? (
              <p className="flex items-center gap-2 px-2 py-6 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Searching cities…
              </p>
            ) : suggestions.length > 0 ? (
              <ul className="space-y-1">
                {suggestions.map((suggestion) => (
                  <li key={`${suggestion.city}-${suggestion.region}-${suggestion.source}`}>
                    <button
                      type="button"
                      onClick={() => choose(suggestion)}
                      disabled={busy}
                      className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-secondary disabled:opacity-60"
                    >
                      <MapPin className="size-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{suggestion.city}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {suggestion.region || suggestion.country || 'City'}
                        </span>
                      </span>
                      {typeof suggestion.count === 'number' ? (
                        <span className="shrink-0 rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-semibold text-primary">
                          {suggestion.count} {suggestion.count === 1 ? 'event' : 'events'}
                        </span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-2 py-6 text-sm text-muted-foreground">
                No city matched “{query.trim()}”. Try a different spelling.
              </p>
            )
          ) : (
            <div>
              <p className="px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Cities with events
              </p>
              <ul className="space-y-1">
                {cities.slice(0, 8).map((city) => {
                  const selected =
                    active && location?.city.toLowerCase() === city.city.toLowerCase();
                  return (
                    <li key={`${city.city}-${city.region}`}>
                      <button
                        type="button"
                        onClick={() =>
                          choose({
                            city: city.city,
                            region: city.region,
                            country: '',
                            label: city.city,
                            lat: city.lat,
                            lng: city.lng,
                            count: city.count,
                            source: 'local',
                          })
                        }
                        disabled={busy}
                        className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-secondary disabled:opacity-60"
                      >
                        <MapPin className="size-4 shrink-0 text-muted-foreground" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{city.city}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {city.region || 'Nearby'}
                          </span>
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground">{city.count}</span>
                        {selected ? <Check className="size-4 shrink-0 text-primary" /> : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t pt-3">
          <p className="text-[11px] leading-4 text-muted-foreground">
            Saved on this device only. Change it any time.
          </p>
          {active ? (
            <Button type="button" variant="ghost" size="sm" onClick={clear} disabled={busy}>
              Clear
            </Button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
