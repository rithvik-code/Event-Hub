'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowRight,
  Check,
  Loader2,
  Lock,
  Minus,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const FEATURES = [
  { label: 'Browse every public event', free: true, premium: true },
  { label: 'Search, filters & calendar views', free: true, premium: true },
  { label: 'Save events on your device', free: true, premium: true },
  { label: 'RSVP & join waitlists', free: false, premium: true },
  { label: 'Personal schedule dashboard', free: false, premium: true },
  { label: 'Email & push reminders', free: false, premium: true },
  { label: 'Members-only VIP events', free: false, premium: true },
  { label: 'Offline week sync + PWA', free: false, premium: true },
  { label: 'Reminder emails delivered', free: false, premium: true },
  { label: 'Calendar invites (.ics)', free: false, premium: true },
  { label: 'Support a local project', free: true, premium: true },
];

const FAQ = [
  {
    q: 'Is browsing really free?',
    a: 'Yes. Every public event, search, filter, and calendar view is free without an account. No ads, no paywall on discovery.',
  },
  {
    q: 'What happens after the 7-day trial?',
    a: 'Your membership continues at the plan you chose. Cancel anytime before the trial ends and you will not be charged.',
  },
  {
    q: 'Can I cancel and keep access?',
    a: 'Yes. If you cancel, Premium stays active until the end of your current billing period. Then your account moves to the free plan automatically.',
  },
  {
    q: 'What is a VIP event?',
    a: 'Smaller members-only gatherings — listening rooms, chef’s tables, studio visits. They are excluded from free browse results on the server, not just blurred in the UI.',
  },
  {
    q: 'How does offline sync work?',
    a: 'Premium members can sync their upcoming week. The app caches the schedule and a lightweight shell so it opens without a signal. You can clear it anytime.',
  },
];

