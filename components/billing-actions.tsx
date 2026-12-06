'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CreditCard, Loader2, Sparkles, Star } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';

export function BillingActions({
  hasCustomer,
  isPremium,
  devBilling,
  billingConfigured,
  upiEnabled,
}: {
  hasCustomer: boolean;
  isPremium: boolean;
  devBilling: boolean;
  billingConfigured: boolean;
  upiEnabled: boolean;
}) {
  const router = useRouter();
  const [portalLoading, setPortalLoading] = useState(false);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [devLoading, setDevLoading] = useState(false);

  async function openPortal() {
    setPortalLoading(true);
    try {
      const response = await fetch('/api/billing/portal', { method: 'POST' });
      const data = (await response.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!response.ok || !data.url) {
        toast.error(data.error ?? 'Could not open the billing portal.');
        return;
      }
      window.location.assign(data.url);
    } catch {
      toast.error('Could not reach billing.');
    } finally {
      setPortalLoading(false);
    }
  }

  async function startCheckout(interval: 'monthly' | 'annual') {
    setCheckoutLoading(true);
    try {
      const response = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ interval }),
      });
      const data = (await response.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!response.ok || !data.url) {
        toast.error(data.error ?? 'Could not start checkout.');
        return;
      }
      window.location.assign(data.url);
    } catch {
      toast.error('Could not reach billing.');
    } finally {
      setCheckoutLoading(false);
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
      router.refresh();
    } finally {
      setDevLoading(false);
    }
  }

  return (
    <div className="space-y-2">
      {hasCustomer ? (
        <Button onClick={openPortal} disabled={portalLoading} className="w-full gap-2">
          {portalLoading ? <Loader2 className="size-4 animate-spin" /> : <CreditCard className="size-4" />}
          Manage in Stripe portal
        </Button>
      ) : billingConfigured ? (
        <div className="grid grid-cols-2 gap-2">
          <Button onClick={() => startCheckout('monthly')} disabled={checkoutLoading} className="gap-2">
            {checkoutLoading ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
            Monthly
          </Button>
          <Button
            onClick={() => startCheckout('annual')}
            disabled={checkoutLoading}
            variant="outline"
            className="gap-2"
          >
            {checkoutLoading ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
            Annual
          </Button>
        </div>
      ) : null}

      {devBilling ? (
        <Button
          variant="outline"
          size="sm"
          onClick={simulateUpgrade}
          disabled={devLoading}
          className="w-full gap-2 text-xs"
        >
          {devLoading ? <Loader2 className="size-3.5 animate-spin" /> : <Star className="size-3.5" />}
          {isPremium ? 'Dev: re-sync active membership' : 'Dev: simulate active membership'}
        </Button>
      ) : null}

      {!billingConfigured && !devBilling ? (
        <p className="rounded-lg bg-warning-soft px-3 py-2 text-center text-xs text-warning">
          {upiEnabled
            ? 'Card billing is not configured. Use the UPI options below to pay in rupees.'
            : 'No payment method is configured in this environment. Add Stripe keys or a UPI ID to `.env`.'}
        </p>
      ) : null}
    </div>
  );
}
