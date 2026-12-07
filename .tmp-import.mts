import fs from 'node:fs';

type Conn = { pooled: string; direct: string };
const conn: Conn = JSON.parse(
  fs.readFileSync('C:/Users/Rithvik/AppData/Local/Temp/neon-conn.json', 'utf8').replace(/^\uFEFF/, ''),
);

process.env.DATABASE_URL = conn.pooled;
process.env.DIRECT_URL = conn.direct;

const { prisma } = await import('@/lib/db');
const { syncAllSources } = await import('@/lib/ingest/run');

const sources = [
  {
    name: 'Event Index · Bengaluru',
    config: {
      feedUrl: 'https://api.eventindex.space/api/1.0/ics/city/bengaluru.ics',
      city: 'Bengaluru',
      region: 'Karnataka',
      lat: 12.9716,
      lng: 77.5946,
      timezone: 'Asia/Kolkata',
      strictCity: true,
    },
  },
  {
    name: 'Event Index · Mumbai',
    config: {
      feedUrl: 'https://api.eventindex.space/api/1.0/ics/city/mumbai.ics',
      city: 'Mumbai',
      region: 'Maharashtra',
      lat: 19.076,
      lng: 72.8777,
      timezone: 'Asia/Kolkata',
      strictCity: true,
    },
  },
  {
    name: 'Event Index · New Delhi',
    config: {
      feedUrl: 'https://api.eventindex.space/api/1.0/ics/city/new-delhi.ics',
      city: 'New Delhi',
      region: 'Delhi',
      lat: 28.6139,
      lng: 77.209,
      timezone: 'Asia/Kolkata',
      strictCity: true,
    },
  },
];

for (const source of sources) {
  const existing = await prisma.eventSource.findFirst({
    where: { name: source.name },
    select: { id: true },
  });
  if (existing) {
    await prisma.eventSource.update({
      where: { id: existing.id },
      data: { kind: 'ICS', config: source.config, enabled: true },
    });
    console.log(`updated source ${source.name}`);
  } else {
    await prisma.eventSource.create({
      data: { name: source.name, kind: 'ICS', config: source.config, enabled: true },
    });
    console.log(`created source ${source.name}`);
  }
}

const purged = await prisma.event.deleteMany({
  where: { source: { name: { startsWith: 'Event Index' } } },
});
console.log(`purged ${purged.count} previously imported events`);

const results = await syncAllSources();
for (const result of results) {
  console.log(
    `${result.ok ? 'OK  ' : 'FAIL'} ${result.sourceName}: fetched=${result.fetched} created=${result.created} updated=${result.updated} skipped=${result.skipped}${result.error ? ` error=${result.error}` : ''}`,
  );
}

const total = await prisma.event.count();
const published = await prisma.event.count({ where: { isPublished: true } });
console.log(`events in database: ${total} (published ${published})`);
await prisma.$disconnect();
