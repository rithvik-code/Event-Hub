import type { Metadata } from 'next';
import Link from 'next/link';
import { Lock, Sparkles, Star } from 'lucide-react';
import { EventCard } from '@/components/event-card';
import { EmptyState } from '@/components/empty-state';
import { buttonVariants } from '@/components/ui/button';
import { getVipEvents } from '@/lib/events';
import { requirePremiumPage } from '@/lib/guards';
import { isDevBillingEnabled } from '@/lib/env';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'VIP events',
  robots: { index: false, follow: false },
};

export default async function VipPage() {
  const { user, entitlement } = await requirePremiumPage('vip', '/vip');
  const events = await getVipEvents();
  const devBilling = isDevBillingEnabled();

  return (
    <div className="container-page py-10 sm:py-12">
      <div className="relative overflow-hidden rounded-3xl border border-vip/20 bg-gradient-to-br from-vip-soft/80 via-card to-card p-6 sm:p-9">
        <div className="absolute -right-10 -top-10 size-48 rounded-full bg-vip/10 blur-2xl" aria-hidden />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-vip px-3 py-1 text-xs font-semibold text-vip-foreground">
              <Star className="size-3.5 fill-current" /> Members only
            </span>
            <h1 className="mt-3 text-3xl sm:text-4xl">VIP events</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
              Smaller rooms, closer conversations, and things that do not fit on a public calendar.
              These events are filtered out of free browse results on the server.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-xl border bg-background/60 px-4 py-2 text-sm">
              <strong className="text-lg">{events.length}</strong> upcoming
            </span>
            <Link href="/pricing" className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'gap-1.5')}>
              <Sparkles className="size-3.5" /> Membership
            </Link>
          </div>
        </div>
      </div>

      {entitlement.reason === 'past_due_grace' ? (
        <div className="mt-5 flex items-center gap-2 rounded-xl border border-warning/25 bg-warning-soft/60 p-3 text-sm text-muted-foreground">
          <Lock className="size-4 text-warning" />
          Your VIP access is inside the payment grace period.{' '}
          <Link href="/account/billing" className="font-medium text-primary underline underline-offset-2">
            Update billing
          </Link>
          .
        </div>
      ) : null}

      <div className="mt-6">
        {events.length ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {events.map((event) => (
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
          <EmptyState
            icon={<Star className="size-6" />}
            title="No VIP events scheduled right now"
            description="New members-only events are added regularly. In the meantime, the public calendar has plenty going on."
            actionLabel="Browse public events"
            actionHref="/events"
          />
        )}
      </div>
    </div>
  );
}
