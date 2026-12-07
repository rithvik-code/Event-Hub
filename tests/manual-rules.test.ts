import { describe, expect, it } from 'vitest';
import { checkManualApproval } from '@/lib/payments/manual-rules';
import {
  buildUpiUri,
  manualPlanDurationDays,
  manualPlanPriceId,
  sanitizePayeeName,
} from '@/lib/payments/plans';

const base = {
  paymentUserId: 'user_1',
  adminId: 'admin_1',
  plan: 'MONTHLY' as const,
  durationDays: 30,
  amountInr: 99,
};

describe('checkManualApproval', () => {
  it('allows a normal monthly approval', () => {
    expect(checkManualApproval(base)).toEqual({ ok: true });
  });

  it('allows a normal yearly approval', () => {
    expect(
      checkManualApproval({ ...base, plan: 'YEARLY', durationDays: 365, amountInr: 499 }),
    ).toEqual({ ok: true });
  });

  it('blocks an admin from approving their own payment', () => {
    expect(checkManualApproval({ ...base, adminId: 'user_1' })).toEqual({
      ok: false,
      reason: 'self_review',
    });
  });

  it('blocks a plan/duration mismatch', () => {
    expect(checkManualApproval({ ...base, durationDays: 365 })).toEqual({
      ok: false,
      reason: 'invalid_state',
    });
  });

  it('blocks zero, negative, and fractional amounts', () => {
    expect(checkManualApproval({ ...base, amountInr: 0 })).toEqual({
      ok: false,
      reason: 'invalid_state',
    });
    expect(checkManualApproval({ ...base, amountInr: -99 })).toEqual({
      ok: false,
      reason: 'invalid_state',
    });
    expect(checkManualApproval({ ...base, amountInr: 99.5 })).toEqual({
      ok: false,
      reason: 'invalid_state',
    });
  });
});

describe('plan metadata', () => {
  it('maps plans to the persisted duration and price id', () => {
    expect(manualPlanDurationDays('MONTHLY')).toBe(30);
    expect(manualPlanDurationDays('YEARLY')).toBe(365);
    expect(manualPlanPriceId('MONTHLY')).toBe('upi_manual_monthly');
    expect(manualPlanPriceId('YEARLY')).toBe('upi_manual_yearly');
  });
});

describe('buildUpiUri', () => {
  it('encodes the configured payee and server-computed amount', () => {
    const uri = buildUpiUri({
      upiId: 'itzrithvik769@okaxis',
      payeeName: 'Itz Rithvik',
      amountInr: 99,
      note: 'Local-Event Hub Monthly',
    });
    const url = new URL(uri);

    expect(url.protocol).toBe('upi:');
    expect(url.searchParams.get('pa')).toBe('itzrithvik769@okaxis');
    expect(url.searchParams.get('pn')).toBe('Itz Rithvik');
    expect(url.searchParams.get('am')).toBe('99');
    expect(url.searchParams.get('cu')).toBe('INR');
    expect(url.searchParams.get('tn')).toBe('Local-Event Hub Monthly');
  });

  it('strips control characters and caps the payee display name', () => {
    expect(sanitizePayeeName(' Itz\u0000 Rithvik ')).toBe('Itz Rithvik');
    expect(sanitizePayeeName('x'.repeat(80))).toHaveLength(50);
  });
});
