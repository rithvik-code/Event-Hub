import { errorResponse, noStoreJson, requireApiPremium } from '@/lib/guards';
import { getOfflineEvents } from '@/lib/events';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const { user } = await requireApiPremium('offline');
    const events = await getOfflineEvents(user.id);
    return noStoreJson({ syncedAt: new Date().toISOString(), events });
  } catch (error) {
    return errorResponse(error);
  }
}