export function PricingTable({
  isAuthenticated,
  isPremium,
  isVerified,
  devBilling,
  billingConfigured,
  upiEnabled,
  upiPrices,
  lockedFeature,
  canceled,
}: {
  isAuthenticated: boolean;
  isPremium: boolean;
  isVerified: boolean;
  devBilling: boolean;
  billingConfigured: boolean;
  upiEnabled: boolean;
  upiPrices: { monthly: number | null; yearly: number | null };
  lockedFeature?: string;
  canceled?: boolean;
}) {
  const router = useRouter();
  const [interval, setInterval] = useState<'monthly' | 'annual'>('monthly');
  const [loading, setLoading] = useState(false);
  const [devLoading, setDevLoading] = useState(false);
  const inr = (value: number) =>
    new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(value);

  const upiPrice = interval === 'monthly' ? upiPrices.monthly : upiPrices.yearly;
  const upiSavings =
    upiPrices.monthly && upiPrices.yearly
      ? Math.max(0, Math.round((1 - upiPrices.yearly / (upiPrices.monthly * 12)) * 100))
      : null;
  const faq = upiEnabled
    ? FAQ.map((item) =>
        item.q.startsWith('What happens after')
          ? {
              q: 'How does UPI payment work?',
              a: 'Scan the QR on the billing page with GPay, PhonePe, or any UPI app, pay the plan amount, then submit the 12-digit UTR. The organiser verifies it and switches on Premium — there is no automatic renewal.',
            }
          : item,
      )
    : FAQ;

  const lockedCopy: Record<string, string> = {
    rsvp: 'RSVP and waitlists are part of Premium.',
    reminders: 'Email and push reminders are part of Premium.',
    vip: 'VIP events are part of Premium.',
    schedule: 'Your personal schedule is part of Premium.',
    offline: 'Offline sync is part of Premium.',
  };

  async function startCheckout() {
    if (!isAuthenticated) {
      router.push('/signup?next=%2Fpricing');
      return;
    }
    if (!isVerified) {
      router.push('/account?verify=required');
      return;
    }
    setLoading(true);
    try {
      const response = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ interval }),
      });
      const data = (await response.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!response.ok || !data.url) {
        toast.error(data.error ?? 'Could not start checkout. Try again in a moment.');
        return;
      }
      window.location.assign(data.url);
    } catch {
      toast.error('Could not reach the billing service.');
    } finally {
      setLoading(false);
    }
  }

  async function simulateUpgrade() {
    setDevLoading(true);
    try {
      const response = await fetch('/api/billing/dev-upgrade', { method: 'POST' });
      if (!response.ok) {
        toast.error('Dev upgrade failed.');
        return;
      }
      toast.success('Premium enabled (dev mode). Refreshing…');
      router.refresh();
    } finally {
      setDevLoading(false);
    }
  }

  return (
    <div>
      {lockedFeature ? (
        <div className="mb-8 flex flex-col items-start justify-between gap-3 rounded-2xl border border-vip/30 bg-vip-soft/60 p-4 sm:flex-row sm:items-center sm:p-5">
          <div className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-vip text-vip-foreground">
              <Lock className="size-4" />
            </span>
            <div>
              <p className="text-sm font-semibold">
                {lockedCopy[lockedFeature] ?? 'That feature is part of Premium.'}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                You were stopped by the server, not a hidden button. Upgrade below to unlock it.
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {canceled ? (
        <div className="mb-8 rounded-2xl border border-success/20 bg-success-soft/60 p-4 text-sm sm:p-5">
          <p className="font-semibold text-success">No charge was made.</p>
          <p className="mt-1 text-muted-foreground">
            Checkout was canceled and your account is unchanged. You can pick up where you left off
            whenever it feels right — browsing stays free.
          </p>
        </div>
      ) : null}

      <div className="flex justify-center">
        <div className="inline-flex items-center gap-1 rounded-xl border bg-card p-1 shadow-soft" role="group" aria-label="Billing interval">
          <button
            type="button"
            onClick={() => setInterval('monthly')}
            aria-pressed={interval === 'monthly'}
            className={cn(
              'rounded-lg px-4 py-2 text-sm font-medium transition-colors',
              interval === 'monthly' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setInterval('annual')}
            aria-pressed={interval === 'annual'}
            className={cn(
              'flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors',
              interval === 'annual' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {upiEnabled ? 'Yearly' : 'Annual'}{' '}
            <span className="rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-semibold text-success">
              Save {upiSavings ?? 28}%
            </span>
          </button>
        </div>
      </div>

      <div className="mt-8 grid gap-5 lg:grid-cols-2">
        {/* Free */}
        <div className="flex flex-col rounded-3xl border bg-card p-6 shadow-soft sm:p-8">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold">Free</h2>
            <Badge variant="secondary">Always</Badge>
          </div>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            For discovering what’s happening. No account required.
          </p>
          <div className="mt-6">
            <span className="text-4xl font-semibold tracking-tight">$0</span>
            <span className="text-sm text-muted-foreground"> / forever</span>
          </div>
          <ul className="mt-6 flex-1 space-y-3">
            {FEATURES.filter((feature) => feature.free).map((feature) => (
              <li key={feature.label} className="flex items-start gap-2.5 text-sm">
                <Check className="mt-0.5 size-4 shrink-0 text-success" strokeWidth={3} />
                {feature.label}
              </li>
            ))}
            <li className="flex items-start gap-2.5 text-sm text-muted-foreground">
              <Minus className="mt-0.5 size-4 shrink-0" />
              No RSVPs, reminders, VIP events, or offline sync
            </li>
          </ul>
          <Link href="/events" className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'mt-7 w-full gap-2')}>
            Browse events <ArrowRight className="size-4" />
          </Link>
        </div>

        {/* Premium */}
        <div className="relative flex flex-col overflow-hidden rounded-3xl border-2 border-primary bg-card p-6 shadow-lift sm:p-8">
          <div className="absolute right-0 top-0 rounded-bl-2xl bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground">
            Most popular
          </div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-semibold">Premium</h2>
            <Badge variant="vip" className="gap-1">
              <Sparkles className="size-3" /> Full access
            </Badge>
          </div>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            {upiEnabled
              ? 'For people who want a plan, not just a list. Pay in rupees with UPI.'
              : 'For people who want a plan, not just a list. Seven days free.'}
          </p>
          <div className="mt-6 flex items-end gap-2">
            <span className="text-4xl font-semibold tracking-tight">
              {upiEnabled
                ? upiPrice
                  ? inr(upiPrice)
                  : '—'
                : interval === 'monthly'
                  ? '$7'
                  : '$60'}
            </span>
            <span className="pb-1 text-sm text-muted-foreground">
              / {interval === 'monthly' ? 'month' : 'year'}
            </span>
            {interval === 'annual' ? (
              <span className="mb-1 rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-semibold text-success">
                {upiEnabled && upiPrices.yearly && upiPrices.monthly
                  ? `${inr(Math.round(upiPrices.yearly / 12))}/mo`
                  : '$5/mo'}
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {upiEnabled
              ? interval === 'monthly'
                ? 'One payment for 30 days. Renew anytime.'
                : 'One payment for 365 days. Renew anytime.'
              : interval === 'monthly'
                ? 'Billed monthly. Cancel anytime.'
                : 'Two months free. Cancel anytime.'}
          </p>

          <ul className="mt-6 flex-1 space-y-3">
            {FEATURES.map((feature) => (
              <li key={feature.label} className="flex items-start gap-2.5 text-sm">
                <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-success-soft text-success">
                  <Check className="size-3" strokeWidth={3} />
                </span>
                {feature.label}
              </li>
            ))}
          </ul>

          <div className="mt-7 space-y-2">
            {isPremium ? (
              <Link href="/dashboard" className={cn(buttonVariants({ size: 'lg' }), 'w-full gap-2')}>
                Go to your dashboard <ArrowRight className="size-4" />
              </Link>
            ) : upiEnabled ? (
              <>
                <Link
                  href={
                    isAuthenticated
                      ? isVerified
                        ? '/account/billing#upi'
                        : '/account?verify=required'
                      : '/signup?next=%2Faccount%2Fbilling'
                  }
                  className={cn(buttonVariants({ size: 'lg' }), 'w-full gap-2')}
                >
                  <Sparkles className="size-4" />
                  {isAuthenticated
                    ? `Pay ${upiPrice ? inr(upiPrice) : ''} with UPI`
                    : 'Join free, then pay by UPI'}
                </Link>
                {billingConfigured ? (
                  <Button
                    size="lg"
                    variant="outline"
                    className="w-full gap-2"
                    onClick={startCheckout}
                    disabled={loading || devLoading}
                  >
                    {loading ? <Loader2 className="size-4 animate-spin" /> : null}
                    Pay by card instead
                  </Button>
                ) : null}
              </>
            ) : (
              <Button size="lg" className="w-full gap-2" onClick={startCheckout} disabled={loading || devLoading}>
                {loading ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
                {isAuthenticated ? 'Start 7-day free trial' : 'Join free, then start trial'}
              </Button>
            )}
            {!isAuthenticated ? (
              <p className="text-center text-xs text-muted-foreground">
                Already a member?{' '}
                <Link href="/login?next=%2Fpricing" className="font-medium text-primary underline underline-offset-2">
                  Sign in
                </Link>
              </p>
            ) : null}
            {devBilling ? (
              <Button
                variant="outline"
                size="sm"
                className="w-full gap-2 text-xs"
                onClick={simulateUpgrade}
                disabled={devLoading || loading}
              >
                {devLoading ? <Loader2 className="size-3.5 animate-spin" /> : <Star className="size-3.5" />}
                Dev: simulate active membership
              </Button>
            ) : null}
            {!billingConfigured && !upiEnabled && !devBilling ? (
              <p className="rounded-lg bg-warning-soft px-3 py-2 text-center text-xs text-warning">
                No payment method is configured in this environment. Add Stripe keys or a UPI ID to
                `.env`.
              </p>
            ) : null}
            <p className="flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
              <Lock className="size-3" />
              {upiEnabled
                ? 'UPI payment · verified before access is switched on'
                : 'Secure Stripe checkout · card required after trial'}
            </p>
          </div>
        </div>
      </div>

      {/* Comparison */}
      <div className="mt-12 overflow-hidden rounded-2xl border bg-card shadow-soft">
        <div className="grid grid-cols-[1fr_90px_90px] border-b bg-secondary/50 px-4 py-3 text-sm font-semibold sm:grid-cols-[1fr_140px_140px] sm:px-6">
          <span>Compare features</span>
          <span className="text-center">Free</span>
          <span className="text-center text-primary">Premium</span>
        </div>
        {FEATURES.map((feature) => (
          <div
            key={feature.label}
            className="grid grid-cols-[1fr_90px_90px] items-center border-b px-4 py-3 text-sm last:border-b-0 sm:grid-cols-[1fr_140px_140px] sm:px-6"
          >
            <span className="pr-3 text-muted-foreground">{feature.label}</span>
            <span className="flex justify-center">
              {feature.free ? (
                <Check className="size-4 text-success" aria-label="Included" />
              ) : (
                <X className="size-4 text-muted-foreground/50" aria-label="Not included" />
              )}
            </span>
            <span className="flex justify-center">
              <Check className="size-4 text-success" aria-label="Included" />
            </span>
          </div>
        ))}
      </div>

      {/* FAQ */}
      <div className="mx-auto mt-14 max-w-3xl">
        <h2 className="text-center text-2xl">Questions, answered</h2>
        <div className="mt-5 divide-y rounded-2xl border bg-card">
          {faq.map((item) => (
            <details key={item.q} className="group px-5 py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium">
                {item.q}
                <span className="text-muted-foreground transition-transform group-open:rotate-45" aria-hidden>
                  +
                </span>
              </summary>
              <p className="mt-2 pr-6 text-sm leading-6 text-muted-foreground">{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </div>
  );
}
