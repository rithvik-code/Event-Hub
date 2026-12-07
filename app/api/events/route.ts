import { headers } from 'next/headers';
import { errorResponse, noStoreJson, ApiError } from '@/lib/guards';
import { getViewer } from '@/lib/guards';
import { listEvents } from '@/lib/events';
import { eventQuerySchema } from '@/lib/validation';
import { checkRateLimit, clientIpFromHeaders, hashIdentity, RATE_LIMITS } from '@/lib/rate-limit';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    const headerList = await headers();
    const ip = clientIpFromHeaders(headerList);
    const limit = await checkRateLimit({
      key: `search:ip:${hashIdentity(`ip:${ip}`)}`,
      ...RATE_LIMITS.searchIp,
    });
    if (!limit.allowed) throw new ApiError(429, 'rate_limited', 'Too many searches. Try again shortly.');

    const url = new URL(request.url);
    const parsed = eventQuerySchema.safeParse({
      q: url.searchParams.get('q') ?? '',
      category: url.searchParams.get('category') ?? '',
      city: url.searchParams.get('city') ?? '',
      when: url.searchParams.get('when') ?? 'all',
      lat: url.searchParams.get('lat') ?? '',
      lng: url.searchParams.get('lng') ?? '',
      radius: url.searchParams.get('radius') ?? '',
      page: url.searchParams.get('page') ?? 1,
      pageSize: url.searchParams.get('pageSize') ?? 12,
    });
    if (!parsed.success) throw new ApiError(400, 'validation_error', 'Invalid search filters.');

    const { entitlement } = await getViewer();
    const result = await listEvents(Boolean(entitlement?.isPremium), parsed.data);

    return noStoreJson({
      events: result.events,
      pagination: {
        page: result.page,
        pageSize: result.pageSize,
        total: result.total,
        totalPages: result.totalPages,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
