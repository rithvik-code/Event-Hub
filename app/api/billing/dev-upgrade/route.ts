import { headers } from 'next/headers';
import { prisma } from '@/lib/db';
import {
  assertSameOrigin,
  errorResponse,
  noStoreJson,
  requireApiVerified,
  ApiError,
} from '@/lib/guards';
import { isDevBillingEnabled } from '@/lib/env';
import { audit } from '@/lib/audit';
import { clientIpFromHeaders } from '@/lib/rate-limit';

export const runtime = 'nodejs';

/**
 * Development-only membership simulator.
 *
 * Exists so the full premium experience can be demonstrated without live
 * Stripe keys. It is hard-disabled in production by `isDevBillingEnabled()`.
 */
export async function POST(request: Request) {
  try {
    if (!isDevBillingEnabled()) {
      throw new ApiError(404, 'not_found', 'Not found.');
    }
    assertSameOrigin(request);
    const user = await requireApiVerified();

    const currentPeriodEnd = new Date(Date.now() + 30 * 86_400_000);

    await prisma.subscription.upsert({
      where: { userId: user.id },
      update: {
        status: 'active',
        currentPeriodEnd,
        cancelAtPeriodEnd: false,
        priceId: 'price_demo_monthly',
      },
      create: {
        userId: user.id,
        status: 'active',
        currentPeriodEnd,
        cancelAtPeriodEnd: false,
        priceId: 'price_demo_monthly',
      },
    });

    const headerList = await headers();
    await audit({
      actorUserId: user.id,
      action: 'billing.dev_upgrade',
      targetType: 'subscription',
      targetId: user.id,
      ip: clientIpFromHeaders(headerList),
      userAgent: headerList.get('user-agent'),
      metadata: { simulated: true, currentPeriodEnd: currentPeriodEnd.toISOString() },
    });

    return noStoreJson({ ok: true, premium: true, currentPeriodEnd });
  } catch (error) {
    return errorResponse(error);
  }
}
