/**
 * Promote an existing account to ADMIN.
 *
 * Usage:
 *   npm run db:promote -- you@example.com
 *
 * The account must sign up on the site first; this only changes the role so the
 * admin console (UPI review, event management, ingestion sources) is reachable.
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) {
    console.error('Usage: npm run db:promote -- <email>');
    process.exitCode = 1;
    return;
  }

  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, role: true } });
  if (!user) {
    console.error(`No account found for ${email}. Sign up on the site first.`);
    process.exitCode = 1;
    return;
  }

  if (user.role === 'ADMIN') {
    console.log(`${email} is already an admin.`);
    return;
  }

  await prisma.user.update({ where: { id: user.id }, data: { role: 'ADMIN' } });
  console.log(`${email} is now an admin. Sign out and back in to refresh the session.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
