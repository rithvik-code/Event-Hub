/**
 * Pure UPI plan metadata.
 *
 * This module deliberately has no `server-only`, environment, or database
 * imports so it can be shared by server code, validation, and unit tests.
 */
export type UpiPlanId = 'monthly' | 'yearly';
export type ManualPlan = 'MONTHLY' | 'YEARLY';

export const UPI_PLANS = {
  monthly: {
    id: 'monthly',
    label: 'Monthly',
    cadence: '30 days',
    durationDays: 30,
    priceId: 'upi_manual_monthly',
  },
  yearly: {
    id: 'yearly',
    label: 'Yearly',
    cadence: '365 days',
    durationDays: 365,
    priceId: 'upi_manual_yearly',
  },
} as const satisfies Record<UpiPlanId, unknown>;

/** Duration for a persisted ManualPayment plan enum value. */
export function manualPlanDurationDays(plan: ManualPlan): number {
  return plan === 'YEARLY' ? UPI_PLANS.yearly.durationDays : UPI_PLANS.monthly.durationDays;
}

export function manualPlanPriceId(plan: ManualPlan): string {
  return plan === 'YEARLY' ? UPI_PLANS.yearly.priceId : UPI_PLANS.monthly.priceId;
}

/** UPI `pn` is a display hint; keep it short and free of control characters. */
export function sanitizePayeeName(name: string): string {
  return name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 50);
}

/**
 * Build the `upi://pay` URI encoded into the QR. Amounts are always supplied
 * by the server from the plan, never from client input.
 */
export function buildUpiUri(input: {
  upiId: string;
  payeeName: string;
  amountInr: number;
  note: string;
}): string {
  const params = new URLSearchParams({
    pa: input.upiId,
    pn: sanitizePayeeName(input.payeeName),
    am: String(input.amountInr),
    cu: 'INR',
    tn: input.note,
  });
  return `upi://pay?${params.toString()}`;
}
