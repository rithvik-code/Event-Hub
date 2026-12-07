import fs from 'node:fs';

const conn = JSON.parse(
  fs.readFileSync('C:/Users/Rithvik/AppData/Local/Temp/neon-conn.json', 'utf8').replace(/^\uFEFF/, ''),
);
process.env.DATABASE_URL = conn.pooled;
process.env.DIRECT_URL = conn.direct;

const { prisma } = await import('@/lib/db');

const total = await prisma.event.count();
const upcoming = await prisma.event.count({ where: { startAt: { gte: new Date() } } });
console.log('events', total, 'upcoming', upcoming);

const cities = await prisma.$queryRawUnsafe<Array<{ city: string; n: number }>>(
  'select v.city, count(*)::int as n from "Event" e join "Venue" v on v.id = e."venueId" group by v.city order by n desc',
);
console.log('cities', cities.map((c) => `${c.city}(${c.n})`).join(', '));

const cats = await prisma.$queryRawUnsafe<Array<{ name: string; n: number }>>(
  'select c.name, count(*)::int as n from "Event" e join "Category" c on c.id = e."categoryId" group by c.name order by n desc',
);
console.log('categories', cats.map((c) => `${c.name}(${c.n})`).join(', '));

const images = await prisma.event.count({ where: { heroImageUrl: { not: null } } });
const withDesc = await prisma.$queryRawUnsafe<Array<{ n: number }>>(
  `select count(*)::int as n from "Event" where description is not null and btrim(description) <> title`,
);
console.log('with image', images, 'with real description', withDesc[0]?.n);

await prisma.$disconnect();
