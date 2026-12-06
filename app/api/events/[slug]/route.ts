import { errorResponse, noStoreJson, getViewer, ApiError } from '@/lib/guards';
import { getEventDetail } from '@/lib/events';

export const runtime = 'nodejs';

type Params = Promise<{ slug: string }>;

export async function GET(_request: Request, { params }: { params: Params }) {
  try {
    const { slug } = await params;
    const { user, entitlement } = await getViewer();
    const detail = await getEventDetail(slug, {
      premium: Boolean(entitlement?.isPremium),
      userId: user?.id,
    });

    if (!detail) throw new ApiError(404, 'not_found', 'Event not found.');

    if (detail.locked) {
      // Never include description, venue, address, or attendee data for a
      // locked VIP event. The teaser is metadata already visible in browse.
      throw new ApiError(403, 'premium_required', 'This VIP event is for Premium members.', {
        teaser: {
          slug: detail.event.slug,
          title: detail.event.title,
          startAt: detail.event.startAt,
          endAt: detail.event.endAt,
          timezone: detail.event.timezone,
          summary: detail.event.summary,
          category: detail.event.category,
          isVip: true,
        },
      });
    }

    return noStoreJson(detail);
  } catch (error) {
    return errorResponse(error);
  }
}
