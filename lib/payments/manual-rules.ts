import { manualPlanDurationDays, type ManualPlan } from '@/lib/payments/plans';

export type ManualApprovalRejection =
  | 'self_review'
  | 'invalid_state';

export type ManualApprovalCheck =
  | { ok: true }
  | { ok: false; reason: ManualApprovalRejection };

/**
 * Pure pre-flight checks for a manual UPI approval.
 *
 * Kept separate from the database transaction so the invariants can be unit
 * tested without a live Postgres connection.
 */
export function checkManualApproval(input: {
  paymentUserId: string;
  adminId: string;
  plan: ManualPlan;
  durationDays: number;
  amountInr: number;
}): ManualApprovalCheck {
  // An admin must never be able to grant themselves Premium.
  if (input.paymentUserId === input.adminId) {
    return { ok: false, reason: 'self_review' };
  }

  // The duration is derived from the plan, not trusted from the submitted row.
  if (input.durationDays !== manualPlanDurationDays(input.plan)) {
    return { ok: false, reason: 'invalid_state' };
  }

  if (!Number.isInteger(input.amountInr) || input.amountInr <= 0) {
    return { ok: false, reason: 'invalid_state' };
  }

  return { ok: true };
}
