import { verifyEvents } from '@/lib/ingest/verify';
import { log } from '@/lib/logger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return process.env.NODE_ENV !== 'production';
  const header = request.headers.get('authorization') ?? '';
  return header === `Bearer ${secret}`;
}

/**
 * Verification pass. Re-reads sources whose events are approaching, then marks
 * finished events as ENDED. A source failure is isolated and reported, never
 * fatal to the rest of the pass.
 */
export async function GET(request: Request) {
  if (!authorized(request)) {
    return Response.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  try {
    const result = await verifyEvents();
    return Response.json(
      {
        ok: result.synced.every((run) => run.ok),
        expired: result.expired,
        synced: result.synced.length,
        failed: result.synced.filter((run) => !run.ok).length,
        results: result.synced,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    log('error', 'verify.cron_failed', { error });
    return Response.json(
      { ok: false, error: 'Event verification failed.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
