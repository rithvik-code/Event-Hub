import type { Metadata } from 'next';
import Link from 'next/link';
import { addDays, endOfWeek, format, startOfWeek } from 'date-fns';
import { fromZonedTime, formatInTimeZone } from 'date-fns-tz';
import { CalendarDays, Lock, Sparkles } from 'lucide-react';
import { CalendarExplorer } from '@/components/calendar-explorer';
import { buttonVariants } from '@/components/ui/button';
import { calendarQuerySchema } from '@/lib/validation';
import { getCalendarEvents, getVipEventCount } from '@/lib/events';
import { getViewer } from '@/lib/guards';
import { DEFAULT_TIMEZONE, formatMonthLabel } from '@/lib/format';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Community calendar',
  description: 'Month, week, and list views of everything happening nearby. Free to browse.',
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function CalendarPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const nowKey = formatInTimeZone(new Date(), DEFAULT_TIMEZONE, 'yyyy-MM');
  const parsed = calendarQuerySchema.safeParse({
    month: first(params.month) ?? nowKey,
    view: first(params.view) ?? 'month',
    day: first(params.day),
  });
  const query = parsed.success
    ? parsed.data
    : { month: nowKey, view: 'month' as const, day: undefined };

  const [yearString, monthString] = (query.month ?? nowKey).split('-');
  const year = Number(yearString);
  const month = Number(monthString);
  const monthDate = new Date(year, month - 1, 1);

  const gridStart = startOfWeek(monthDate, { weekStartsOn: 0 });
  const gridEnd = endOfWeek(addDays(gridStart, 41), { weekStartsOn: 0 });
  const from = fromZonedTime(`${format(gridStart, 'yyyy-MM-dd')} 00:00:00`, DEFAULT_TIMEZONE);
  const to = fromZonedTime(`${format(gridEnd, 'yyyy-MM-dd')} 23:59:59`, DEFAULT_TIMEZONE);

  const { entitlement } = await getViewer();
  const isPremium = Boolean(entitlement?.isPremium);
  const [events, vipCount] = await Promise.all([
    getCalendarEvents(isPremium, from, to),
    isPremium ? Promise.resolve(0) : getVipEventCount(),
  ]);

  return (
    <div className="container-page py-10 sm:py-12">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Calendar</p>
          <h1 className="mt-2 text-3xl sm:text-4xl">{formatMonthLabel(year, month - 1)}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            A calm, accessible view of everything nearby. Use arrow keys to move around the month;
            select a day to see what’s on.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/events" className={cn(buttonVariants({ variant: 'outline' }), 'gap-2')}>
            <CalendarDays className="size-4" /> Browse cards
          </Link>
          {!isPremium ? (
            <Link href="/pricing?locked=vip" className={cn(buttonVariants({ variant: 'vip' }), 'gap-2')}>
              <Lock className="size-4" /> Unlock VIP
            </Link>
          ) : (
            <span className="flex items-center gap-1.5 rounded-lg bg-vip-soft px-3 py-2 text-sm font-medium text-vip">
              <Sparkles className="size-4" /> VIP events included
            </span>
          )}
        </div>
      </div>

      {!isPremium && vipCount > 0 ? (
        <div className="mt-5 flex items-start gap-3 rounded-2xl border border-vip/25 bg-vip-soft/50 p-4 text-sm">
          <Lock className="mt-0.5 size-4 shrink-0 text-vip" />
          <p className="text-muted-foreground">
            <span className="font-semibold text-foreground">
              {vipCount} members-only {vipCount === 1 ? 'event is' : 'events are'} not shown here.
            </span>{' '}
            VIP events are removed on the server for free accounts, not just hidden in the browser.{' '}
            <Link href="/pricing" className="font-medium text-primary underline underline-offset-2">
              Learn about Premium
            </Link>
            .
          </p>
        </div>
      ) : null}

      <div className="mt-6">
        <CalendarExplorer
          events={events}
          year={year}
          month={month}
          initialDay={query.day}
          initialView={query.view}
          timezone={DEFAULT_TIMEZONE}
        />
      </div>
    </div>
  );
}
