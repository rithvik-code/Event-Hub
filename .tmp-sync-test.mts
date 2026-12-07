import { syncAllSources } from '@/lib/ingest/run';

const results = await syncAllSources();
console.log(JSON.stringify(results, null, 2));
