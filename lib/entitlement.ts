/**
 * The single source of truth for premium entitlement.
 *
 * Pure and dependency-free so it can be unit-tested exhaustively and reused
 * on the server (route guards, pages, APIs, webhooks). Never trust a client
 * value: every gated surface calls this with the subscription row from the DB.
 */

export const GRACE_PERIOD_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

export type SubscriptionStatusValue =
  | 'active'
  | 'trialing'
  | 'past_due'
  | 'canceled'
  | 'unpaid'
  | 'incomplete'
  | 'incomplete_expired'
  | 'paused';

export type SubscriptionLike = {
  status: SubscriptionStatusValue | string;
  currentPeriodEnd: Date | string;
  cancelAtPeriodEnd?: boolean | null;
  priceId?: string | null;
};

export type EntitlementReason =
  | 'active'
  | 'trialing'
  | 'cancel_at_period_end'
  | 'canceled_until_period_end'
  | 'past_due_grace'
  | 'no_subscription'
  | 'expired'
  | 'past_due_expired'
  | 'inactive';

export type Entitlement = {
  isPremium: boolean;
  reason: EntitlementReason;
  status: SubscriptionStatusValue | 'none';
  /** When premium access ends (period end, or grace end for past_due). */
  premiumUntil: Date | null;
  graceEndsAt: Date | null;
  cancelAtPeriodEnd: boolean;
  daysRemaining: number | null;
};

function toDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function getUserEntitlement(
  subscription: SubscriptionLike | null | undefined,
  now: Date = new Date(),
): Entitlement {
  const none: Entitlement = {
    isPremium: false,
    reason: 'no_subscription',
    status: 'none',
    premiumUntil: null,
    graceEndsAt: null,
    cancelAtPeriodEnd: false,
    daysRemaining: null,
  };

  if (!subscription) return none;

  const status = subscription.status as SubscriptionStatusValue;
  const periodEnd = toDate(subscription.currentPeriodEnd);
  const cancelAtPeriodEnd = Boolean(subscription.cancelAtPeriodEnd);

  if (!periodEnd) {
    return { ...none, status, reason: 'inactive' };
  }

  const daysRemaining = Math.max(
    0,
    Math.ceil((periodEnd.getTime() - now.getTime()) / DAY_MS),
  );

  const isActive = status === 'active' || status === 'trialing';
  if (isActive && now.getTime() < periodEnd.getTime()) {
    return {
      isPremium: true,
      reason: cancelAtPeriodEnd ? 'cancel_at_period_end' : status === 'trialing' ? 'trialing' : 'active',
      status,
      premiumUntil: periodEnd,
      graceEndsAt: null,
      cancelAtPeriodEnd,
      daysRemaining,
    };
  }

  // Stripe may report `canceled` while access is still paid through period end.
  if (status === 'canceled' && now.getTime() < periodEnd.getTime()) {
    return {
      isPremium: true,
      reason: 'canceled_until_period_end',
      status,
      premiumUntil: periodEnd,
      graceEndsAt: null,
      cancelAtPeriodEnd,
      daysRemaining,
    };
  }

  // Dunning: keep access for a short grace window after the paid period ends.
  if (status === 'past_due') {
    const graceEndsAt = new Date(periodEnd.getTime() + GRACE_PERIOD_DAYS * DAY_MS);
    if (now.getTime() <= graceEndsAt.getTime()) {
      return {
        isPremium: true,
        reason: 'past_due_grace',
        status,
        premiumUntil: graceEndsAt,
        graceEndsAt,
        cancelAtPeriodEnd,
        daysRemaining,
      };
    }
    return {
      isPremium: false,
      reason: 'past_due_expired',
      status,
      premiumUntil: null,
      graceEndsAt,
      cancelAtPeriodEnd,
      daysRemaining: 0,
    };
  }

  if (isActive) {
    return {
      isPremium: false,
      reason: 'expired',
      status,
      premiumUntil: null,
      graceEndsAt: null,
      cancelAtPeriodEnd,
      daysRemaining: 0,
    };
  }

  if (status === 'canceled') {
    return {
      isPremium: false,
      reason: 'expired',
      status,
      premiumUntil: null,
      graceEndsAt: null,
      cancelAtPeriodEnd,
      daysRemaining: 0,
    };
  }

  return {
    isPremium: false,
    reason: 'inactive',
    status,
    premiumUntil: null,
    graceEndsAt: null,
    cancelAtPeriodEnd,
    daysRemaining,
  };
}

export function canViewVip(entitlement: Entitlement) {
  return entitlement.isPremium;
}

export function entitlementMessage(entitlement: Entitlement): string | null {
  if (entitlement.reason === 'past_due_grace') {
    const date = entitlement.graceEndsAt
      ? entitlement.graceEndsAt.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
      : 'soon';
    return `Your last payment failed. Premium stays on until ${date} while we retry — update your billing details to avoid interruption.`;
  }
  if (entitlement.reason === 'cancel_at_period_end' || entitlement.reason === 'canceled_until_period_end') {
    const date = entitlement.premiumUntil
      ? entitlement.premiumUntil.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
      : 'the end of your period';
    return `Your membership is canceled and stays active until ${date}. You can restart anytime.`;
  }
  return null;
}
