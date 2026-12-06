'use client';

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  addDays,
  addMonths,
  addWeeks,
  endOfWeek,
  format,
  isSameMonth,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, MapPin, Star } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { EmptyState } from '@/components/empty-state';
import { formatEventTime, formatMonthLabel } from '@/lib/format';
import type { EventCardData } from '@/lib/events';
import { cn } from '@/lib/utils';

type View = 'month' | 'week' | 'list';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function keyFor(date: Date) {
  return format(date, 'yyyy-MM-dd');
}

function eventKey(event: EventCardData) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: event.timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(event.startAt));
}

export function CalendarExplorer({
  events,
  year,
  month,
  initialDay,
  initialView,
  timezone,
}: {
  events: EventCardData[];
  year: number;
  month: number;
  initialDay?: string;
  initialView: View;
  timezone: string;
}) {
  const router = useRouter();
  const monthDate = new Date(year, month - 1, 1);
  const initialSelected = initialDay
    ? new Date(`${initialDay}T12:00:00`)
    : isSameMonth(new Date(), monthDate)
      ? new Date()
      : monthDate;
  const [selected, setSelected] = useState(initialSelected);
  const [view, setView] = useState<View>(initialView);
  const dayRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const grouped = useMemo(() => {
    const map = new Map<string, EventCardData[]>();
    for (const event of events) {
      const key = eventKey(event);
      map.set(key, [...(map.get(key) ?? []), event]);
    }
    for (const list of map.values()) {
      list.sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());
    }
    return map;
  }, [events]);

  const selectedKey = keyFor(selected);
  const selectedEvents = grouped.get(selectedKey) ?? [];

  const gridStart = startOfWeek(startOfMonth(monthDate), { weekStartsOn: 0 });
  const days = Array.from({ length: 42 }, (_, index) => addDays(gridStart, index));

  const weekStart = startOfWeek(selected, { weekStartsOn: 0 });
  const weekDays = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));

  const monthHref = (date: Date, nextView: View = view) => {
    const params = new URLSearchParams();
    params.set('month', format(date, 'yyyy-MM'));
    if (nextView !== 'month') params.set('view', nextView);
    return `/calendar?${params.toString()}`;
  };

  function changeView(next: View) {
    setView(next);
    const params = new URLSearchParams();
    params.set('month', format(monthDate, 'yyyy-MM'));
    if (next !== 'month') params.set('view', next);
    if (next === 'week') params.set('day', keyFor(selected));
    router.replace(`/calendar?${params.toString()}`, { scroll: false });
  }

  function moveSelection(next: Date) {
    setSelected(next);
    const key = keyFor(next);
    requestAnimationFrame(() => dayRefs.current.get(key)?.focus());
  }

  function onGridKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, date: Date) {
    const deltas: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    const delta = deltas[event.key];
    if (delta) {
      event.preventDefault();
      moveSelection(addDays(date, delta));
      return;
    }
    if (event.key === 'Home') {
      event.preventDefault();
      moveSelection(startOfWeek(date, { weekStartsOn: 0 }));
    }
    if (event.key === 'End') {
      event.preventDefault();
      moveSelection(endOfWeek(date, { weekStartsOn: 0 }));
    }
    if (event.key === 'PageUp' || event.key === 'PageDown') {
      event.preventDefault();
      const target = addMonths(date, event.key === 'PageUp' ? -1 : 1);
      router.push(monthHref(target));
    }
  }

  return (
    <div>
      <div className="flex flex-col gap-4 rounded-2xl border bg-card p-4 shadow-soft sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="flex items-center rounded-lg border bg-background">
              <Link
                href={monthHref(addMonths(monthDate, -1))}
                className="flex size-9 items-center justify-center rounded-l-lg hover:bg-secondary"
                aria-label="Previous month"
              >
                <ChevronLeft className="size-4" />
              </Link>
              <span className="min-w-[10rem] px-2 text-center text-sm font-semibold">
                {formatMonthLabel(year, month - 1)}
              </span>
              <Link
                href={monthHref(addMonths(monthDate, 1))}
                className="flex size-9 items-center justify-center rounded-r-lg hover:bg-secondary"
                aria-label="Next month"
              >
                <ChevronRight className="size-4" />
              </Link>
            </div>
            <Button variant="outline" size="sm" onClick={() => moveSelection(new Date())}>
              Today
            </Button>
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-secondary p-1" role="tablist" aria-label="Calendar view">
            {(['month', 'week', 'list'] as const).map((option) => (
              <button
                key={option}
                type="button"
                role="tab"
                aria-selected={view === option}
                onClick={() => changeView(option)}
                className={cn(
                  'rounded-md px-3 py-1.5 text-sm font-medium capitalize transition-colors',
                  view === option ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {option}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-primary" /> Events
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-vip" /> VIP (Premium)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full border-2 border-primary" /> Today
          </span>
        </div>

        {/* Mobile agenda */}
        <div className="md:hidden">
          {events.length > 0 ? (
            <div className="space-y-6">
              {Array.from(grouped.entries())
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([key, dayEvents]) => (
                  <section key={key} aria-label={format(new Date(`${key}T12:00:00`), 'EEEE, MMMM d')}>
                    <h2 className="sticky top-16 z-10 -mx-1 bg-card/95 px-1 py-2 text-sm font-semibold text-muted-foreground backdrop-blur">
                      {format(new Date(`${key}T12:00:00`), 'EEEE, MMMM d')}
                    </h2>
                    <div className="mt-2 space-y-2">
                      {dayEvents.map((event) => (
                        <AgendaItem key={event.id} event={event} />
                      ))}
                    </div>
                  </section>
                ))}
            </div>
          ) : (
            <EmptyState
              title="No events in this range"
              description="Try the next month or browse all events."
              actionLabel="Browse all events"
              actionHref="/events"
            />
          )}
        </div>

        {/* Desktop month grid */}
        {view === 'month' ? (
          <div className="hidden md:block">
            <div className="grid grid-cols-7 border-b pb-2 text-center text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
              {WEEKDAYS.map((day) => (
                <div key={day} className="py-2">
                  {day}
                </div>
              ))}
            </div>
            <div role="grid" aria-label={`${formatMonthLabel(year, month - 1)} calendar`} className="mt-1 grid grid-cols-7 gap-1.5">
              {days.map((date) => {
                const key = keyFor(date);
                const dayEvents = grouped.get(key) ?? [];
                const selectedDay = key === selectedKey;
                const inMonth = isSameMonth(date, monthDate);
                const today = key === keyFor(new Date());
                const hasVip = dayEvents.some((event) => event.isVip);

                return (
                  <div role="gridcell" key={key} className="min-h-[92px]">
                    <button
                      type="button"
                      ref={(node) => {
                        if (node) dayRefs.current.set(key, node);
                        else dayRefs.current.delete(key);
                      }}
                      tabIndex={selectedDay ? 0 : -1}
                      aria-pressed={selectedDay}
                      aria-label={`${format(date, 'EEEE, MMMM d')}${dayEvents.length ? `, ${dayEvents.length} events` : ', no events'}`}
                      onClick={() => setSelected(date)}
                      onKeyDown={(event) => onGridKeyDown(event, date)}
                      className={cn(
                        'flex h-full min-h-[92px] w-full flex-col rounded-xl border p-2 text-left transition-colors',
                        selectedDay
                          ? 'border-primary bg-primary-soft/60 ring-1 ring-primary/20'
                          : 'border-transparent hover:border-border hover:bg-secondary/40',
                        !inMonth && 'opacity-45',
                      )}
                    >
                      <span className="flex items-center justify-between">
                        <span
                          className={cn(
                            'flex size-7 items-center justify-center rounded-full text-xs font-semibold',
                            today ? 'bg-primary text-primary-foreground' : 'text-foreground',
                          )}
                        >
                          {format(date, 'd')}
                        </span>
                        {dayEvents.length > 0 ? (
                          <span className="text-[10px] font-medium text-muted-foreground">
                            {dayEvents.length}
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-1 flex flex-1 flex-col gap-1 overflow-hidden">
                        {dayEvents.slice(0, 2).map((event) => (
                          <span
                            key={event.id}
                            className={cn(
                              'truncate rounded px-1.5 py-0.5 text-[10px] font-medium',
                              event.isVip ? 'bg-vip-soft text-vip' : 'bg-primary/10 text-primary',
                            )}
                          >
                            {event.title}
                          </span>
                        ))}
                        {dayEvents.length > 2 ? (
                          <span className="px-1 text-[10px] text-muted-foreground">
                            +{dayEvents.length - 2} more
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-1 flex items-center gap-1">
                        {dayEvents.slice(0, 4).map((event) => (
                          <span
                            key={event.id}
                            className={cn('size-1.5 rounded-full', event.isVip ? 'bg-vip' : 'bg-primary')}
                          />
                        ))}
                        {hasVip ? <Star className="ml-auto size-2.5 fill-vip text-vip" /> : null}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* Desktop week view */}
        {view === 'week' ? (
          <div className="hidden md:block">
            <div className="mb-3 flex items-center justify-between">
              <Button
                variant="outline"
                size="sm"
                onClick={() => moveSelection(addWeeks(selected, -1))}
                className="gap-1"
              >
                <ChevronLeft className="size-4" /> Previous week
              </Button>
              <span className="text-sm font-semibold">
                {format(weekStart, 'MMM d')} – {format(addDays(weekStart, 6), 'MMM d, yyyy')}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => moveSelection(addWeeks(selected, 1))}
                className="gap-1"
              >
                Next week <ChevronRight className="size-4" />
              </Button>
            </div>
            <div className="grid grid-cols-7 gap-2">
              {weekDays.map((date) => {
                const key = keyFor(date);
                const dayEvents = grouped.get(key) ?? [];
                return (
                  <div
                    key={key}
                    className={cn(
                      'min-h-[260px] rounded-xl border p-2',
                      key === keyFor(new Date()) ? 'border-primary/40 bg-primary-soft/30' : 'bg-background',
                    )}
                  >
                    <p className="px-1 text-xs font-semibold text-muted-foreground">
                      {format(date, 'EEE')} <span className="text-foreground">{format(date, 'd')}</span>
                    </p>
                    <div className="mt-2 space-y-1.5">
                      {dayEvents.map((event) => (
                        <Link
                          key={event.id}
                          href={`/events/${event.slug}`}
                          className={cn(
                            'block rounded-lg border p-1.5 text-[11px] font-medium leading-tight transition-colors hover:border-primary/40',
                            event.isVip ? 'border-vip/25 bg-vip-soft/60 text-vip' : 'bg-card text-foreground',
                          )}
                        >
                          <span className="block text-[10px] text-muted-foreground">
                            {formatEventTime(event.startAt, event.endAt, timezone).split('–')[0]}
                          </span>
                          <span className="line-clamp-2">{event.title}</span>
                        </Link>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* List view */}
        {view === 'list' ? (
          <div className="hidden md:block">
            {events.length > 0 ? (
              <div className="divide-y">
                {events.map((event) => (
                  <div key={event.id} className="py-2">
                    <AgendaItem event={event} />
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                title="No events this month"
                description="Try the next month or browse all events."
                actionLabel="Browse all events"
                actionHref="/events"
              />
            )}
          </div>
        ) : null}
      </div>

      {/* Selected day panel (desktop) */}
      {view === 'month' ? (
        <div className="mt-5 hidden rounded-2xl border bg-card p-5 shadow-soft md:block">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold">{format(selected, 'EEEE, MMMM d')}</h2>
              <p className="text-sm text-muted-foreground">
                {selectedEvents.length ? `${selectedEvents.length} events` : 'Nothing scheduled'}
              </p>
            </div>
            <Link
              href={`/events?when=week`}
              className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'gap-1.5')}
            >
              <CalendarDays className="size-3.5" /> Browse week
            </Link>
          </div>
          <div className="mt-4 space-y-2">
            {selectedEvents.length ? (
              selectedEvents.map((event) => <AgendaItem key={event.id} event={event} />)
            ) : (
              <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                A rare quiet day. Try another day, or{' '}
                <Link href="/events" className="text-primary underline underline-offset-2">
                  browse everything
                </Link>
                .
              </p>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function AgendaItem({ event }: { event: EventCardData }) {
  return (
    <Link
      href={`/events/${event.slug}`}
      className="group flex items-center gap-3 rounded-xl border bg-background p-3 transition-colors hover:border-primary/30 hover:bg-primary-soft/30"
    >
      <span
        className="size-2.5 shrink-0 rounded-full"
        style={{ backgroundColor: event.isVip ? 'hsl(var(--vip))' : event.category.color }}
        aria-hidden
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-xs font-medium text-muted-foreground">{event.category.name}</span>
          {event.isVip ? (
            <Badge variant="vip" className="px-1.5 py-0 text-[10px]">
              <Star className="size-2.5 fill-current" /> VIP
            </Badge>
          ) : null}
        </div>
        <p className="mt-0.5 truncate text-sm font-semibold group-hover:text-primary">{event.title}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <Clock3 className="size-3" /> {formatEventTime(event.startAt, event.endAt, event.timezone)}
          </span>
          <span className="flex items-center gap-1">
            <MapPin className="size-3" /> {event.venue.name}
          </span>
        </p>
      </div>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
    </Link>
  );
}
