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
