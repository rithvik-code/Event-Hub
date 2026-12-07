'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { assertSameOriginAction, requireAdminPage, requirePageUser } from '@/lib/guards';
import { audit } from '@/lib/audit';
import {
  checkRateLimit,
  clientIpFromHeaders,
  hashIdentity,
  RATE_LIMITS,
} from '@/lib/rate-limit';
import {
  manualPaymentApproveSchema,
  manualPaymentRejectSchema,
  upiPaymentSchema,
} from '@/lib/validation';
import { getUpiPlan, isUpiConfigured } from '@/lib/payments/upi';
import { approveManualPayment, rejectManualPayment } from '@/lib/payments/manual';

export async function submitUpiPaymentAction(formData: FormData) {
  await assertSameOriginAction();
  const user = await requirePageUser('/account/billing');
  if (!user.emailVerifiedAt) redirect('/account/billing?upi=verify');
  if (!isUpiConfigured()) redirect('/account/billing?upi=not_configured');

  const parsed = upiPaymentSchema.safeParse({
    plan: formData.get('plan'),
    utr: formData.get('utr'),
    payerNote: formData.get('payerNote') ?? '',
  });
  if (!parsed.success) redirect('/account/billing?upi=invalid');

  const headerList = await headers();
  const ip = clientIpFromHeaders(headerList);
  const [userLimit, ipLimit] = await Promise.all([
    checkRateLimit({ key: `upi:user:${user.id}`, ...RATE_LIMITS.upiSubmitUser }),
    checkRateLimit({ key: `upi:ip:${hashIdentity(`ip:${ip}`)}`, ...RATE_LIMITS.upiSubmitIp }),
  ]);
  if (!userLimit.allowed || !ipLimit.allowed) redirect('/account/billing?upi=rate_limited');

  const pending = await prisma.manualPayment.count({
    where: { userId: user.id, status: 'PENDING' },
  });
  if (pending >= 3) redirect('/account/billing?upi=too_many');

  const plan = getUpiPlan(parsed.data.plan);

  try {
    const payment = await prisma.manualPayment.create({
      data: {
        userId: user.id,
        plan: parsed.data.plan === 'yearly' ? 'YEARLY' : 'MONTHLY',
        amountInr: plan.amountInr,
        durationDays: plan.durationDays,
        utr: parsed.data.utr,
        payerNote: parsed.data.payerNote || null,
      },
      select: { id: true },
    });

    await audit({
      actorUserId: user.id,
      action: 'billing.upi_payment_submitted',
      targetType: 'manual_payment',
      targetId: payment.id,
      ip,
      userAgent: headerList.get('user-agent'),
      // Store only the UTR suffix in the audit trail; the full reference stays
      // on the payment record where the reviewer needs it.
      metadata: {
        plan: parsed.data.plan,
        amountInr: plan.amountInr,
        utrSuffix: parsed.data.utr.slice(-4),
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      // Do not confirm that another member already used this UTR. Only the
      // member who submitted it sees the specific "duplicate" message.
      const existing = await prisma.manualPayment.findUnique({
        where: { utr: parsed.data.utr },
        select: { userId: true },
      });
      redirect(
        existing?.userId === user.id
          ? '/account/billing?upi=duplicate'
          : '/account/billing?upi=unavailable',
      );
    }
    throw error;
  }

  revalidatePath('/account/billing');
  revalidatePath('/admin/payments');
  redirect('/account/billing?upi=submitted');
}

export async function approveUpiPaymentAction(formData: FormData) {
  await assertSameOriginAction();
  const admin = await requireAdminPage();
  const headerList = await headers();
  const ip = clientIpFromHeaders(headerList);
  const [userLimit, ipLimit] = await Promise.all([
    checkRateLimit({ key: `admin:upi-review:user:${admin.id}`, ...RATE_LIMITS.upiReviewUser }),
    checkRateLimit({ key: `admin:upi-review:ip:${hashIdentity(`ip:${ip}`)}`, ...RATE_LIMITS.upiReviewIp }),
  ]);
  if (!userLimit.allowed || !ipLimit.allowed) redirect('/admin/payments?error=rate_limited');

  const parsed = manualPaymentApproveSchema.safeParse({
    paymentId: formData.get('paymentId'),
  });
  if (!parsed.success) redirect('/admin/payments?error=missing');

  const result = await approveManualPayment({
    paymentId: parsed.data.paymentId,
    adminId: admin.id,
  });
  if (!result.ok) redirect(`/admin/payments?error=${result.reason}`);

  await audit({
    actorUserId: admin.id,
    action: 'billing.upi_payment_approved',
    targetType: 'manual_payment',
    targetId: parsed.data.paymentId,
    ip: clientIpFromHeaders(headerList),
    userAgent: headerList.get('user-agent'),
    metadata: {
      userId: result.userId,
      plan: result.plan,
      premiumUntil: result.periodEnd.toISOString(),
    },
  });

  revalidatePath('/admin/payments');
  revalidatePath('/admin');
  revalidatePath('/account/billing');
  redirect('/admin/payments?approved=1');
}

export async function rejectUpiPaymentAction(formData: FormData) {
  await assertSameOriginAction();
  const admin = await requireAdminPage();
  const headerList = await headers();
  const ip = clientIpFromHeaders(headerList);
  const [userLimit, ipLimit] = await Promise.all([
    checkRateLimit({ key: `admin:upi-review:user:${admin.id}`, ...RATE_LIMITS.upiReviewUser }),
    checkRateLimit({ key: `admin:upi-review:ip:${hashIdentity(`ip:${ip}`)}`, ...RATE_LIMITS.upiReviewIp }),
  ]);
  if (!userLimit.allowed || !ipLimit.allowed) redirect('/admin/payments?error=rate_limited');

  const parsed = manualPaymentRejectSchema.safeParse({
    paymentId: formData.get('paymentId'),
    reason: formData.get('reason'),
  });
  if (!parsed.success) redirect('/admin/payments?error=reason');

  const result = await rejectManualPayment({
    paymentId: parsed.data.paymentId,
    adminId: admin.id,
    reason: parsed.data.reason,
  });
  if (!result.ok) redirect(`/admin/payments?error=${result.reason}`);

  await audit({
    actorUserId: admin.id,
    action: 'billing.upi_payment_rejected',
    targetType: 'manual_payment',
    targetId: parsed.data.paymentId,
    ip: clientIpFromHeaders(headerList),
    userAgent: headerList.get('user-agent'),
    metadata: { userId: result.userId, plan: result.plan, reason: parsed.data.reason },
  });

  revalidatePath('/admin/payments');
  revalidatePath('/account/billing');
  redirect('/admin/payments?rejected=1');
}
