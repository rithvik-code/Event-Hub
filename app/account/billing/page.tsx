import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Receipt,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
} from 'lucide-react';
import { BillingActions } from '@/components/billing-actions';
import { UpiPaymentPanel } from '@/components/upi-payment-panel';
import { SubscriptionBadge } from '@/components/subscription-badge';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/empty-state';
import { buttonVariants } from '@/components/ui/button';
import { listInvoices, PLANS } from '@/lib/billing/stripe';
import { prisma } from '@/lib/db';
import { getEntitlementForUser, getSubscriptionForUser } from '@/lib/entitlement.server';
import { requirePageUser } from '@/lib/guards';
import { isBillingConfigured, isDevBillingEnabled } from '@/lib/env';
import {
  formatInr,
  getUpiId,
  getUpiPayeeName,
  getUpiPlans,
  getUpiQrDataUrl,
  getUpiQrImagePath,
  isUpiConfigured,
} from '@/lib/payments/upi';
import { entitlementMessage } from '@/lib/entitlement';
import { cn, formatMoney } from '@/lib/utils';
import { formatEventDate, formatEventDateTime } from '@/lib/format';

export const metadata: Metadata = {
  title: 'Billing & membership',
  robots: { index: false, follow: false },
};

// Payment history and entitlement data must never be cached or shared.
export const dynamic = 'force-dynamic';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function BillingPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const user = await requirePageUser('/account/billing');
  const [entitlement, subscription, invoices, manualPayments] = await Promise.all([
    getEntitlementForUser(user.id),
    getSubscriptionForUser(user.id),
    listInvoices(user.id),
    prisma.manualPayment.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 8,
      select: {
        id: true,
        plan: true,
        amountInr: true,
        durationDays: true,
        utr: true,
        status: true,
        createdAt: true,
        reviewedAt: true,
        rejectionReason: true,
      },
    }),
  ]);

  const upiEnabled = isUpiConfigured();
  const upiPlans = upiEnabled ? getUpiPlans() : [];
  const upiQrByPlan: Record<'monthly' | 'yearly', string | null> = { monthly: null, yearly: null };
  if (upiEnabled) {
    await Promise.all(
      upiPlans.map(async (plan) => {
        upiQrByPlan[plan.id] = await getUpiQrDataUrl(plan);
      }),
    );
  }
  const staticQrPath = getUpiQrImagePath();
  const upiId = getUpiId();
  const upiPayeeName = getUpiPayeeName();
  const manual = subscription?.priceId?.startsWith('upi_manual') ?? false;
  const upiMeta = manual || (upiEnabled && !subscription?.stripeCustomerId);
  const latestApprovedUtr = manualPayments.find((payment) => payment.status === 'APPROVED')?.utr;

  const notice = entitlementMessage(entitlement);
  const upgraded = first(params.upgraded) === '1';
  const upiNotice = first(params.upi);
  const billingNotice = first(params.billing);

  return (
    <div className="container-page py-10 sm:py-12">
      <Link
        href="/account"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Account settings
      </Link>

      <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Billing</p>
          <h1 className="mt-2 text-3xl sm:text-4xl">Membership & invoices</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            {upiEnabled
              ? 'Pay in rupees with UPI or in your card currency with Stripe. Your plan, renewal date, and payment history live here.'
              : 'Manage your plan, payment method, and invoices in Stripe. Canceling keeps Premium active until the end of the current period.'}
          </p>
        </div>
        <SubscriptionBadge
          status={subscription?.status ?? 'active'}
          cancelAtPeriodEnd={subscription?.cancelAtPeriodEnd}
          isPremium={entitlement.isPremium}
        />
      </div>

      {upgraded ? (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-success/20 bg-success-soft/60 p-3 text-sm text-success">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          Checkout complete. Stripe webhooks may take a few seconds to update this page.
        </div>
      ) : null}

      {billingNotice === 'pending' ? (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-warning/25 bg-warning-soft/60 p-3 text-sm text-muted-foreground">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
          Payment received. Membership is still confirming — refresh in a moment or use the UPI
          section below.
        </div>
      ) : null}

      {upiNotice && UPI_NOTICES[upiNotice] ? (
        <div
          className={cn(
            'mt-4 flex items-start gap-2 rounded-xl border p-3 text-sm',
            UPI_NOTICES[upiNotice].tone === 'success' &&
              'border-success/20 bg-success-soft/60 text-success',
            UPI_NOTICES[upiNotice].tone === 'danger' && 'border-danger/20 bg-danger-soft/60 text-danger',
            UPI_NOTICES[upiNotice].tone === 'warning' &&
              'border-warning/25 bg-warning-soft/60 text-muted-foreground',
          )}
        >
          {UPI_NOTICES[upiNotice].tone === 'success' ? (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          ) : (
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          )}
          {UPI_NOTICES[upiNotice].message}
        </div>
      ) : null}

      {notice ? (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-warning/25 bg-warning-soft/60 p-3 text-sm text-muted-foreground">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" /> {notice}
        </div>
      ) : null}

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.35fr_1fr]">
        <section className="rounded-2xl border bg-card p-5 shadow-soft sm:p-6" aria-labelledby="plan-heading">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="plan-heading" className="text-lg">
                Current plan
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {entitlement.isPremium
                  ? subscription
                    ? `${planLabel(subscription.priceId)} · ${subscription.status.replace('_', ' ')}`
                    : 'Premium'
                  : 'Free — browse everything, upgrade when you want more.'}
              </p>
            </div>
            <span className="flex size-10 items-center justify-center rounded-xl bg-primary-soft text-primary">
              <CreditCard className="size-5" />
            </span>
          </div>

          <dl className="mt-5 grid gap-4 border-t pt-5 sm:grid-cols-2">
            <div>
              <dt className="text-xs text-muted-foreground">Status</dt>
              <dd className="mt-1 text-sm font-medium capitalize">
                {subscription?.status.replace('_', ' ') ?? 'No subscription'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">
                {subscription?.cancelAtPeriodEnd ? 'Access until' : 'Next renewal'}
              </dt>
              <dd className="mt-1 flex items-center gap-1.5 text-sm font-medium">
                <CalendarClock className="size-3.5 text-muted-foreground" />
                {subscription?.currentPeriodEnd
                  ? formatEventDate(subscription.currentPeriodEnd)
                  : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">{upiMeta ? 'Payment method' : 'Customer'}</dt>
              <dd className="mt-1 truncate text-sm font-medium">
                {manual
                  ? 'UPI (manual verification)'
                  : upiMeta
                    ? 'UPI available — not linked yet'
                    : subscription?.stripeCustomerId ?? 'Not linked yet'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">{upiMeta ? 'Last UTR' : 'Membership ID'}</dt>
              <dd className="mt-1 truncate font-mono text-xs font-medium">
                {upiMeta ? latestApprovedUtr ?? '—' : subscription?.stripeSubscriptionId ?? '—'}
              </dd>
            </div>
          </dl>

          <div className="mt-5 border-t pt-5">
            <BillingActions
              hasCustomer={Boolean(subscription?.stripeCustomerId)}
              isPremium={entitlement.isPremium}
              devBilling={isDevBillingEnabled()}
              billingConfigured={isBillingConfigured()}
              upiEnabled={upiEnabled}
            />
          </div>

          <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="size-3.5" />
            {upiMeta
              ? 'UPI payments are matched to your account after the organiser verifies the reference.'
              : 'Payments are handled by Stripe. We never see your card details.'}
          </p>
        </section>

        <aside className="space-y-5">
          <section className="rounded-2xl border bg-card p-5 shadow-soft" aria-labelledby="pricing-heading">
            <h2 id="pricing-heading" className="text-lg">
              Plans
            </h2>
            <div className="mt-3 space-y-2">
              {upiEnabled
                ? upiPlans.map((plan) => (
                    <div key={plan.id} className="flex items-center justify-between rounded-xl border p-3">
                      <div>
                        <p className="text-sm font-semibold">{plan.label}</p>
                        <p className="text-xs text-muted-foreground">
                          {plan.durationDays} days of Premium · pay by UPI
                        </p>
                      </div>
                      <p className="text-sm font-semibold">
                        {plan.amountLabel}
                        <span className="block text-[10px] font-normal text-muted-foreground">
                          one-time
                        </span>
                      </p>
                    </div>
                  ))
                : Object.entries(PLANS).map(([key, plan]) => (
                    <div key={key} className="flex items-center justify-between rounded-xl border p-3">
                      <div>
                        <p className="text-sm font-semibold">{plan.label}</p>
                        <p className="text-xs text-muted-foreground">{plan.note}</p>
                      </div>
                      <p className="text-sm font-semibold">
                        {plan.priceLabel}
                        <span className="block text-[10px] font-normal text-muted-foreground">
                          {plan.cadence}
                        </span>
                      </p>
                    </div>
                  ))}
            </div>
            {entitlement.isPremium ? (
              <p className="mt-3 flex items-center gap-1.5 text-xs text-success">
                <CheckCircle2 className="size-3.5" /> Premium is included in this account.
              </p>
            ) : (
              <Link href="/pricing" className={cn(buttonVariants({ size: 'sm' }), 'mt-3 w-full gap-1.5')}>
                <Sparkles className="size-3.5" /> Compare plans
              </Link>
            )}
          </section>

          <section className="rounded-2xl border bg-secondary/40 p-5 text-xs leading-5 text-muted-foreground">
            <p className="flex items-center gap-1.5 font-semibold text-foreground">
              <ShieldCheck className="size-4 text-primary" /> Billing safety
            </p>
            <p className="mt-2">
              {upiEnabled
                ? 'UPI references are verified against the bank/UPI statement before access changes. Submitting a reference never unlocks Premium by itself.'
                : 'Card updates, invoices, and cancellation are handled in the Stripe customer portal. Access changes are driven by signed Stripe webhooks — not by the browser.'}
            </p>
          </section>
        </aside>
      </div>

      {upiEnabled ? (
        <UpiPaymentPanel
          plans={upiPlans}
          qrByPlan={upiQrByPlan}
          staticQrPath={staticQrPath}
          upiId={upiId}
          payeeName={upiPayeeName}
          isPremium={entitlement.isPremium}
        />
      ) : null}

      {manualPayments.length ? (
        <section className="mt-8" aria-labelledby="upi-history-heading">
          <h2 id="upi-history-heading" className="flex items-center gap-2 text-xl">
            <Receipt className="size-5 text-primary" /> UPI payment history
          </h2>
          <div className="mt-4 overflow-hidden rounded-2xl border bg-card shadow-soft">
            <div className="hidden grid-cols-[1fr_0.8fr_0.9fr_1.2fr_0.8fr] gap-3 bg-secondary/50 px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground sm:grid">
              <span>Submitted</span>
              <span>Plan</span>
              <span>Amount</span>
              <span>UTR</span>
              <span className="text-right">Status</span>
            </div>
            <div className="divide-y">
              {manualPayments.map((payment) => (
                <div
                  key={payment.id}
                  className="grid grid-cols-2 gap-2 px-4 py-3 text-sm sm:grid-cols-[1fr_0.8fr_0.9fr_1.2fr_0.8fr] sm:items-center"
                >
                  <span className="text-muted-foreground">
                    {formatEventDateTime(payment.createdAt)}
                  </span>
                  <span className="capitalize">{payment.plan.toLowerCase()}</span>
                  <span>{formatInr(payment.amountInr)}</span>
                  <span className="truncate font-mono text-xs">{payment.utr}</span>
                  <span className="col-span-2 flex flex-col items-end gap-1 sm:col-span-1">
                    <Badge variant={paymentStatusVariant(payment.status)}>
                      {payment.status.toLowerCase()}
                    </Badge>
                    {payment.status === 'REJECTED' && payment.rejectionReason ? (
                      <span className="max-w-[16rem] text-right text-[11px] text-danger">
                        {payment.rejectionReason}
                      </span>
                    ) : null}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      <section className="mt-8" aria-labelledby="invoices-heading">
        <h2 id="invoices-heading" className="flex items-center gap-2 text-xl">
          <Receipt className="size-5 text-primary" /> Invoices
        </h2>
        <div className="mt-4 overflow-hidden rounded-2xl border bg-card shadow-soft">
          {invoices.length ? (
            <div className="divide-y">
              <div className="hidden grid-cols-[1.1fr_1fr_1fr_auto] gap-3 bg-secondary/50 px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground sm:grid">
                <span>Invoice</span>
                <span>Date</span>
                <span>Amount</span>
                <span className="text-right">Receipt</span>
              </div>
              {invoices.map((invoice) => (
                <div
                  key={invoice.id}
                  className="grid grid-cols-2 gap-2 px-4 py-3 text-sm sm:grid-cols-[1.1fr_1fr_1fr_auto] sm:items-center"
                >
                  <span className="font-medium">{invoice.number}</span>
                  <span className="text-muted-foreground">
                    {formatEventDate(invoice.created)}
                  </span>
                  <span>
                    {formatMoney(invoice.amount, invoice.currency.toUpperCase())}
                    <span className="ml-2 rounded-full bg-secondary px-2 py-0.5 text-[10px] capitalize text-muted-foreground">
                      {invoice.status}
                    </span>
                  </span>
                  <span className="col-span-2 flex justify-end gap-3 sm:col-span-1">
                    {invoice.hostedInvoiceUrl ? (
                      <a
                        href={invoice.hostedInvoiceUrl}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                      >
                        View <ExternalLink className="size-3" />
                      </a>
                    ) : null}
                    {invoice.pdfUrl ? (
                      <a
                        href={invoice.pdfUrl}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="text-xs font-medium text-muted-foreground hover:text-foreground"
                      >
                        PDF
                      </a>
                    ) : null}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-6">
              <EmptyState
                icon={<Receipt className="size-6" />}
                title="No invoices yet"
                description={
                  entitlement.isPremium
                    ? 'Invoices will appear here after the first charge. During a trial, there is nothing to bill.'
                    : 'Invoices appear here after you start a paid membership.'
                }
                actionLabel="See plans"
                actionHref="/pricing"
              />
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function planLabel(priceId: string | null) {
  if (!priceId) return 'Premium';
  if (priceId === 'upi_manual_yearly') return 'Premium yearly (UPI)';
  if (priceId === 'upi_manual_monthly') return 'Premium monthly (UPI)';
  if (priceId === process.env.STRIPE_PRICE_ANNUAL) return 'Premium annual';
  return 'Premium monthly';
}

const UPI_NOTICES: Record<string, { tone: 'success' | 'danger' | 'warning'; message: string }> = {
  submitted: {
    tone: 'success',
    message:
      'Payment submitted. Premium is switched on after the reference is verified — usually within a few hours.',
  },
  invalid: {
    tone: 'danger',
    message: 'Enter a valid UPI reference (UTR) — 8 to 30 letters or numbers.',
  },
  duplicate: {
    tone: 'danger',
    message: 'You already submitted this UTR. Check the reference or contact support.',
  },
  unavailable: {
    tone: 'danger',
    message:
      'That reference could not be accepted. Double-check the UTR and try again, or contact support if you believe it is correct.',
  },
  rate_limited: {
    tone: 'warning',
    message: 'Too many payment submissions. Please wait a little before trying again.',
  },
  too_many: {
    tone: 'warning',
    message: 'You already have 3 payments waiting for review. Give us a moment to verify them.',
  },
  not_configured: {
    tone: 'danger',
    message: 'UPI payments are not configured in this environment.',
  },
  verify: {
    tone: 'warning',
    message: 'Verify your email address before submitting a UPI payment. This protects the payment queue from throwaway accounts.',
  },
};

function paymentStatusVariant(status: 'PENDING' | 'APPROVED' | 'REJECTED') {
  if (status === 'APPROVED') return 'success' as const;
  if (status === 'REJECTED') return 'danger' as const;
  return 'warning' as const;
}
