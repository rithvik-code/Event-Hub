import { headers } from 'next/headers';
import {
  assertSameOrigin,
  errorResponse,
  noStoreJson,
  requireApiVerified,
  ApiError,
} from '@/lib/guards';
import { checkoutSchema } from '@/lib/validation';
import { createCheckoutSession } from '@/lib/billing/stripe';
import { checkRateLimit, clientIpFromHeaders, RATE_LIMITS } from '@/lib/rate-limit';
import { isBillingConfigured } from '@/lib/env';
import { audit } from '@/lib/audit';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    if (!isBillingConfigured()) {
      throw new ApiError(
        503,
        'billing_not_configured',
        'Billing is not configured in this environment yet.',
      );
    }

    const user = await requireApiVerified();
    const limit = await checkRateLimit({ key: `checkout:user:${user.id}`, ...RATE_LIMITS.checkoutUser });
    if (!limit.allowed) {
      throw new ApiError(429, 'rate_limited', 'Too many checkout attempts. Try again in a few minutes.');
    }

    const parsed = checkoutSchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) throw new ApiError(400, 'validation_error', 'Choose monthly or annual billing.');

    const session = await createCheckoutSession(user, parsed.data.interval);

    const headerList = await headers();
    await audit({
      actorUserId: user.id,
      action: 'billing.checkout_started',
      targetType: 'subscription',
      targetId: user.id,
      ip: clientIpFromHeaders(headerList),
      userAgent: headerList.get('user-agent'),
      metadata: { interval: parsed.data.interval },
    });

    if (!session.url) throw new ApiError(502, 'stripe_error', 'Stripe did not return a checkout URL.');
    return noStoreJson({ url: session.url });
  } catch (error) {
    return errorResponse(error);
  }
}
