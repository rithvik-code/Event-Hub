import { headers } from 'next/headers';
import { errorResponse, noStoreJson, ApiError } from '@/lib/guards';
import { getViewer } from '@/lib/guards';
import { getRecommendedEvents } from '@/lib/recommend.server';
import { listEvents } from '@/lib/events';
import { parseNaturalQuery } from '@/lib/search/natural';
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
    const rawQuery = url.searchParams.get('q') ?? '';
    const natural = parseNaturalQuery(rawQuery);
    const explicit = {
      category: url.searchParams.get('category') ?? '',
      when: url.searchParams.get('when') ?? '',
      priceMax: url.searchParams.get('priceMax') ?? '',
      free: url.searchParams.get('free') ?? '',
      sort: url.searchParams.get('sort') ?? '',
      radius: url.searchParams.get('radius') ?? '',
    };

    const parsed = eventQuerySchema.safeParse({
      q: natural.q || rawQuery,
      category: explicit.category || natural.category || '',
      subcategory: url.searchParams.get('subcategory') ?? natural.subcategory ?? '',
      organiser: url.searchParams.get('organiser') ?? '',
      venue: url.searchParams.get('venue') ?? '',
      city: url.searchParams.get('city') ?? '',
      when: explicit.when || natural.when || 'all',
      lat: url.searchParams.get('lat') ?? '',
      lng: url.searchParams.get('lng') ?? '',
      radius: explicit.radius || (natural.radiusMiles ? String(natural.radiusMiles) : ''),
      priceMin: url.searchParams.get('priceMin') ?? '',
      priceMax: explicit.priceMax || (natural.priceMax ? String(natural.priceMax) : ''),
      free: explicit.free || (natural.free ? '1' : ''),
      availability: url.searchParams.get('availability') ?? undefined,
      sort: explicit.sort || undefined,
      page: url.searchParams.get('page') ?? 1,
      pageSize: url.searchParams.get('pageSize') ?? 12,
    });
    if (!parsed.success) throw new ApiError(400, 'validation_error', 'Invalid search filters.');
    if (!explicit.sort && parsed.data.lat !== undefined) parsed.data.sort = 'nearest';

    const { user, entitlement } = await getViewer();
    const isPremium = Boolean(entitlement?.isPremium);

    if (parsed.data.sort === 'recommended') {
      const recommended = await getRecommendedEvents({
        premium: isPremium,
        userId: user?.id ?? null,
        city: parsed.data.city || undefined,
        center:
          typeof parsed.data.lat === 'number' && typeof parsed.data.lng === 'number'
            ? { lat: parsed.data.lat, lng: parsed.data.lng }
            : null,
        radiusMiles: parsed.data.radius,
        budgetMax: parsed.data.priceMax ?? null,
        limit: parsed.data.pageSize,
      });
      return noStoreJson({
        events: recommended,
        interpretation: natural.explanation,
        pagination: { page: 1, pageSize: parsed.data.pageSize, total: recommended.length, totalPages: 1 },
      });
    }

    const result = await listEvents(isPremium, parsed.data);

    return noStoreJson({
      events: result.events,
      interpretation: natural.explanation,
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
