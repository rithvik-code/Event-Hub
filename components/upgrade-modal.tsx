'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Check, Loader2, Lock, Sparkles, Star } from 'lucide-react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const FEATURE_COPY: Record<string, { title: string; description: string }> = {
  rsvp: {
    title: 'RSVP is a Premium feature',
    description: 'Save your spot, join the waitlist, and get a calendar invite — all in one tap.',
  },
  reminders: {
    title: 'Never miss a thing',
    description: 'Set email or push reminders for any event you are going to.',
  },
  vip: {
    title: 'This is a VIP event',
    description: 'Unlock members-only gatherings, small-group experiences, and early access.',
  },
  schedule: {
    title: 'Your personal schedule',
    description: 'See every RSVP, reminder, and saved event in one calm dashboard.',
  },
  offline: {
    title: 'Take your calendar offline',
    description: 'Sync your upcoming week so it works on the train, in the park, anywhere.',
  },
  default: {
    title: 'Unlock Local-Event Hub Premium',
    description: 'RSVP, reminders, VIP events, and offline sync. Seven days free, cancel anytime.',
  },
};

const BENEFITS = [
  'Unlimited RSVPs and waitlists',
  'Personal schedule + reminders',
  'Members-only VIP events',
  'Offline access to your week',
];

export function UpgradeModal({
  open,
  onOpenChange,
  feature,
  isAuthenticated,
  devBilling = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  feature?: string;
  isAuthenticated: boolean;
  devBilling?: boolean;
}) {
  const router = useRouter();
  const [interval, setInterval] = useState<'monthly' | 'annual'>('monthly');
  const [loading, setLoading] = useState(false);
  const [devLoading, setDevLoading] = useState(false);
  const copy = FEATURE_COPY[feature ?? 'default'] ?? FEATURE_COPY.default!;

  async function startCheckout() {
    if (!isAuthenticated) {
      router.push(`/signup?next=${encodeURIComponent('/pricing')}`);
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
        if (response.status === 401) {
          router.push('/login?next=/pricing');
          return;
        }
        if (response.status === 403) {
          router.push('/account?verify=required');
          return;
        }
        toast.error(data.error ?? 'Could not start checkout. Please try again.');
        return;
      }
      window.location.assign(data.url);
    } catch {
      toast.error('Could not reach billing. Please try again.');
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
      toast.success('Premium enabled (dev mode).');
      onOpenChange(false);
      router.refresh();
    } finally {
      setDevLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md overflow-hidden p-0">
        <div className="relative overflow-hidden bg-gradient-to-br from-primary via-primary to-primary/85 px-6 pb-6 pt-7 text-primary-foreground">
          <div className="absolute -right-8 -top-8 size-32 rounded-full bg-white/10" aria-hidden />
          <div className="absolute -bottom-10 left-10 size-24 rounded-full bg-accent/20" aria-hidden />
          <div className="relative">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-xs font-medium">
              <Lock className="size-3" /> Premium
            </span>
            <DialogTitle className="mt-4 text-2xl text-primary-foreground">{copy.title}</DialogTitle>
            <DialogDescription className="mt-2 text-primary-foreground/80">
              {copy.description}
            </DialogDescription>
          </div>
        </div>

        <div className="px-6 pb-6 pt-5">
          <ul className="space-y-2.5">
            {BENEFITS.map((benefit) => (
              <li key={benefit} className="flex items-start gap-2.5 text-sm">
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-success-soft text-success">
                  <Check className="size-3" strokeWidth={3} />
                </span>
                {benefit}
              </li>
            ))}
          </ul>

          <div className="mt-5 grid grid-cols-2 gap-2 rounded-xl bg-secondary p-1 text-sm">
            <button
              type="button"
              onClick={() => setInterval('monthly')}
              aria-pressed={interval === 'monthly'}
              className={cn(
                'rounded-lg px-3 py-2 font-medium transition-colors',
                interval === 'monthly' ? 'bg-background shadow-sm' : 'text-muted-foreground',
              )}
            >
              $7 / month
            </button>
            <button
              type="button"
              onClick={() => setInterval('annual')}
              aria-pressed={interval === 'annual'}
              className={cn(
                'rounded-lg px-3 py-2 font-medium transition-colors',
                interval === 'annual' ? 'bg-background shadow-sm' : 'text-muted-foreground',
              )}
            >
              $60 / year
              <span className="ml-1 text-xs text-success">Save 28%</span>
            </button>
          </div>

          <DialogFooter className="mt-5 flex-col gap-2 sm:flex-col">
            {isAuthenticated ? (
              <Button
                size="lg"
                className="w-full gap-2"
                onClick={startCheckout}
                disabled={loading || devLoading}
              >
                {loading ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
                Start 7-day free trial
              </Button>
            ) : (
              <Link
                href="/signup?next=%2Fpricing"
                className={cn(buttonVariants({ size: 'lg' }), 'w-full gap-2')}
              >
                <Sparkles className="size-4" /> Join free, then upgrade
              </Link>
            )}
            {devBilling ? (
              <Button
                variant="outline"
                className="w-full gap-2 text-xs"
                onClick={simulateUpgrade}
                disabled={devLoading || loading}
              >
                {devLoading ? <Loader2 className="size-3.5 animate-spin" /> : <Star className="size-3.5" />}
                Dev: simulate active membership
              </Button>
            ) : null}
            <p className="mt-1 text-center text-xs text-muted-foreground">
              Card required after trial. Cancel anytime in two clicks.
            </p>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
