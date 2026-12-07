import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { EventCardCompact } from '@/components/event-card';
import type { EventCardData } from '@/lib/events';

export function EventRail({
  title,
  subtitle,
  href,
  events,
  isPremium,
}: {
  title: string;
  subtitle?: string;
  href: string;
  events: EventCardData[];
  isPremium: boolean;
}) {
  if (events.length === 0) return null;

  return (
    <section className="container-page py-5 sm:py-6" aria-label={title}>
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h2>
          {subtitle ? <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p> : null}
        </div>
        <Link
          href={href}
          className="flex shrink-0 items-center gap-1 text-sm font-medium text-primary hover:underline"
        >
          See all <ArrowRight className="size-4" />
        </Link>
      </div>

      <div className="-mx-4 mt-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
        {events.map((event) => (
          <div key={event.id} className="w-[238px] shrink-0 snap-start sm:w-[260px]">
            <EventCardCompact event={event} isPremium={isPremium} />
          </div>
        ))}
      </div>
    </section>
  );
}
