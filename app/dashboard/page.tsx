import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import {
  ArrowRight,
  Bell,
  CalendarCheck,
  CalendarDays,
  Check,
  Clock3,
  Lock,
  MapPin,
  Settings2,
  Sparkles,
  Star,
  WifiOff,
} from 'lucide-react';
import { EventCard, EventRow } from '@/components/event-card';
import { SubscriptionBadge } from '@/components/subscription-badge';
import { EmptyState } from '@/components/empty-state';
import { buttonVariants } from '@/components/ui/button';
import { getDashboardEvents } from '@/lib/events';
import { getEntitlementForUser, getSubscriptionForUser } from '@/lib/entitlement.server';
import { requirePremiumPage } from '@/lib/guards';
import { isDevBillingEnabled } from '@/lib/env';
import { formatEventDateLong, formatEventDateTime, formatEventTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { entitlementMessage } from '@/lib/entitlement';

export const metadata: Metadata = {
  title: 'Your dashboard',
  robots: { index: false, follow: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function DashboardPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const { user } = await requirePremiumPage('schedule', '/dashboard');
  const [entitlement, subscription, data] = await Promise.all([
    getEntitlementForUser(user.id),
    getSubscriptionForUser(user.id),
    getDashboardEvents(user.id),
  ]);
  const devBilling = isDevBillingEnabled();
  const next = data.upcoming[0];
  const notice = entitlementMessage(entitlement);

  return (
    <div className="container-page py-10 sm:py-12">
      {first(params.error) === 'forbidden' ? (
        <div className="mb-5 rounded-xl border border-danger/20 bg-danger-soft p-3 text-sm text-danger">
          You do not have access to that admin area.
        </div>
      ) : null}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Your week</p>
          <h1 className="mt-2 text-3xl sm:text-4xl">
            Welcome back{user.name ? `, ${user.name.split(' ')[0]}` : ''}.
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Everything you said yes to, in one calm place.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SubscriptionBadge
            status={subscription?.status ?? 'active'}
            cancelAtPeriodEnd={subscription?.cancelAtPeriodEnd}
            isPremium={entitlement.isPremium}
          />
          <Link href="/account/billing" className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'gap-1.5')}>
            <Settings2 className="size-3.5" /> Manage
          </Link>
        </div>
      </div>

      {notice ? (
        <div className="mt-5 flex flex-col items-start justify-between gap-3 rounded-2xl border border-warning/25 bg-warning-soft/60 p-4 text-sm sm:flex-row sm:items-center">
          <p className="flex items-start gap-2 text-muted-foreground">
            <Clock3 className="mt-0.5 size-4 shrink-0 text-warning" />
            {notice}
          </p>
          <Link href="/account/billing" className="shrink-0 font-semibold text-primary hover:underline">
            Fix billing
          </Link>
        </div>
      ) : null}

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={<CalendarCheck className="size-4" />} label="Upcoming RSVPs" value={data.upcoming.length} />
        <StatCard icon={<Bell className="size-4" />} label="Reminders set" value={data.reminders.length} />
        <StatCard icon={<Star className="size-4" />} label="Saved events" value={data.saved.length} />
        <StatCard
          icon={<Sparkles className="size-4" />}
          label="Membership"
          value={entitlement.isPremium ? 'Active' : 'Free'}
          hint={
            entitlement.premiumUntil
              ? `Until ${entitlement.premiumUntil.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
              : undefined
          }
        />
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1.45fr_1fr]">
        <div className="space-y-8">
          <section aria-labelledby="next-up">
            <div className="flex items-center justify-between">
              <h2 id="next-up" className="text-xl">
                Next up
              </h2>
              <Link href="/events" className="text-sm font-medium text-primary hover:underline">
                Find more
              </Link>
            </div>
            {next ? (
              <div className="mt-4 overflow-hidden rounded-2xl border bg-card shadow-soft">
                <div className="relative aspect-[21/9] max-h-64">
                  {next.heroImageUrl ? (
                    <Image src={next.heroImageUrl} alt="" fill sizes="(max-width:1024px) 100vw, 60vw" className="object-cover" />
                  ) : (
                    <div
                      className="size-full"
                      style={{ background: `linear-gradient(135deg, ${next.category.color}55, ${next.category.color}cc)` }}
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />
                  <div className="absolute left-4 top-4 flex gap-2">
                    <span className="rounded-full bg-success px-3 py-1 text-xs font-semibold text-success-foreground">
                      Going
                    </span>
                    {next.isVip ? (
                      <span className="rounded-full bg-vip px-3 py-1 text-xs font-semibold text-vip-foreground">
                        VIP
                      </span>
                    ) : null}
                  </div>
                  <div className="absolute inset-x-4 bottom-4 text-white">
                    <p className="text-xs text-white/75">
                      {formatEventDateLong(next.startAt, next.timezone)} ·{' '}
                      {formatEventTime(next.startAt, next.endAt, next.timezone)}
                    </p>
                    <h3 className="mt-1 text-xl font-semibold">{next.title}</h3>
                    <p className="mt-1 flex items-center gap-1 text-xs text-white/75">
                      <MapPin className="size-3" /> {next.venue.name}, {next.venue.city}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <span className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Check className="size-4 text-success" /> Your spot is held
                  </span>
                  <div className="flex gap-2">
                    <Link
                      href={`/reminders?event=${next.slug}`}
                      className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'gap-1.5')}
                    >
                      <Bell className="size-3.5" /> Reminder
                    </Link>
                    <Link href={`/events/${next.slug}`} className={cn(buttonVariants({ size: 'sm' }), 'gap-1.5')}>
                      Details <ArrowRight className="size-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-4">
                <EmptyState
                  title="No RSVPs yet"
                  description="Find something that sounds good and claim a spot. You can always cancel later."
                  actionLabel="Browse events"
                  actionHref="/events"
                />
              </div>
            )}
          </section>

          <section aria-labelledby="upcoming-rsvps">
            <div className="flex items-center justify-between">
              <h2 id="upcoming-rsvps" className="text-xl">
                Your upcoming schedule
              </h2>
              <Link href="/calendar" className="text-sm font-medium text-primary hover:underline">
                Calendar
              </Link>
            </div>
            <div className="mt-4 space-y-2">
              {data.upcoming.length ? (
                data.upcoming.map((event) => <EventRow key={event.id} event={event} isPremium />)
              ) : (
                <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                  Nothing on the schedule yet.
                </p>
              )}
            </div>
          </section>

          <section aria-labelledby="saved-events">
            <div className="flex items-center justify-between">
              <h2 id="saved-events" className="text-xl">
                Saved for later
              </h2>
              <Link href="/events" className="text-sm font-medium text-primary hover:underline">
                Browse
              </Link>
            </div>
            {data.saved.length ? (
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {data.saved.slice(0, 4).map((event) => (
                  <EventCard
                    key={event.id}
                    event={event}
                    isPremium
                    isAuthenticated
                    isVerified={Boolean(user.emailVerifiedAt)}
                    devBilling={devBilling}
                  />
                ))}
              </div>
            ) : (
              <p className="mt-4 rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                Tap the bookmark on any event to keep it here.
              </p>
            )}
          </section>
        </div>

        <aside className="space-y-5">
          <section className="rounded-2xl border bg-card p-5 shadow-soft" aria-labelledby="reminders-heading">
            <div className="flex items-center justify-between">
              <h2 id="reminders-heading" className="text-lg">
                Reminders
              </h2>
              <Link href="/reminders" className="text-xs font-medium text-primary hover:underline">
                Manage
              </Link>
            </div>
            <div className="mt-3 space-y-3">
              {data.reminders.length ? (
                data.reminders.map((reminder) => (
                  <div key={reminder.id} className="flex items-start gap-3 rounded-xl border p-3">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                      <Bell className="size-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{reminder.event.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatEventDateTime(reminder.remindAt)} · {reminder.channel === 'EMAIL' ? 'Email' : 'Push'}
                      </p>
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted-foreground">No reminders yet.</p>
              )}
            </div>
          </section>

          <section className="rounded-2xl border bg-card p-5 shadow-soft" aria-labelledby="perks-heading">
            <h2 id="perks-heading" className="text-lg">
              Member shortcuts
            </h2>
            <div className="mt-3 space-y-1">
              <QuickLink href="/vip" icon={<Star className="size-4" />} label="VIP events" />
              <QuickLink href="/offline" icon={<WifiOff className="size-4" />} label="Offline sync" />
              <QuickLink href="/calendar" icon={<CalendarDays className="size-4" />} label="Your calendar" />
              <QuickLink href="/account/billing" icon={<Settings2 className="size-4" />} label="Billing & invoices" />
            </div>
          </section>

          <section className="rounded-2xl border border-vip/20 bg-gradient-to-br from-vip-soft/70 to-card p-5">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-vip">
              <Lock className="size-3.5" /> Membership note
            </p>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              Your Premium access is checked on the server for every page, API request, and RSVP.
              Canceling keeps access until the end of your billing period.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  hint,
}: {
  icon: React.ReactNode;
  label: string;
  value: number | string;
  hint?: string;
}) {
  return (
    <div className="rounded-2xl border bg-card p-4 shadow-soft">
      <div className="flex items-center justify-between">
        <span className="flex size-8 items-center justify-center rounded-lg bg-primary-soft text-primary">{icon}</span>
        {hint ? <span className="text-[10px] text-muted-foreground">{hint}</span> : null}
      </div>
      <p className="mt-3 text-2xl font-semibold">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

function QuickLink({ href, icon, label }: { href: string; icon: React.ReactNode; label: string }) {
  return (
    <Link href={href} className="flex items-center gap-2.5 rounded-lg px-2 py-2 text-sm hover:bg-secondary">
      <span className="text-muted-foreground">{icon}</span>
      {label}
      <ArrowRight className="ml-auto size-3.5 text-muted-foreground" />
    </Link>
  );
}
