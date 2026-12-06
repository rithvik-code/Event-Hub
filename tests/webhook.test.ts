import { beforeEach, describe, expect, it, vi } from 'vitest';
import type Stripe from 'stripe';
import {
  processStripeEvent,
  type BillingStore,
  type SubscriptionSnapshot,
} from '@/lib/billing/webhook';

vi.mock('@/lib/billing/stripe', () => ({
  subscriptionCustomerId: (subscription: {
    customer?: string | { id?: string } | null;
  }) => {
    const customer = subscription.customer;
    if (!customer) return null;
    return typeof customer === 'string' ? customer : (customer.id ?? null);
  },
  subscriptionPeriodEnd: (subscription: {
    current_period_end?: number;
    items?: { data?: Array<{ current_period_end?: number }> } | null;
  }) => {
    const candidates = [
      subscription.current_period_end ?? 0,
      ...(subscription.items?.data ?? []).map((item) => item.current_period_end ?? 0),
    ].filter((value) => Number.isFinite(value) && value > 0);
    const seconds =
      candidates.length > 0 ? Math.max(...candidates) : Math.floor(Date.now() / 1000) + 30 * 86_400;
    return new Date(seconds * 1000);
  },
  subscriptionPriceId: (subscription: {
    plan?: { id?: string } | null;
    items?: { data?: Array<{ price?: { id?: string } | null }> } | null;
  }) => subscription.items?.data?.[0]?.price?.id ?? subscription.plan?.id ?? null,
}));

type AuditRecord = {
  action: string;
  targetType: string;
  targetId?: string | null;
  metadata?: Record<string, unknown>;
};

class MemoryStore implements BillingStore {
  claimed = new Set<string>();
  finished = new Set<string>();
  failed = new Set<string>();
  snapshots = new Map<string, SubscriptionSnapshot>();
  byCustomer = new Map<string, { userId: string; currentPeriodEnd: Date; priceId: string | null }>();
  audits: AuditRecord[] = [];
  failNextUpsert = false;

  async beginEvent(eventId: string) {
    if (this.claimed.has(eventId)) return false;
    this.claimed.add(eventId);
    return true;
  }

  async finishEvent(eventId: string) {
    this.finished.add(eventId);
  }

  async failEvent(eventId: string) {
    this.failed.add(eventId);
    // Simulate a retryable event: release the claim.
    this.claimed.delete(eventId);
  }

  async findUserIdByCustomer(customerId: string) {
    return this.byCustomer.get(customerId)?.userId ?? null;
  }

  async getSubscriptionByCustomer(customerId: string) {
    return this.byCustomer.get(customerId) ?? null;
  }

  async upsertSubscription(snapshot: SubscriptionSnapshot) {
    if (this.failNextUpsert) {
      this.failNextUpsert = false;
      throw new Error('database unavailable');
    }
    this.snapshots.set(snapshot.userId, snapshot);
  }

  async audit(input: AuditRecord) {
    this.audits.push(input);
  }
}

const PERIOD_END = Math.floor(new Date('2026-12-31T00:00:00.000Z').getTime() / 1000);

function subscription(overrides: Record<string, unknown> = {}) {
  return {
    id: 'sub_123',
    status: 'active',
    customer: 'cus_123',
    current_period_end: PERIOD_END,
    cancel_at_period_end: false,
    metadata: { userId: 'user_1' },
    items: { data: [{ current_period_end: PERIOD_END, price: { id: 'price_monthly' } }] },
    ...overrides,
  };
}

function event(type: string, object: unknown, id = 'evt_1') {
  return { id, type, data: { object } } as unknown as Stripe.Event;
}

let store: MemoryStore;

beforeEach(() => {
  store = new MemoryStore();
});

describe('processStripeEvent idempotency', () => {
  it('processes a new event and marks it finished', async () => {
    const result = await processStripeEvent(
      event('customer.subscription.updated', subscription()),
      { store, retrieveSubscription: async () => null },
    );
    expect(result.status).toBe('processed');
    expect(store.finished.has('evt_1')).toBe(true);
    expect(store.snapshots.get('user_1')).toMatchObject({
      status: 'active',
      priceId: 'price_monthly',
      currentPeriodEnd: new Date(PERIOD_END * 1000),
    });
  });

  it('ignores a duplicate delivery without side effects', async () => {
    store.claimed.add('evt_1');
    const result = await processStripeEvent(
      event('customer.subscription.updated', subscription()),
      { store, retrieveSubscription: async () => null },
    );
    expect(result.status).toBe('duplicate');
    expect(store.snapshots.size).toBe(0);
    expect(store.audits).toHaveLength(0);
  });

  it('ignores event types the app does not handle', async () => {
    const result = await processStripeEvent(
      event('customer.created', { id: 'cus_123' }),
      { store, retrieveSubscription: async () => null },
    );
    expect(result.status).toBe('ignored');
    expect(store.finished.has('evt_1')).toBe(true);
  });
});

