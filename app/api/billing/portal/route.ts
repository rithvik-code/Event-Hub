import { headers } from 'next/headers';
import {
  assertSameOrigin,
  errorResponse,
  noStoreJson,
  requireApiVerified,
  ApiError,
} from '@/lib/guards';
import { createPortalSession } from '@/lib/billing/stripe';
import { checkRateLimit, clientIpFromHeaders, RATE_LIMITS } from '@/lib/rate-limit';
import { audit } from '@/lib/audit';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireApiVerified();
    const limit = await checkRateLimit({ key: `portal:user:${user.id}`, ...RATE_LIMITS.portalUser });
    if (!limit.allowed) {
      throw new ApiError(429, 'rate_limited', 'Too many portal requests. Try again in a few minutes.');
    }

    const session = await createPortalSession(user);

    const headerList = await headers();
    await audit({
      actorUserId: user.id,
      action: 'billing.portal_opened',
      targetType: 'subscription',
      targetId: user.id,
      ip: clientIpFromHeaders(headerList),
      userAgent: headerList.get('user-agent'),
    });

    return noStoreJson({ url: session.url });
  } catch (error) {
    return errorResponse(error);
  }
}
