import 'server-only';
import Stripe from 'stripe';
import type { SubscriptionStatus } from '@prisma/client';
import { getEnv, isBillingConfigured } from '@/lib/env';
import { absoluteUrl } from '@/lib/utils';
import { prisma } from '@/lib/db';
import { ApiError } from '@/lib/guards';
import { audit } from '@/lib/audit';
import type { SessionUser } from '@/lib/guards';

export const PLANS = {
  monthly: {
    label: 'Monthly',
    priceLabel: '$7',
    cadence: 'per month',
    note: 'Billed monthly. Cancel anytime.',
  },
  annual: {
    label: 'Annual',
    priceLabel: '$60',
    cadence: 'per year',
    note: 'Two months free compared with monthly.',
  },
} as const;

export type BillingInterval = keyof typeof PLANS;

let stripeClient: Stripe | null = null;

export function getStripe(): Stripe | null {
  if (!isBillingConfigured()) return null;
  if (!stripeClient) {
    stripeClient = new Stripe(getEnv().STRIPE_SECRET_KEY!, {
      appInfo: { name: 'Local-Event Hub', version: '1.0.0' },
      maxNetworkRetries: 2,
      timeout: 20_000,
    });
  }
  return stripeClient;
}

export function getPriceId(interval: BillingInterval): string {
  const env = getEnv();
  const priceId = interval === 'annual' ? env.STRIPE_PRICE_ANNUAL : env.STRIPE_PRICE_MONTHLY;
  if (!priceId) throw new ApiError(503, 'billing_not_configured', 'Billing is not configured yet.');
  return priceId;
}

export async function getOrCreateStripeCustomer(user: SessionUser): Promise<string> {
  const stripe = getStripe();
  if (!stripe) throw new ApiError(503, 'billing_not_configured', 'Billing is not configured yet.');

  const existing = await prisma.subscription.findUnique({
    where: { userId: user.id },
    select: { stripeCustomerId: true },
  });
  if (existing?.stripeCustomerId) return existing.stripeCustomerId;

  const customer = await stripe.customers.create(
    {
      email: user.email,
      name: user.name ?? undefined,
      metadata: { userId: user.id },
    },
    { idempotencyKey: `customer-create-${user.id}` },
  );

  await prisma.subscription.upsert({
    where: { userId: user.id },
    update: { stripeCustomerId: customer.id },
    create: {
      userId: user.id,
      stripeCustomerId: customer.id,
      status: 'incomplete',
      currentPeriodEnd: new Date(),
    },
  });

  return customer.id;
}

export async function createCheckoutSession(user: SessionUser, interval: BillingInterval) {
  const stripe = getStripe();
  if (!stripe) throw new ApiError(503, 'billing_not_configured', 'Billing is not configured yet.');

  const priceId = getPriceId(interval);
  const customer = await getOrCreateStripeCustomer(user);

  return stripe.checkout.sessions.create(
    {
      mode: 'subscription',
      customer,
      client_reference_id: user.id,
      line_items: [{ price: priceId, quantity: 1 }],
      subscription_data: {
        trial_period_days: 7,
        metadata: { userId: user.id, interval },
      },
      metadata: { userId: user.id, interval },
      allow_promotion_codes: true,
      billing_address_collection: 'auto',
      success_url: absoluteUrl('/api/billing/return?session_id={CHECKOUT_SESSION_ID}'),
      cancel_url: absoluteUrl('/pricing?canceled=1'),
    },
    { idempotencyKey: `checkout-${user.id}-${interval}-${Math.floor(Date.now() / 600_000)}` },
  );
}

/**
 * Reconcile a completed Checkout Session immediately after redirect.
 *
 * Webhooks remain the source of truth, but Stripe delivery can lag by a few
 * seconds. This verifies the session belongs to the signed-in user and writes
 * the authoritative subscription snapshot so access is instant on return.
 */