describe('checkout.session.completed', () => {
  it('loads the subscription and grants access from metadata', async () => {
    const result = await processStripeEvent(
      event('checkout.session.completed', {
        id: 'cs_test_1',
        metadata: { userId: 'user_1' },
        subscription: 'sub_123',
        customer: 'cus_123',
      }),
      { store, retrieveSubscription: async () => subscription() },
    );
    expect(result.status).toBe('processed');
    expect(store.snapshots.get('user_1')?.status).toBe('active');
    expect(store.audits[0]).toMatchObject({
      action: 'stripe.checkout.session.completed',
      targetId: 'user_1',
    });
  });

  it('falls back to a trialing state when the subscription cannot be loaded', async () => {
    const result = await processStripeEvent(
      event('checkout.session.completed', {
        metadata: { userId: 'user_1' },
        subscription: 'sub_123',
        customer: 'cus_123',
      }),
      { store, retrieveSubscription: async () => null },
    );
    expect(result.status).toBe('processed');
    expect(store.snapshots.get('user_1')).toMatchObject({
      status: 'trialing',
      stripeSubscriptionId: 'sub_123',
      priceId: null,
    });
  });
});

describe('subscription lifecycle', () => {
  it('stores cancel-at-period-end updates', async () => {
    await processStripeEvent(
      event('customer.subscription.updated', subscription({ cancel_at_period_end: true })),
      { store, retrieveSubscription: async () => null },
    );
    expect(store.snapshots.get('user_1')?.cancelAtPeriodEnd).toBe(true);
  });

  it('forces canceled status when Stripe deletes a subscription', async () => {
    await processStripeEvent(
      event('customer.subscription.deleted', subscription({ status: 'active' })),
      { store, retrieveSubscription: async () => null },
    );
    expect(store.snapshots.get('user_1')?.status).toBe('canceled');
  });

  it('maps unknown Stripe statuses to incomplete', async () => {
    await processStripeEvent(
      event('customer.subscription.updated', subscription({ status: 'some_new_status' })),
      { store, retrieveSubscription: async () => null },
    );
    expect(store.snapshots.get('user_1')?.status).toBe('incomplete');
  });
});

describe('invoice events and dunning', () => {
  it('marks a subscription past_due after a failed invoice', async () => {
    await processStripeEvent(
      event('invoice.payment_failed', {
        id: 'in_1',
        customer: 'cus_123',
        subscription: 'sub_123',
      }),
      { store, retrieveSubscription: async () => subscription({ status: 'past_due' }) },
    );
    expect(store.snapshots.get('user_1')?.status).toBe('past_due');
  });

  it('reactivates a past_due subscription when payment succeeds', async () => {
    await processStripeEvent(
      event('invoice.payment_succeeded', {
        id: 'in_2',
        customer: 'cus_123',
        subscription: 'sub_123',
      }),
      { store, retrieveSubscription: async () => subscription({ status: 'past_due' }) },
    );
    expect(store.snapshots.get('user_1')?.status).toBe('active');
  });

  it('handles invoice events without a subscription fetch using the stored period', async () => {
    store.byCustomer.set('cus_123', {
      userId: 'user_1',
      currentPeriodEnd: new Date('2026-11-01T00:00:00.000Z'),
      priceId: 'price_annual',
    });

    await processStripeEvent(
      event('invoice.payment_succeeded', {
        id: 'in_3',
        customer: 'cus_123',
        subscription: null,
        period_end: PERIOD_END,
      }),
      { store },
    );

    expect(store.snapshots.get('user_1')).toMatchObject({
      status: 'active',
      priceId: 'price_annual',
      currentPeriodEnd: new Date(PERIOD_END * 1000),
    });
  });

  it('ignores invoice events for unknown customers', async () => {
    const result = await processStripeEvent(
      event('invoice.payment_failed', { id: 'in_4', customer: 'cus_unknown', subscription: null }),
      { store },
    );
    expect(result.status).toBe('ignored');
  });
});

describe('failure handling', () => {
  it('releases the event and rethrows so Stripe can retry', async () => {
    store.failNextUpsert = true;
    await expect(
      processStripeEvent(event('customer.subscription.updated', subscription()), {
        store,
        retrieveSubscription: async () => null,
      }),
    ).rejects.toThrow('database unavailable');

    expect(store.failed.has('evt_1')).toBe(true);
    expect(store.claimed.has('evt_1')).toBe(false);

    const retry = await processStripeEvent(
      event('customer.subscription.updated', subscription()),
      { store, retrieveSubscription: async () => null },
    );
    expect(retry.status).toBe('processed');
    expect(store.snapshots.get('user_1')?.status).toBe('active');
  });
});
