import fs from 'node:fs';

const conn = JSON.parse(
  fs.readFileSync('C:/Users/Rithvik/AppData/Local/Temp/neon-conn.json', 'utf8').replace(/^\uFEFF/, ''),
);
process.env.DATABASE_URL = conn.pooled;
process.env.DIRECT_URL = conn.direct;

const { prisma } = await import('@/lib/db');

const byCategory = await prisma.event.groupBy({
  by: ['categoryId'],
  _count: { _all: true },
});
const cats = await prisma.category.findMany({ select: { id: true, name: true } });
const catName = new Map(cats.map((c) => [c.id, c.name]));
console.log('by category:');
for (const row of byCategory) console.log(`  ${catName.get(row.categoryId)}: ${row._count._all}`);

const byCity = await prisma.event.findMany({
  select: { venue: { select: { city: true } } },
});
const cityCount = new Map<string, number>();
for (const e of byCity) cityCount.set(e.venue.city, (cityCount.get(e.venue.city) ?? 0) + 1);
console.log('\nby city:', [...cityCount.entries()].sort((a, b) => b[1] - a[1]));

const tba = await prisma.event.count({ where: { venue: { name: 'Venue to be announced' } } });
console.log('venue TBA:', tba, 'of', byCity.length);

const withImage = await prisma.event.count({ where: { heroImageUrl: { not: null } } });
const withUrl = await prisma.event.count({ where: { sourceUrl: { not: null } } });
console.log('with image:', withImage, 'with sourceUrl:', withUrl);

const sample = await prisma.event.findMany({
  take: 12,
  orderBy: { startAt: 'asc' },
  select: {
    title: true,
    startAt: true,
    summary: true,
    category: { select: { name: true } },
    venue: { select: { name: true, city: true } },
    sourceUrl: true,
  },
});
console.log('\nnext events:');
for (const e of sample) {
  console.log(
    `- ${e.startAt.toISOString().slice(0, 16)} | ${e.category.name} | ${e.venue.city} | ${e.venue.name} | ${e.title} | ${e.sourceUrl ?? ''}`,
  );
}

const dupes = await prisma.$queryRawUnsafe<Array<{ title: string; n: bigint }>>(
  'select title, count(*)::int as n from "Event" group by title having count(*) > 1 order by n desc limit 10',
);
console.log('\nduplicate titles:', dupes);

await prisma.$disconnect();
