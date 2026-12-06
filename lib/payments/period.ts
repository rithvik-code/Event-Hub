/**
 * Pure helper for manual (UPI) membership periods.
 *
 * Kept dependency-free so the extension rules can be unit-tested and reused by
 * the admin approval flow without touching Stripe.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

const STACKABLE_STATUSES = new Set(['active', 'trialing', 'past_due', 'canceled']);

export type ExistingPeriod = {
  status: string;
  currentPeriodEnd: Date | string;
};

/**
 * Work out the new period end for a manual payment.
 *
 * - If the member already has usable paid time left, the new days stack on top
 *   of it (renewing early should not burn the remainder).
 * - Otherwise the period starts now.
 * - Expired or non-premium statuses never stack, so an old row cannot be used
 *   to claim back-dated time.
 */
export function computeManualPeriodEnd(
  existing: ExistingPeriod | null | undefined,
  now: Date,
  durationDays: number,
): Date {
  const nowMs = now.getTime();
  const days = Number.isFinite(durationDays) && durationDays > 0 ? durationDays : 0;

  let base = nowMs;
  if (existing) {
    const end = existing.currentPeriodEnd instanceof Date
      ? existing.currentPeriodEnd.getTime()
      : new Date(existing.currentPeriodEnd).getTime();
    if (Number.isFinite(end) && end > nowMs && STACKABLE_STATUSES.has(existing.status)) {
      base = end;
    }
  }

  return new Date(base + days * DAY_MS);
}
