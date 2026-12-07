import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, CalendarDays, Check, Clock3, MapPin, Search, Sparkles, Star, Users } from 'lucide-react';
import { EventCard } from '@/components/event-card';
import { CategoryIcon } from '@/components/category-icon';
import { LocationSearch } from '@/components/location-search';
import { LockedFeature } from '@/components/locked-feature';
import { buttonVariants } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { formatEventDate, formatEventTime } from '@/lib/format';
import { getFeaturedEvents, getCategories, getVipEventCount } from '@/lib/events';
import { getViewer } from '@/lib/guards';
import { isDevBillingEnabled } from '@/lib/env';
import { cn } from '@/lib/utils';

export default async function HomePage() {
  const { user, entitlement } = await getViewer();
  const isPremium = Boolean(entitlement?.isPremium);
  const [featured, categories, vipCount] = await Promise.all([
    getFeaturedEvents(isPremium, 7),
    getCategories(),
    getVipEventCount(),
  ]);
  const devBilling = isDevBillingEnabled();
  const heroEvent = featured[0];
  const gridEvents = featured.slice(0, 6);

  return (
    <div>
      {/* Hero */}
      <section className="relative overflow-hidden border-b">
        <div className="surface-grid absolute inset-0 -z-10" aria-hidden />
        <div
          className="absolute left-1/2 top-[-20rem] -z-10 h-[42rem] w-[42rem] -translate-x-1/2 rounded-full bg-primary/10 blur-3xl dark:bg-primary/15"
          aria-hidden
        />
        <div className="container-page grid items-center gap-12 pb-16 pt-14 lg:grid-cols-[1.05fr_0.95fr] lg:pb-24 lg:pt-20">
          <div className="animate-fade-up">
            <Badge variant="outline" className="gap-1.5 bg-background/70 px-3 py-1 text-xs backdrop-blur">
              <Sparkles className="size-3.5 text-accent" />
              Portland’s community calendar · free to browse
            </Badge>
            <h1 className="mt-5 max-w-2xl text-balance text-[2.65rem] leading-[1.04] sm:text-6xl lg:text-[4.15rem]">
              Find your next
              <br />
              <span className="text-gradient">local thing.</span>
            </h1>
            <p className="mt-5 max-w-xl text-pretty text-[17px] leading-8 text-muted-foreground">
              Music, tech, wellness, food, art, and neighborhood goodness — all in one calm calendar.
              Browse for free. RSVP, set reminders, and unlock VIP events with Premium.
            </p>

            <form action="/events" className="mt-7 flex max-w-xl flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <label htmlFor="hero-search" className="sr-only">
                  Search local events
                </label>
                <input
                  id="hero-search"
                  name="q"
                  type="search"
                  placeholder="Try “jazz”, “ceramics”, or “hackathon”"
                  className="h-12 w-full rounded-xl border border-input bg-background/90 pl-10 pr-4 text-sm shadow-sm backdrop-blur placeholder:text-muted-foreground focus-visible:border-ring"
                />
              </div>
              <button type="submit" className={cn(buttonVariants({ size: 'lg' }), 'h-12 gap-2')}>
                Explore events <ArrowRight className="size-4" />
              </button>
            </form>

            <div className="mt-3 max-w-xl">
              <LocationSearch
                filters={{ q: '', category: '', city: '', when: 'all', radius: 25 }}
                className="bg-background/80 backdrop-blur"
              />
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-muted-foreground">Popular:</span>
              {categories.slice(0, 5).map((category) => (
                <Link
                  key={category.id}
                  href={`/events?category=${category.slug}`}
                  className="rounded-full border bg-background/70 px-3 py-1 text-xs font-medium text-muted-foreground backdrop-blur transition-colors hover:border-primary/30 hover:text-foreground"
                >
                  {category.name}
                </Link>
              ))}
            </div>

            <dl className="mt-9 flex flex-wrap gap-x-8 gap-y-4 border-t pt-6">
              <div>
                <dt className="text-xs text-muted-foreground">Next 60 days</dt>
                <dd className="text-xl font-semibold">30+ events</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Browsing</dt>
                <dd className="flex items-center gap-1 text-xl font-semibold">
                  Always free <Check className="size-4 text-success" />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Members-only</dt>
                <dd className="flex items-center gap-1 text-xl font-semibold">
                  {vipCount} VIP <Star className="size-4 fill-vip text-vip" />
                </dd>
              </div>
            </dl>
          </div>

          {/* Hero visual */}
          <div className="relative mx-auto hidden w-full max-w-md lg:block" aria-hidden="true">
            <div className="absolute -inset-6 rounded-[2rem] bg-gradient-to-br from-primary/20 via-accent/10 to-transparent blur-2xl" />
            {heroEvent ? (
              <div className="relative rotate-[-1.5deg] overflow-hidden rounded-3xl border bg-card p-2 shadow-lift">
                <div className="relative aspect-[4/3] overflow-hidden rounded-2xl">
                  {heroEvent.heroImageUrl ? (
                    <Image
                      src={heroEvent.heroImageUrl}
                      alt=""
                      fill
                      priority
                      sizes="420px"
                      className="object-cover"
                    />
                  ) : (
                    <div
                      className="size-full"
                      style={{
                        background: `linear-gradient(135deg, ${heroEvent.category.color}55, ${heroEvent.category.color}cc)`,
                      }}
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/10 to-transparent" />
                  <div className="absolute left-4 top-4 flex gap-2">
                    <span className="rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-slate-900">
                      {heroEvent.category.name}
                    </span>
                    {heroEvent.isVip ? (
                      <span className="rounded-full bg-vip px-3 py-1 text-xs font-semibold text-vip-foreground">
                        VIP
                      </span>
                    ) : null}
                  </div>
                  <div className="absolute inset-x-4 bottom-4 text-white">
                    <p className="text-xs font-medium text-white/80">
                      {formatEventDate(heroEvent.startAt, heroEvent.timezone)} ·{' '}
                      {formatEventTime(heroEvent.startAt, heroEvent.endAt, heroEvent.timezone)}
                    </p>
                    <p className="mt-1 text-xl font-semibold leading-tight">{heroEvent.title}</p>
                    <p className="mt-1 flex items-center gap-1 text-xs text-white/80">
                      <MapPin className="size-3" /> {heroEvent.venue.name}, {heroEvent.venue.city}
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between px-3 py-3">
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Users className="size-3.5" /> {heroEvent.goingCount} neighbors going
                  </span>
                  <span className="rounded-full bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary">
                    {isPremium ? 'RSVP open' : 'Premium RSVP'}
                  </span>
                </div>
              </div>
            ) : null}

            <div className="absolute -left-8 bottom-16 flex items-center gap-2 rounded-xl border bg-card px-3 py-2.5 shadow-lift">
              <span className="flex size-8 items-center justify-center rounded-lg bg-success-soft text-success">
                <Check className="size-4" />
              </span>
              <div>
                <p className="text-xs font-semibold">Reminder set</p>
                <p className="text-[10px] text-muted-foreground">Day before, 9:00 AM</p>
              </div>
            </div>
            <div className="absolute -right-5 -top-5 flex items-center gap-2 rounded-xl border bg-card px-3 py-2.5 shadow-lift">
              <Clock3 className="size-4 text-primary" />
              <p className="text-xs font-semibold">2 events this weekend</p>
            </div>
          </div>
        </div>
      </section>

      {/* Categories */}
      <section className="container-page py-12 sm:py-16" aria-labelledby="categories-heading">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Browse by mood</p>
            <h2 id="categories-heading" className="mt-2 text-2xl sm:text-3xl">
              What are you into?
            </h2>
          </div>
          <Link href="/events" className="hidden items-center gap-1 text-sm font-medium text-primary hover:underline sm:flex">
            All events <ArrowRight className="size-4" />
          </Link>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {categories.map((category) => (
            <Link
              key={category.id}
              href={`/events?category=${category.slug}`}
              className="group flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-soft transition-all hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lift"
            >
              <span
                className="flex size-10 items-center justify-center rounded-xl"
                style={{ backgroundColor: `${category.color}18`, color: category.color }}
              >
                <CategoryIcon slug={category.slug} className="size-5" />
              </span>
              <span className="text-sm font-semibold">{category.name}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* Featured events */}
      <section className="border-y bg-secondary/25">
        <div className="container-page py-12 sm:py-16">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Don’t miss</p>
              <h2 className="mt-2 text-2xl sm:text-3xl">Coming up around town</h2>
              <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
                A hand-picked look at what’s next. {isPremium ? 'VIP events are included with your membership.' : 'Browse free — RSVP when you’re ready to commit.'}
              </p>
            </div>
            <Link
              href="/events"
              className={cn(buttonVariants({ variant: 'outline' }), 'gap-2 self-start sm:self-auto')}
            >
              Browse all events <ArrowRight className="size-4" />
            </Link>
          </div>

          {gridEvents.length > 0 ? (
            <div className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {gridEvents.map((event) => (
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
          ) : (
            <div className="mt-7 rounded-2xl border bg-card p-10 text-center text-sm text-muted-foreground">
              New events are being added. Check the <Link href="/events" className="text-primary underline">full calendar</Link>.
            </div>
          )}
        </div>
      </section>

      {/* Premium value */}
      <section className="container-page py-14 sm:py-20">
        <div className="grid items-center gap-10 lg:grid-cols-2">
          <div>
            <Badge variant="vip" className="gap-1.5">
              <Sparkles className="size-3.5" /> Premium
            </Badge>
            <h2 className="mt-4 text-balance text-3xl sm:text-4xl">
              Browsing is free.
              <br />
              <span className="text-primary">Showing up is easier with Premium.</span>
            </h2>
            <p className="mt-4 max-w-lg text-[15px] leading-7 text-muted-foreground">
              Free forever for discovering what’s happening. Premium is for the people who want a
              plan: RSVPs, reminders that actually arrive, members-only events, and a calendar that
              works offline.
            </p>
            <ul className="mt-6 grid gap-3 sm:grid-cols-2">
              {[
                ['Unlimited RSVPs & waitlists', CalendarDays],
                ['Email + push reminders', Clock3],
                ['Members-only VIP events', Star],
                ['Offline week sync', Sparkles],
              ].map(([label, Icon]) => {
                const IconComponent = Icon as typeof CalendarDays;
                return (
                  <li key={label as string} className="flex items-center gap-2.5 text-sm">
                    <span className="flex size-8 items-center justify-center rounded-lg bg-primary-soft text-primary">
                      <IconComponent className="size-4" />
                    </span>
                    {label as string}
                  </li>
                );
              })}
            </ul>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link href="/pricing" className={cn(buttonVariants({ size: 'lg' }), 'gap-2')}>
                {isPremium ? 'View your membership' : 'Start 7-day free trial'} <ArrowRight className="size-4" />
              </Link>
              <span className="text-xs text-muted-foreground">$7/month or $60/year · cancel anytime</span>
            </div>
          </div>

          <div className="relative">
            <LockedFeature
              title="Your week, planned"
              description="RSVPs, reminders, and saved events in one place — plus VIP picks."
              feature="schedule"
              isAuthenticated={Boolean(user)}
              devBilling={devBilling}
              height="min-h-[380px]"
            >
              <div className="space-y-4 p-6">
                <div className="rounded-2xl bg-gradient-to-br from-primary to-primary/80 p-6 text-primary-foreground">
                  <p className="text-xs text-primary-foreground/75">Next up</p>
                  <p className="mt-1 text-xl font-semibold">{heroEvent?.title ?? 'Neon Nights'}</p>
                  <p className="mt-2 text-sm text-primary-foreground/80">
                    {heroEvent ? formatEventDate(heroEvent.startAt, heroEvent.timezone) : 'Saturday'} · 7:30 PM
                  </p>
                  <div className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium">
                    <Check className="size-3" /> Going
                  </div>
                </div>
                {['Sourdough Basics with Marisol', 'Community Repair Café', 'Jazz in the Garden'].map(
                  (title, index) => (
                    <div key={title} className="flex items-center gap-3 rounded-xl border bg-card p-3">
                      <div className="flex size-10 flex-col items-center justify-center rounded-lg bg-secondary text-xs font-semibold">
                        <span>{['18', '21', '24'][index]}</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{title}</p>
                        <p className="text-xs text-muted-foreground">10:00 AM · Reminder set</p>
                      </div>
                      <Check className="size-4 text-success" />
                    </div>
                  ),
                )}
              </div>
            </LockedFeature>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="border-t bg-secondary/25">
        <div className="container-page py-14 sm:py-16">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Zero friction</p>
            <h2 className="mt-2 text-2xl sm:text-3xl">Find something. Show up.</h2>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              No ads, no ticket fees, no endless group chats. Just a good calendar and a reason to
              leave the house.
            </p>
          </div>
          <div className="mt-9 grid gap-5 md:grid-cols-3">
            {[
              { step: '01', title: 'Browse without an account', body: 'Search by category, neighborhood, or date. Every public event is visible.' },
              { step: '02', title: 'Join free when you’re curious', body: 'Save events on your device and get a feel for the calendar.' },
              { step: '03', title: 'Go Premium when you’re ready', body: 'RSVP, set reminders, unlock VIP events, and sync offline. Seven days free.' },
            ].map((item) => (
              <div key={item.step} className="rounded-2xl border bg-card p-6 shadow-soft">
                <p className="text-xs font-semibold text-primary">{item.step}</p>
                <h3 className="mt-3 text-lg">{item.title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{item.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="container-page py-14 sm:py-20">
        <div className="relative overflow-hidden rounded-3xl bg-primary px-6 py-12 text-center text-primary-foreground sm:px-12 sm:py-16">
          <div className="absolute -left-16 -top-16 size-64 rounded-full bg-white/5" aria-hidden />
          <div className="absolute -bottom-20 -right-10 size-72 rounded-full bg-accent/20 blur-2xl" aria-hidden />
          <div className="relative mx-auto max-w-2xl">
            <h2 className="text-balance text-3xl text-primary-foreground sm:text-4xl">
              Your neighborhood is doing things.
            </h2>
            <p className="mt-3 text-pretty text-[15px] leading-7 text-primary-foreground/80">
              Start with a free account. Upgrade only when RSVPs and reminders become the useful part.
            </p>
            <div className="mt-7 flex flex-col items-center justify-center gap-2 sm:flex-row">
              <Link
                href={user ? '/events' : '/signup'}
                className={cn(buttonVariants({ variant: 'secondary', size: 'lg' }), 'w-full gap-2 sm:w-auto')}
              >
                {user ? 'Find your next event' : 'Create a free account'} <ArrowRight className="size-4" />
              </Link>
              <Link
                href="/pricing"
                className={cn(
                  buttonVariants({ variant: 'outline', size: 'lg' }),
                  'w-full border-white/30 bg-transparent text-primary-foreground hover:bg-white/10 sm:w-auto',
                )}
              >
                Compare plans
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
