import type { Metadata } from 'next';
import { PricingTable } from '@/components/pricing-table';
import { getViewer } from '@/lib/guards';
import { isBillingConfigured, isDevBillingEnabled } from '@/lib/env';
import { getUpiPlans, isUpiConfigured } from '@/lib/payments/upi';

export const metadata: Metadata = {
  title: 'Pricing — free to browse, Premium to plan',
  description:
    'Browse local events for free forever. Premium adds RSVPs, reminders, VIP events, and offline sync. Pay by UPI in rupees or by card with Stripe.',
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function PricingPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const { user, entitlement } = await getViewer();
  const locked = first(params.locked);
  const canceled = first(params.canceled) === '1';

  const upiEnabled = isUpiConfigured();
  const upiPlans = upiEnabled ? getUpiPlans() : [];
  const upiPrices = {
    monthly: upiPlans.find((plan) => plan.id === 'monthly')?.amountInr ?? null,
    yearly: upiPlans.find((plan) => plan.id === 'yearly')?.amountInr ?? null,
  };

  return (
    <div className="relative overflow-hidden">
      <div
        className="absolute left-1/2 top-[-18rem] -z-10 h-[36rem] w-[48rem] -translate-x-1/2 rounded-full bg-primary/10 blur-3xl"
        aria-hidden
      />
      <div className="container-page py-12 sm:py-16">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Pricing</p>
          <h1 className="mt-3 text-balance text-4xl sm:text-5xl">
            Free to find it.
            <br />
            <span className="text-gradient">Premium to plan it.</span>
          </h1>
          <p className="mt-4 text-pretty text-[15px] leading-7 text-muted-foreground">
            Discovery should never cost anything. Premium is for the good stuff: saving your spot,
            remembering the date, and getting into the rooms that only hold twenty people.
          </p>
        </div>

        <div className="mt-10">
          <PricingTable
            isAuthenticated={Boolean(user)}
            isPremium={Boolean(entitlement?.isPremium)}
            isVerified={Boolean(user?.emailVerifiedAt)}
            devBilling={isDevBillingEnabled()}
            billingConfigured={isBillingConfigured()}
            upiEnabled={upiEnabled}
            upiPrices={upiPrices}
            lockedFeature={locked}
            canceled={canceled}
          />
        </div>
      </div>
    </div>
  );
}
