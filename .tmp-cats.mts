import fs from 'node:fs';

const conn = JSON.parse(
  fs.readFileSync('C:/Users/Rithvik/AppData/Local/Temp/neon-conn.json', 'utf8').replace(/^\uFEFF/, ''),
);
process.env.DATABASE_URL = conn.pooled;
process.env.DIRECT_URL = conn.direct;

const { prisma } = await import('@/lib/db');

for (const slug of ['community', 'tech', 'food', 'arts', 'wellness']) {
  const rows = await prisma.event.findMany({
    where: { category: { slug } },
    take: 30,
    orderBy: { startAt: 'asc' },
    select: { title: true },
  });
  console.log(`\n## ${slug} (${rows.length} shown)`);
  console.log(rows.map((r) => `- ${r.title}`).join('\n'));
}
await prisma.$disconnect();
