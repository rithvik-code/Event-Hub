'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/db';
import { auth, signOut } from '@/lib/auth';
import { audit } from '@/lib/audit';
import { accountProfileSchema, deleteAccountSchema } from '@/lib/validation';
import { requirePageUser } from '@/lib/guards';
import { getStripe } from '@/lib/billing/stripe';
import { clientIpFromHeaders } from '@/lib/rate-limit';
import { log } from '@/lib/logger';

async function context() {
  const headerList = await headers();
  return { ip: clientIpFromHeaders(headerList), userAgent: headerList.get('user-agent') };
}

export async function updateProfileAction(formData: FormData) {
  const user = await requirePageUser('/account');

  const parsed = accountProfileSchema.safeParse({
    name: formData.get('name'),
    emailReminders: formData.get('emailReminders') === 'on',
    productUpdates: formData.get('productUpdates') === 'on',
  });

  if (!parsed.success) {
    redirect('/account?error=profile');
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      name: parsed.data.name,
      emailReminders: parsed.data.emailReminders,
      productUpdates: parsed.data.productUpdates,
    },
  });

  const ctx = await context();
  await audit({
    actorUserId: user.id,
    action: 'account.profile_updated',
    targetType: 'user',
    targetId: user.id,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
    metadata: {
      emailReminders: parsed.data.emailReminders,
      productUpdates: parsed.data.productUpdates,
    },
  });

  redirect('/account?saved=1');
}

export async function deleteAccountAction(formData: FormData) {
  const user = await requirePageUser('/account');
  const parsed = deleteAccountSchema.safeParse({ confirmEmail: formData.get('confirmEmail') });

  if (!parsed.success || parsed.data.confirmEmail !== user.email.toLowerCase()) {
    redirect('/account?error=delete');
  }

  const session = await auth();
  if (!session?.user?.id || session.user.id !== user.id) {
    redirect('/login?error=invalid');
  }

  const ctx = await context();

  // Cancel any live subscription before removing the account so a deleted
  // account cannot keep receiving charges.
  try {
    const subscription = await prisma.subscription.findUnique({
      where: { userId: user.id },
      select: { stripeSubscriptionId: true, status: true },
    });
    const stripe = getStripe();
    if (
      stripe &&
      subscription?.stripeSubscriptionId &&
      ['active', 'trialing', 'past_due', 'unpaid'].includes(subscription.status)
    ) {
      await stripe.subscriptions.cancel(subscription.stripeSubscriptionId, {
        invoice_now: false,
        prorate: false,
      });
    }
  } catch (error) {
    log('warn', 'account.subscription_cancel_on_delete_failed', { userId: user.id, error });
  }

  await audit({
    actorUserId: user.id,
    action: 'account.deleted',
    targetType: 'user',
    targetId: user.id,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
  });

  await prisma.user.delete({ where: { id: user.id } }).catch((error) => {
    log('error', 'account.delete_failed', { userId: user.id, error });
  });

  await signOut({ redirectTo: '/?deleted=1' });
}
