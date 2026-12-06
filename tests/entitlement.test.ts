import { describe, expect, it } from 'vitest';
import {
  canViewVip,
  entitlementMessage,
  getUserEntitlement,
  GRACE_PERIOD_DAYS,
} from '@/lib/entitlement';

const NOW = new Date('2026-06-15T12:00:00.000Z');
const DAY = 86_400_000;
const daysFromNow = (days: number) => new Date(NOW.getTime() + days * DAY);

describe('getUserEntitlement', () => {
  it('returns no_subscription for a missing subscription', () => {
    const result = getUserEntitlement(null, NOW);
    expect(result).toMatchObject({
      isPremium: false,
      reason: 'no_subscription',
      status: 'none',
      premiumUntil: null,
    });
  });

  it('grants premium while an active subscription is inside its period', () => {
    const result = getUserEntitlement(
      { status: 'active', currentPeriodEnd: daysFromNow(10) },
      NOW,
    );
    expect(result.isPremium).toBe(true);
    expect(result.reason).toBe('active');
    expect(result.premiumUntil).toEqual(daysFromNow(10));
    expect(result.daysRemaining).toBe(10);
  });

  it('grants premium for a trialing subscription', () => {
    const result = getUserEntitlement(
      { status: 'trialing', currentPeriodEnd: daysFromNow(5) },
      NOW,
    );
    expect(result.isPremium).toBe(true);
    expect(result.reason).toBe('trialing');
  });

  it('reports cancel_at_period_end while still granting access', () => {
    const result = getUserEntitlement(
      { status: 'active', currentPeriodEnd: daysFromNow(12), cancelAtPeriodEnd: true },
      NOW,
    );
    expect(result.isPremium).toBe(true);
    expect(result.reason).toBe('cancel_at_period_end');
    expect(result.cancelAtPeriodEnd).toBe(true);
  });

  it('keeps a canceled subscription premium until its period end', () => {
    const result = getUserEntitlement(
      { status: 'canceled', currentPeriodEnd: daysFromNow(2) },
      NOW,
    );
    expect(result.isPremium).toBe(true);
    expect(result.reason).toBe('canceled_until_period_end');
    expect(result.premiumUntil).toEqual(daysFromNow(2));
  });

  it('drops a canceled subscription after the period ends', () => {
    const result = getUserEntitlement(
      { status: 'canceled', currentPeriodEnd: daysFromNow(-1) },
      NOW,
    );
    expect(result.isPremium).toBe(false);
    expect(result.reason).toBe('expired');
    expect(result.daysRemaining).toBe(0);
  });

  it('drops an active subscription once its period has elapsed', () => {
    const result = getUserEntitlement(
      { status: 'active', currentPeriodEnd: daysFromNow(-1) },
      NOW,
    );
    expect(result.isPremium).toBe(false);
    expect(result.reason).toBe('expired');
  });

  it('grants a dunning grace period for past_due inside the window', () => {
    const periodEnd = daysFromNow(-2);
    const result = getUserEntitlement({ status: 'past_due', currentPeriodEnd: periodEnd }, NOW);
    expect(result.isPremium).toBe(true);
    expect(result.reason).toBe('past_due_grace');
    expect(result.graceEndsAt).toEqual(new Date(periodEnd.getTime() + GRACE_PERIOD_DAYS * DAY));
    expect(result.premiumUntil).toEqual(result.graceEndsAt);
  });

  it('allows past_due exactly at the grace boundary', () => {
    const periodEnd = new Date(NOW.getTime() - GRACE_PERIOD_DAYS * DAY);
    const result = getUserEntitlement({ status: 'past_due', currentPeriodEnd: periodEnd }, NOW);
    expect(result.isPremium).toBe(true);
    expect(result.reason).toBe('past_due_grace');
  });

  it('revokes past_due access after the grace window', () => {
    const periodEnd = new Date(NOW.getTime() - (GRACE_PERIOD_DAYS * DAY + 1));
    const result = getUserEntitlement({ status: 'past_due', currentPeriodEnd: periodEnd }, NOW);
    expect(result.isPremium).toBe(false);
    expect(result.reason).toBe('past_due_expired');
    expect(result.premiumUntil).toBeNull();
  });

  it.each(['unpaid', 'incomplete', 'incomplete_expired', 'paused'])(
    'treats %s as inactive',
    (status) => {
      const result = getUserEntitlement(
        { status, currentPeriodEnd: daysFromNow(30) },
        NOW,
      );
      expect(result.isPremium).toBe(false);
      expect(result.reason).toBe('inactive');
    },
  );

  it('treats an invalid period end as inactive', () => {
    const result = getUserEntitlement(
      { status: 'active', currentPeriodEnd: 'not-a-date' },
      NOW,
    );
    expect(result.isPremium).toBe(false);
    expect(result.reason).toBe('inactive');
  });

  it('accepts ISO strings for currentPeriodEnd', () => {
    const result = getUserEntitlement(
      { status: 'active', currentPeriodEnd: daysFromNow(3).toISOString() },
      NOW,
    );
    expect(result.isPremium).toBe(true);
    expect(result.daysRemaining).toBe(3);
  });
});

describe('canViewVip', () => {
  it('mirrors the entitlement flag', () => {
    expect(canViewVip(getUserEntitlement(null, NOW))).toBe(false);
    expect(
      canViewVip(getUserEntitlement({ status: 'active', currentPeriodEnd: daysFromNow(1) }, NOW)),
    ).toBe(true);
  });
});

describe('entitlementMessage', () => {
  it('warns about failed payments during grace', () => {
    const result = getUserEntitlement(
      { status: 'past_due', currentPeriodEnd: daysFromNow(-1) },
      NOW,
    );
    expect(entitlementMessage(result)).toMatch(/last payment failed/i);
  });

  it('explains a canceled membership that is still active', () => {
    const result = getUserEntitlement(
      { status: 'active', currentPeriodEnd: daysFromNow(8), cancelAtPeriodEnd: true },
      NOW,
    );
    expect(entitlementMessage(result)).toMatch(/canceled and stays active/i);
  });

  it('returns null when there is nothing to say', () => {
    expect(
      entitlementMessage(getUserEntitlement({ status: 'active', currentPeriodEnd: daysFromNow(8) }, NOW)),
    ).toBeNull();
  });
});
