import { describe, expect, it } from 'vitest';
import { computeManualPeriodEnd } from '@/lib/payments/period';
import { manualPaymentRejectSchema, upiPaymentSchema } from '@/lib/validation';

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-12-06T12:00:00.000Z');

describe('computeManualPeriodEnd', () => {
  it('starts from now when there is no subscription', () => {
    const end = computeManualPeriodEnd(null, NOW, 30);
    expect(end.getTime()).toBe(NOW.getTime() + 30 * DAY);
  });

  it('stacks new days on an active period that has time left', () => {
    const existingEnd = new Date(NOW.getTime() + 10 * DAY);
    const end = computeManualPeriodEnd(
      { status: 'active', currentPeriodEnd: existingEnd },
      NOW,
      30,
    );
    expect(end.getTime()).toBe(existingEnd.getTime() + 30 * DAY);
  });

  it('stacks on a canceled period that is still paid through', () => {
    const existingEnd = new Date(NOW.getTime() + 5 * DAY);
    const end = computeManualPeriodEnd(
      { status: 'canceled', currentPeriodEnd: existingEnd },
      NOW,
      365,
    );
    expect(end.getTime()).toBe(existingEnd.getTime() + 365 * DAY);
  });

  it('stacks on a past_due period during grace', () => {
    const existingEnd = new Date(NOW.getTime() + 2 * DAY);
    const end = computeManualPeriodEnd(
      { status: 'past_due', currentPeriodEnd: existingEnd },
      NOW,
      30,
    );
    expect(end.getTime()).toBe(existingEnd.getTime() + 30 * DAY);
  });

  it('starts from now when the paid period already expired', () => {
    const end = computeManualPeriodEnd(
      { status: 'active', currentPeriodEnd: new Date(NOW.getTime() - DAY) },
      NOW,
      30,
    );
    expect(end.getTime()).toBe(NOW.getTime() + 30 * DAY);
  });

  it('never stacks on a non-premium status even if the date is future', () => {
    const end = computeManualPeriodEnd(
      { status: 'unpaid', currentPeriodEnd: new Date(NOW.getTime() + 10 * DAY) },
      NOW,
      30,
    );
    expect(end.getTime()).toBe(NOW.getTime() + 30 * DAY);
  });

  it('accepts an ISO string for the existing period end', () => {
    const existingEnd = new Date(NOW.getTime() + 7 * DAY);
    const end = computeManualPeriodEnd(
      { status: 'trialing', currentPeriodEnd: existingEnd.toISOString() },
      NOW,
      30,
    );
    expect(end.getTime()).toBe(existingEnd.getTime() + 30 * DAY);
  });

  it('returns the base date for a zero-day grant', () => {
    const end = computeManualPeriodEnd(null, NOW, 0);
    expect(end.getTime()).toBe(NOW.getTime());
  });
});

describe('upiPaymentSchema', () => {
  it('accepts and normalises a 12-digit UTR', () => {
    const parsed = upiPaymentSchema.parse({
      plan: 'monthly',
      utr: ' 416382917305 ',
      payerNote: '',
    });
    expect(parsed.utr).toBe('416382917305');
    expect(parsed.plan).toBe('monthly');
  });

  it('accepts a yearly plan with a note', () => {
    const parsed = upiPaymentSchema.parse({
      plan: 'yearly',
      utr: 'ABC12345XYZ',
      payerNote: 'Paid from GPay',
    });
    expect(parsed.plan).toBe('yearly');
    expect(parsed.payerNote).toBe('Paid from GPay');
  });

  it('rejects an unknown plan', () => {
    expect(
      upiPaymentSchema.safeParse({ plan: 'weekly', utr: '416382917305' }).success,
    ).toBe(false);
  });

  it('rejects short or non-alphanumeric references', () => {
    expect(upiPaymentSchema.safeParse({ plan: 'monthly', utr: '1234' }).success).toBe(false);
    expect(
      upiPaymentSchema.safeParse({ plan: 'monthly', utr: '4163-8291-7305' }).success,
    ).toBe(false);
  });
});

describe('manualPaymentRejectSchema', () => {
  it('requires a meaningful rejection reason', () => {
    expect(
      manualPaymentRejectSchema.safeParse({ paymentId: 'clx0000000000000000000000', reason: 'no' })
        .success,
    ).toBe(false);
    expect(
      manualPaymentRejectSchema.safeParse({
        paymentId: 'clx0000000000000000000000',
        reason: 'UTR not found in the bank statement',
      }).success,
    ).toBe(true);
  });
});
