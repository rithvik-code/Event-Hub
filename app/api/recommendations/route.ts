import { headers } from 'next/headers';
import { z } from 'zod';
import { ApiError, errorResponse, getViewer, noStoreJson } from '@/lib/guards';
import { getRecommendedEvents } from '@/lib/recommend.server';
import { checkRateLimit, clientIpFromHeaders, hashIdentity, RATE_LIMITS } from '@/lib/rate-limit';

export const runtime = 'nodejs';

const optionalNumber = (min: number, max: number) =>
  z.preprocess(
    (value) => (value === '' || value === null || value === undefined ? undefined : value),
    z.coerce.number().min(min).max(max).optional(),
  );

const schema = z.object({
  city: z.string().trim().max(80).optional().default(''),
  lat: optionalNumber(-90, 90),
  lng: optionalNumber(-180, 180),
  radius: optionalNumber(1, 100),
  budgetMax: optionalNumber(0, 1_000_000),
  limit: z.coerce.number().int().min(1).max(24).optional().default(8),
});

export async function GET(request: Request) {
  try {
    const headerList = await headers();
    const ip = clientIpFromHeaders(headerList);
    const limit = await checkRateLimit({
      key: `recommend:ip:${hashIdentity(`ip:${ip}`)}`,
      ...RATE_LIMITS.searchIp,
    });
    if (!limit.allowed) throw new ApiError(429, 'rate_limited', 'Too many requests. Try again shortly.');

    const url = new URL(request.url);
    const parsed = schema.safeParse({
      city: url.searchParams.get('city') ?? '',
      lat: url.searchParams.get('lat') ?? '',
      lng: url.searchParams.get('lng') ?? '',
      radius: url.searchParams.get('radius') ?? '',
      budgetMax: url.searchParams.get('budgetMax') ?? '',
      limit: url.searchParams.get('limit') ?? 8,
    });
    if (!parsed.success) throw new ApiError(400, 'validation_error', 'Invalid recommendation filters.');
    if ((parsed.data.lat === undefined) !== (parsed.data.lng === undefined)) {
      throw new ApiError(400, 'validation_error', 'Provide both lat and lng, or neither.');
    }

    const { user, entitlement } = await getViewer();
    const events = await getRecommendedEvents({
      premium: Boolean(entitlement?.isPremium),
      userId: user?.id ?? null,
      city: parsed.data.city || undefined,
      center:
        typeof parsed.data.lat === 'number' && typeof parsed.data.lng === 'number'
          ? { lat: parsed.data.lat, lng: parsed.data.lng }
          : null,
      radiusMiles: parsed.data.radius,
      budgetMax: parsed.data.budgetMax ?? null,
      limit: parsed.data.limit,
    });

    return noStoreJson({ events });
  } catch (error) {
    return errorResponse(error);
  }
}
