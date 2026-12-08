import Link from 'next/link';
import Image from 'next/image';
import { Clock3, Lock, MapPin, Star, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { SaveButton } from '@/components/save-button';
import { VipBadge } from '@/components/subscription-badge';
import { formatEventDate, formatEventTime } from '@/lib/format';
import { formatDistanceMiles } from '@/lib/geo';
import { cn } from '@/lib/utils';
import type { EventCardData } from '@/lib/events';

function formatMoney(value: number, currency: string): string {
  if (currency === 'INR') {
    return `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(value)}`;
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency || 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

export function priceLabel(event: EventCardData): string | null {
  if (event.priceMin === 0 && event.priceMax === 0) return 'Free';
  if (event.priceMin === null && event.priceMax === null) return null;
  const min = event.priceMin ?? event.priceMax;
  const max = event.priceMax ?? event.priceMin;
  if (min === null || max === null) return null;
  if (min === max) return formatMoney(min, event.currency);
  return `${formatMoney(min, event.currency)}–${formatMoney(max, event.currency)}`;
}

const AVAILABILITY_LABEL: Record<string, string> = {
  SOLD_OUT: 'Sold out',
  WAITLIST: 'Waitlist',
  POSTPONED: 'Postponed',
};

export function CalendarTile({ date, timezone }: { date: string; timezone: string }) {
  const d = new Date(date);
  const month = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: timezone }).format(d);
  const day = new Intl.DateTimeFormat('en-US', { day: 'numeric', timeZone: timezone }).format(d);
  return (
    <span className="flex size-12 flex-col items-center justify-center rounded-xl border border-white/20 bg-black/40 text-white shadow-sm backdrop-blur-md">
      <span className="text-[9px] font-semibold uppercase tracking-[0.12em] text-white/75">{month}</span>
      <span className="text-lg font-semibold leading-none">{day}</span>
    </span>
  );
}

export function EventCard({
  event,
  isPremium,
}: {
  event: EventCardData;
  isPremium: boolean;
  isAuthenticated: boolean;
  isVerified?: boolean;
  devBilling?: boolean;
}) {
  const full = event.capacity !== null && event.goingCount >= event.capacity;

  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-2xl border bg-card shadow-soft transition-all duration-300 hover:-translate-y-1 hover:shadow-lift">
      <div className="relative aspect-[16/10] overflow-hidden bg-secondary">
        <Link href={`/events/${event.slug}`} tabIndex={-1} aria-hidden="true" className="block size-full">
          {event.heroImageUrl ? (
            <Image
              src={event.heroImageUrl}
              alt=""
              fill
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
              className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
            />
          ) : (
            <div
              className="size-full"
              style={{
                background: `linear-gradient(135deg, ${event.category.color}33, ${event.category.color}99), radial-gradient(circle at 75% 20%, white 0%, transparent 45%)`,
              }}
            />
          )}
        </Link>
        <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/50 to-transparent" />
        <div className="absolute left-3 top-3">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/40 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-md">
            <span className="size-1.5 rounded-full" style={{ backgroundColor: event.category.color }} />
            {event.category.name}
          </span>
        </div>
        <div className="absolute right-3 top-3">
          <SaveButton eventId={event.id} isPremium={isPremium} />
        </div>
        <div className="absolute bottom-3 left-3 flex items-end gap-2">
          <CalendarTile date={event.startAt} timezone={event.timezone} />
          {event.isVip ? <VipBadge /> : null}
        </div>
      </div>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <Clock3 className="size-3.5" />
            {formatEventTime(event.startAt, event.endAt, event.timezone)}
          </span>
          <span className="flex items-center gap-1.5">
            <MapPin className="size-3.5" />
            {event.venue.city}
          </span>
          {typeof event.distanceMiles === 'number' ? (
            <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[10px] font-semibold text-primary">
              {formatDistanceMiles(event.distanceMiles)} away
            </span>
          ) : null}
        </div>

        <h3 className="mt-2 text-[17px] font-semibold leading-snug tracking-[-0.015em]">
          <Link href={`/events/${event.slug}`} className="line-clamp-2 hover:text-primary">
            {event.title}
          </Link>
        </h3>
        {event.summary && event.summary !== event.title ? (
          <p className="mt-1.5 line-clamp-2 text-sm leading-6 text-muted-foreground">{event.summary}</p>
        ) : null}
        {event.sourceName ? (
          <p className="mt-1.5 text-[11px] text-muted-foreground/80">Listed via {event.sourceName}</p>
        ) : null}
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {event.subcategory ? (
            <span className="rounded-full border bg-secondary/50 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              {event.subcategory}
            </span>
          ) : null}
          {priceLabel(event) ? (
            <span className="rounded-full border border-primary/20 bg-primary-soft px-2 py-0.5 text-[10px] font-semibold text-primary">
              {priceLabel(event)}
            </span>
          ) : null}
          {AVAILABILITY_LABEL[event.availability] ? (
            <Badge variant="warning" className="px-2 py-0 text-[10px]">
              {AVAILABILITY_LABEL[event.availability]}
            </Badge>
          ) : null}
        </div>

        <div className="mt-auto flex items-center justify-between gap-3 border-t pt-3.5">
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Users className="size-3.5" />
            {event.capacity ? (
              <>
                {event.goingCount}/{event.capacity} going
              </>
            ) : (
              <>{event.goingCount} going</>
            )}
          </span>

          {isPremium ? (
            <Link
              href={`/events/${event.slug}`}
              className={cn(buttonVariants({ size: 'sm' }), 'gap-1.5')}
            >
              {full ? 'Join waitlist' : 'RSVP'}
            </Link>
          ) : (
            <Link
              href="/pricing?locked=rsvp"
              className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'gap-1.5')}
            >
              <Lock className="size-3.5" /> Premium
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}

/**
 * Compact card used inside horizontal rails on the home page. Deliberately
 * light on detail: date, category, title, venue, time.
 */
export function EventCardCompact({
  event,
  isPremium,
}: {
  event: EventCardData;
  isPremium: boolean;
}) {
  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-xl border bg-card shadow-soft transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lift">
      <Link
        href={`/events/${event.slug}`}
        className="relative block aspect-[16/10] overflow-hidden bg-secondary"
        tabIndex={-1}
        aria-hidden="true"
      >
        {event.heroImageUrl ? (
          <Image
            src={event.heroImageUrl}
            alt=""
            fill
            sizes="280px"
            className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
          />
        ) : (
          <div
            className="size-full"
            style={{
              background: `linear-gradient(135deg, ${event.category.color}33, ${event.category.color}99)`,
            }}
          />
        )}
        <span className="absolute left-2 top-2 rounded-md bg-black/65 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-white backdrop-blur">
          {formatEventDate(event.startAt, event.timezone)}
        </span>
        {event.isVip ? (
          <span className="absolute right-2 top-2 rounded-md bg-vip px-2 py-1 text-[10px] font-semibold text-vip-foreground">
            VIP
          </span>
        ) : null}
      </Link>

      <div className="flex flex-1 flex-col p-3">
        <p
          className="text-[11px] font-semibold uppercase tracking-wide"
          style={{ color: event.category.color }}
        >
          {event.category.name}
        </p>
        <h3 className="mt-1 line-clamp-2 text-sm font-semibold leading-snug">
          <Link href={`/events/${event.slug}`} className="hover:text-primary">
            {event.title}
          </Link>
        </h3>
        <p className="mt-1.5 flex items-center gap-1 text-xs text-muted-foreground">
          <MapPin className="size-3 shrink-0" />
          <span className="truncate">{event.venue.name}</span>
        </p>
        <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
          <Clock3 className="size-3 shrink-0" />
          <span className="truncate">
            {formatEventTime(event.startAt, event.endAt, event.timezone)}
            {typeof event.distanceMiles === 'number'
              ? ` · ${formatDistanceMiles(event.distanceMiles)}`
              : ''}
          </span>
        </p>
        {priceLabel(event) ? (
          <p className="mt-1 text-[11px] font-semibold text-primary">{priceLabel(event)}</p>
        ) : null}
        {!isPremium ? (
          <p className="mt-auto pt-2 text-[11px] text-muted-foreground/80">
            Free to browse · Premium to RSVP
          </p>
        ) : null}
      </div>
    </article>
  );
}

