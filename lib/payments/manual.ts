import 'server-only';
import { prisma } from '@/lib/db';
import { manualPlanPriceId } from '@/lib/payments/plans';
import { checkManualApproval } from '@/lib/payments/manual-rules';
import { computeManualPeriodEnd } from '@/lib/payments/period';

export type ManualReviewFailure = {
  ok: false;
  reason: 'not_found' | 'already_reviewed' | 'self_review' | 'invalid_state';
};

export type ManualApprovalResult =
  | { ok: true; userId: string; plan: 'MONTHLY' | 'YEARLY'; periodEnd: Date }
  | ManualReviewFailure;

export type ManualRejectionResult =
  | { ok: true; userId: string; plan: 'MONTHLY' | 'YEARLY' }
  | ManualReviewFailure;

/**
 * Approve a manual UPI payment and extend the member's premium period.
 *
 * The status transition is guarded by `updateMany` on PENDING inside a single
 * transaction, so two admins clicking approve at the same time cannot grant
 * the membership twice.
 */
export async function approveManualPayment(input: {
  paymentId: string;
  adminId: string;
  now?: Date;
}): Promise<ManualApprovalResult> {
  const now = input.now ?? new Date();

  return prisma.$transaction(async (tx) => {
    const payment = await tx.manualPayment.findUnique({
      where: { id: input.paymentId },
      select: {
        id: true,
        userId: true,
        status: true,
        plan: true,
        durationDays: true,
        amountInr: true,
      },
    });
    if (!payment) return { ok: false, reason: 'not_found' } as const;
    if (payment.status !== 'PENDING') return { ok: false, reason: 'already_reviewed' } as const;

    const allowed = checkManualApproval({
      paymentUserId: payment.userId,
      adminId: input.adminId,
      plan: payment.plan,
      durationDays: payment.durationDays,
      amountInr: payment.amountInr,
    });
    if (!allowed.ok) return { ok: false, reason: allowed.reason } as const;

    const claimed = await tx.manualPayment.updateMany({
      where: { id: payment.id, status: 'PENDING' },
      data: { status: 'APPROVED', reviewedById: input.adminId, reviewedAt: now },
    });
    if (claimed.count === 0) return { ok: false, reason: 'already_reviewed' } as const;

    const existing = await tx.subscription.findUnique({
      where: { userId: payment.userId },
      select: { status: true, currentPeriodEnd: true },
    });

    const periodEnd = computeManualPeriodEnd(existing, now, payment.durationDays);
    const priceId = manualPlanPriceId(payment.plan);

    await tx.subscription.upsert({
      where: { userId: payment.userId },
      update: {
        status: 'active',
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: false,
        priceId,
      },
      create: {
        userId: payment.userId,
        status: 'active',
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: false,
        priceId,
      },
    });

    return {
      ok: true,
      userId: payment.userId,
      plan: payment.plan,
      periodEnd,
    } as const;
  });
}

export async function rejectManualPayment(input: {
  paymentId: string;
  adminId: string;
  reason: string;
  now?: Date;
}): Promise<ManualRejectionResult> {
  const now = input.now ?? new Date();

  return prisma.$transaction(async (tx) => {
    const payment = await tx.manualPayment.findUnique({
      where: { id: input.paymentId },
      select: { id: true, userId: true, status: true, plan: true },
    });
    if (!payment) return { ok: false, reason: 'not_found' } as const;
    if (payment.status !== 'PENDING') return { ok: false, reason: 'already_reviewed' } as const;

    const claimed = await tx.manualPayment.updateMany({
      where: { id: payment.id, status: 'PENDING' },
      data: {
        status: 'REJECTED',
        reviewedById: input.adminId,
        reviewedAt: now,
        rejectionReason: input.reason.slice(0, 300),
      },
    });
    if (claimed.count === 0) return { ok: false, reason: 'already_reviewed' } as const;

    return { ok: true, userId: payment.userId, plan: payment.plan } as const;
  });
}