export async function syncCheckoutSession(userId: string, sessionId: string): Promise<boolean> {
  const stripe = getStripe();
  if (!stripe || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return false;

  const session = await stripe.checkout.sessions.retrieve(sessionId, {
    expand: ['subscription'],
  });
  const owner = session.metadata?.userId ?? session.client_reference_id ?? null;
  if (owner !== userId || session.status !== 'complete') return false;

  let subscription: Stripe.Subscription | null = null;
  if (session.subscription && typeof session.subscription === 'object') {
    subscription = session.subscription;
  } else if (typeof session.subscription === 'string') {
    subscription = await stripe.subscriptions.retrieve(session.subscription);
  }
  if (!subscription) return false;
  if (subscription.metadata?.userId && subscription.metadata.userId !== userId) return false;

  const like = subscription as unknown as SubscriptionLike;
  const data = {
    stripeCustomerId: subscriptionCustomerId(like),
    stripeSubscriptionId: subscription.id,
    status: subscription.status as SubscriptionStatus,
    priceId: subscriptionPriceId(like),
    currentPeriodEnd: subscriptionPeriodEnd(like),
    cancelAtPeriodEnd: Boolean(subscription.cancel_at_period_end),
  };

  await prisma.subscription.upsert({
    where: { userId },
    update: data,
    create: { userId, ...data },
  });

  await audit({
    actorUserId: userId,
    action: 'billing.checkout_synced',
    targetType: 'subscription',
    targetId: userId,
    metadata: { sessionId, subscriptionId: subscription.id, status: data.status },
  });

  return true;
}

export async function createPortalSession(user: SessionUser) {
  const stripe = getStripe();
  if (!stripe) throw new ApiError(503, 'billing_not_configured', 'Billing is not configured yet.');

  const subscription = await prisma.subscription.findUnique({
    where: { userId: user.id },
    select: { stripeCustomerId: true },
  });

  if (!subscription?.stripeCustomerId) {
    throw new ApiError(409, 'no_billing_account', 'Start a membership before opening the billing portal.');
  }

  return stripe.billingPortal.sessions.create({
    customer: subscription.stripeCustomerId,
    return_url: absoluteUrl('/account/billing'),
  });
}

export async function listInvoices(userId: string) {
  const stripe = getStripe();
  if (!stripe) return [];
  const subscription = await prisma.subscription.findUnique({
    where: { userId },
    select: { stripeCustomerId: true },
  });
  if (!subscription?.stripeCustomerId) return [];

  try {
    const invoices = await stripe.invoices.list({ customer: subscription.stripeCustomerId, limit: 12 });
    return invoices.data.map((invoice) => ({
      id: invoice.id ?? invoice.number ?? 'invoice',
      number: invoice.number ?? '—',
      status: invoice.status ?? 'unknown',
      amount: invoice.amount_paid ?? invoice.amount_due ?? 0,
      currency: invoice.currency ?? 'usd',
      created: new Date((invoice.created ?? Date.now() / 1000) * 1000).toISOString(),
      hostedInvoiceUrl: invoice.hosted_invoice_url ?? null,
      pdfUrl: invoice.invoice_pdf ?? null,
    }));
  } catch {
    return [];
  }
}

export type SubscriptionLike = {
  id: string;
  status: string;
  customer: string | Stripe.Customer | Stripe.DeletedCustomer | null;
  metadata?: Record<string, string> | null;
  cancel_at_period_end?: boolean;
  current_period_end?: number;
  plan?: { id?: string } | null;
  items?: {
    data?: Array<{
      current_period_end?: number;
      price?: { id?: string } | null;
    }>;
  } | null;
};

/** Stripe moved current_period_end onto subscription items in newer API versions. */
export function subscriptionPeriodEnd(subscription: SubscriptionLike): Date {
  const candidates = [
    subscription.current_period_end ?? 0,
    ...(subscription.items?.data ?? []).map((item) => item.current_period_end ?? 0),
  ].filter((value) => Number.isFinite(value) && value > 0);

  const seconds = candidates.length > 0 ? Math.max(...candidates) : Math.floor(Date.now() / 1000) + 30 * 86_400;
  return new Date(seconds * 1000);
}

export function subscriptionPriceId(subscription: SubscriptionLike): string | null {
  return subscription.items?.data?.[0]?.price?.id ?? subscription.plan?.id ?? null;
}

export function subscriptionCustomerId(subscription: SubscriptionLike): string | null {
  const customer = subscription.customer;
  if (!customer) return null;
  return typeof customer === 'string' ? customer : customer.id;
}
