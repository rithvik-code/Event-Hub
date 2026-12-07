import { syncAllSources } from '@/lib/ingest/run';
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

export async function GET(request: Request) {
  if (!authorized(request)) {
    return Response.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  try {
    const results = await syncAllSources();
    return Response.json(
      {
        ok: results.every((result) => result.ok),
        sources: results.length,
        fetched: results.reduce((sum, result) => sum + result.fetched, 0),
        created: results.reduce((sum, result) => sum + result.created, 0),
        updated: results.reduce((sum, result) => sum + result.updated, 0),
        skipped: results.reduce((sum, result) => sum + result.skipped, 0),
        failed: results.filter((result) => !result.ok).length,
        results,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    log('error', 'ingest.cron_failed', { error });
    return Response.json(
      { ok: false, error: 'Event ingestion failed.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
