import type Stripe from 'stripe';
import {
  subscriptionCustomerId,
  subscriptionPeriodEnd,
  subscriptionPriceId,
  type SubscriptionLike,
} from '@/lib/billing/stripe';

export type SubscriptionSnapshot = {
  userId: string;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  status: string;
  priceId: string | null;
  currentPeriodEnd: Date;
  cancelAtPeriodEnd: boolean;
};

export interface BillingStore {
  /** Returns true when this event should be processed (new or previous failure). */
  beginEvent(eventId: string, type: string): Promise<boolean>;
  finishEvent(eventId: string): Promise<void>;
  failEvent(eventId: string): Promise<void>;
  findUserIdByCustomer(customerId: string): Promise<string | null>;
  getSubscriptionByCustomer(
    customerId: string,
  ): Promise<{ userId: string; currentPeriodEnd: Date; priceId: string | null } | null>;
  upsertSubscription(snapshot: SubscriptionSnapshot): Promise<void>;
  audit(input: {
    action: string;
    targetType: string;
    targetId?: string | null;
    metadata?: Record<string, unknown>;
  }): Promise<void>;
}

export type WebhookResult = {
  status: 'processed' | 'duplicate' | 'ignored';
  eventId: string;
  type: string;
};

type Deps = {
  store: BillingStore;
  retrieveSubscription?: (id: string) => Promise<SubscriptionLike | null>;
};

const PRISMA_STATUSES = new Set([
  'active',
  'trialing',
  'past_due',
  'canceled',
  'unpaid',
  'incomplete',
  'incomplete_expired',
  'paused',
]);

function normalizeStatus(status: string): string {
  return PRISMA_STATUSES.has(status) ? status : 'incomplete';
}

function snapshotFromSubscription(
  subscription: SubscriptionLike,
  userId: string,
): SubscriptionSnapshot {
  return {
    userId,
    stripeCustomerId: subscriptionCustomerId(subscription),
    stripeSubscriptionId: subscription.id,
    status: normalizeStatus(subscription.status),
    priceId: subscriptionPriceId(subscription),
    currentPeriodEnd: subscriptionPeriodEnd(subscription),
    cancelAtPeriodEnd: Boolean(subscription.cancel_at_period_end),
  };
}

async function resolveUserId(
  store: BillingStore,
  subscription: SubscriptionLike,
  fallbackUserId?: string | null,
): Promise<string | null> {
  if (fallbackUserId) return fallbackUserId;
  const metadataUserId = subscription.metadata?.userId;
  if (metadataUserId) return metadataUserId;
  const customerId = subscriptionCustomerId(subscription);
  if (!customerId) return null;
  return store.findUserIdByCustomer(customerId);
}

/**
 * Process a verified Stripe event.
 *
 * Idempotency is enforced by the store: the event id is claimed before any
 * mutation. A duplicate delivery returns `duplicate` without side effects.
 * Failures release the event so Stripe can retry it.
 */
export async function processStripeEvent(event: Stripe.Event, deps: Deps): Promise<WebhookResult> {
  const { store } = deps;

  const shouldProcess = await store.beginEvent(event.id, event.type);
  if (!shouldProcess) {
    return { status: 'duplicate', eventId: event.id, type: event.type };
  }

  try {
    let handled = false;
    let userId: string | null = null;

    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        userId = session.metadata?.userId ?? session.client_reference_id ?? null;
        const subscriptionId =
          typeof session.subscription === 'string' ? session.subscription : session.subscription?.id;

        if (subscriptionId && deps.retrieveSubscription) {
          const subscription = await deps.retrieveSubscription(subscriptionId);
          if (subscription) {
            const resolved = await resolveUserId(store, subscription, userId);
            if (resolved) {
              await store.upsertSubscription(snapshotFromSubscription(subscription, resolved));
              userId = resolved;
              handled = true;
            }
          }
        }
        if (!handled && userId) {
          // Fallback: subscription.created will fill in the authoritative values.
          await store.upsertSubscription({
            userId,
            stripeCustomerId:
              typeof session.customer === 'string' ? session.customer : (session.customer?.id ?? null),
            stripeSubscriptionId: subscriptionId ?? null,
            status: 'trialing',
            priceId: null,
            currentPeriodEnd: new Date(Date.now() + 7 * 86_400_000),
            cancelAtPeriodEnd: false,
          });
          handled = true;
        }
        break;
      }

      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted': {
        const subscription = event.data.object as unknown as SubscriptionLike;
        const resolved = await resolveUserId(store, subscription);
        if (resolved) {
          const snapshot = snapshotFromSubscription(subscription, resolved);
          if (event.type === 'customer.subscription.deleted' && snapshot.status !== 'canceled') {
            snapshot.status = 'canceled';
          }
          await store.upsertSubscription(snapshot);
          userId = resolved;
          handled = true;
        }
        break;
      }

      case 'invoice.payment_succeeded':
      case 'invoice.payment_failed': {
        const invoice = event.data.object as Stripe.Invoice & {
          subscription?: string | { id?: string } | null;
          period_end?: number;
        };
        const subscriptionId =
          typeof invoice.subscription === 'string' ? invoice.subscription : invoice.subscription?.id;
        const customerId =
          typeof invoice.customer === 'string' ? invoice.customer : (invoice.customer?.id ?? null);

        if (subscriptionId && deps.retrieveSubscription) {
          const subscription = await deps.retrieveSubscription(subscriptionId);
          if (subscription) {
            const resolved = await resolveUserId(store, subscription);
            if (resolved) {
              const snapshot = snapshotFromSubscription(subscription, resolved);
              if (event.type === 'invoice.payment_failed') snapshot.status = 'past_due';
              else if (snapshot.status === 'past_due') snapshot.status = 'active';
              await store.upsertSubscription(snapshot);
              userId = resolved;
              handled = true;
            }
          }
        } else if (customerId) {
          const resolved = await store.findUserIdByCustomer(customerId);
          const existing = resolved ? await store.getSubscriptionByCustomer(customerId) : null;
          if (resolved && existing) {
            await store.upsertSubscription({
              userId: resolved,
              stripeCustomerId: customerId,
              stripeSubscriptionId: subscriptionId ?? null,
              status: event.type === 'invoice.payment_failed' ? 'past_due' : 'active',
              priceId: existing.priceId,
              currentPeriodEnd:
                typeof invoice.period_end === 'number' && invoice.period_end > 0
                  ? new Date(invoice.period_end * 1000)
                  : existing.currentPeriodEnd,
              cancelAtPeriodEnd: false,
            });
            userId = resolved;
            handled = true;
          }
        }
        break;
      }

      default:
        break;
    }

    if (handled) {
      await store.audit({
        action: `stripe.${event.type}`,
        targetType: 'user',
        targetId: userId,
        metadata: { eventId: event.id, type: event.type },
      });
    }

    await store.finishEvent(event.id);
    return {
      status: handled ? 'processed' : 'ignored',
      eventId: event.id,
      type: event.type,
    };
  } catch (error) {
    await store.failEvent(event.id).catch(() => undefined);
    throw error;
  }
}
