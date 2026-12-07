import fs from 'node:fs';

const conn = JSON.parse(
  fs.readFileSync('C:/Users/Rithvik/AppData/Local/Temp/neon-conn.json', 'utf8').replace(/^\uFEFF/, ''),
);
process.env.DATABASE_URL = conn.pooled;
process.env.DIRECT_URL = conn.direct;

const { prisma } = await import('@/lib/db');

const rows = await prisma.$queryRawUnsafe<
  Array<{ title: string; startAt: Date; city: string; n: number; ids: string }>
>(
  `select e.title, e."startAt", v.city, count(*)::int as n, string_agg(e.id, ',') as ids
   from "Event" e join "Venue" v on v.id = e."venueId"
   group by e.title, e."startAt", v.city
   having count(*) > 1
   order by n desc, e."startAt" asc
   limit 20`,
);
console.log('same title + same start + same city:', rows.length);
for (const r of rows) console.log(`  ${r.n}x ${r.startAt.toISOString()} ${r.city} — ${r.title}`);

const upcoming = await prisma.event.count({ where: { startAt: { gte: new Date() } } });
const past = await prisma.event.count({ where: { startAt: { lt: new Date() } } });
console.log('\nupcoming:', upcoming, 'started already:', past);

const range = await prisma.event.aggregate({ _min: { startAt: true }, _max: { startAt: true } });
console.log('range:', range._min.startAt?.toISOString(), '→', range._max.startAt?.toISOString());

await prisma.$disconnect();