export function EventRow({ event, isPremium }: { event: EventCardData; isPremium: boolean }) {
  return (
    <div className="group flex gap-3 rounded-xl border bg-card p-3 transition-colors hover:border-primary/30 hover:bg-primary-soft/30">
      <div className="flex w-14 shrink-0 flex-col items-center justify-center rounded-lg bg-secondary py-2 text-center">
        <span className="text-[10px] font-semibold uppercase text-muted-foreground">
          {new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: event.timezone }).format(
            new Date(event.startAt),
          )}
        </span>
        <span className="text-xl font-semibold leading-tight">
          {new Intl.DateTimeFormat('en-US', { day: 'numeric', timeZone: event.timezone }).format(
            new Date(event.startAt),
          )}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span
            className="size-2 shrink-0 rounded-full"
            style={{ backgroundColor: event.category.color }}
            aria-hidden
          />
          <span className="truncate text-xs font-medium text-muted-foreground">{event.category.name}</span>
          {event.isVip ? (
            <Badge variant="vip" className="ml-auto shrink-0 px-2 py-0 text-[10px]">
              <Star className="size-2.5 fill-current" /> VIP
            </Badge>
          ) : null}
        </div>
        <Link href={`/events/${event.slug}`} className="mt-0.5 block truncate font-medium hover:text-primary">
          {event.title}
        </Link>
        <p className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
          <span>{formatEventDate(event.startAt, event.timezone)}</span>
          <span aria-hidden>·</span>
          <span>{formatEventTime(event.startAt, event.endAt, event.timezone)}</span>
          {isPremium ? null : <Lock className="size-3" aria-label="Premium RSVP" />}
        </p>
      </div>
    </div>
  );
}
