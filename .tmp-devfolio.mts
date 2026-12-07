import fs from 'node:fs';

const conn = JSON.parse(
  fs.readFileSync('C:/Users/Rithvik/AppData/Local/Temp/neon-conn.json', 'utf8').replace(/^\uFEFF/, ''),
);
process.env.DATABASE_URL = conn.pooled;
process.env.DIRECT_URL = conn.direct;

const { prisma } = await import('@/lib/db');
const { syncSource } = await import('@/lib/ingest/run');

const name = 'Devfolio · India hackathons';
const config = { pages: 8, includeOnline: false };

const existing = await prisma.eventSource.findFirst({ where: { name }, select: { id: true } });
const source = existing
  ? await prisma.eventSource.update({
      where: { id: existing.id },
      data: { kind: 'DEVFOLIO', config, enabled: true },
      select: { id: true },
    })
  : await prisma.eventSource.create({
      data: { name, kind: 'DEVFOLIO', config, enabled: true },
      select: { id: true },
    });

console.log(`${existing ? 'updated' : 'created'} source ${name} (${source.id})`);

const result = await syncSource(source.id);
console.log(JSON.stringify(result, null, 2));

const sample = await prisma.event.findMany({
  where: { sourceId: source.id },
  orderBy: { startAt: 'asc' },
  take: 10,
  select: {
    title: true,
    startAt: true,
    summary: true,
    heroImageUrl: true,
    venue: { select: { name: true, city: true, region: true, lat: true, lng: true } },
    sourceUrl: true,
  },
});
for (const event of sample) {
  console.log(
    `- ${event.startAt.toISOString().slice(0, 16)} | ${event.venue.city} | ${event.venue.name} | ${event.title} | img=${event.heroImageUrl ? 'yes' : 'no'} | ${event.sourceUrl}`,
  );
  console.log(`  ${event.summary.slice(0, 140)}`);
}

await prisma.$disconnect();
