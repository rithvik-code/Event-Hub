import 'server-only';
import { prisma } from '@/lib/db';
import { getUserEntitlement, type Entitlement } from '@/lib/entitlement';

export async function getEntitlementForUser(userId: string): Promise<Entitlement> {
  const subscription = await prisma.subscription.findUnique({
    where: { userId },
    select: {
      status: true,
      currentPeriodEnd: true,
      cancelAtPeriodEnd: true,
      priceId: true,
    },
  });
  return getUserEntitlement(subscription);
}

export async function getSubscriptionForUser(userId: string) {
  return prisma.subscription.findUnique({ where: { userId } });
}
