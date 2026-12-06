import type Stripe from 'stripe';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { getStripe } from '@/lib/billing/stripe';
import {
  processStripeEvent,
  type BillingStore,
  type SubscriptionSnapshot,
} from '@/lib/billing/webhook';
import { getEnv } from '@/lib/env';
import { audit } from '@/lib/audit';
import { log } from '@/lib/logger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const store: BillingStore = {
  async beginEvent(eventId, type) {
    try {
      await prisma.webhookEvent.create({ data: { id: eventId, type } });
      return true;
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
        throw error;
      }
      const existing = await prisma.webhookEvent.findUnique({ where: { id: eventId } });
      if (!existing) return true;
      if (existing.processedAt) return false;
      await prisma.webhookEvent.update({
        where: { id: eventId },
        data: { attempts: { increment: 1 } },
      });
      return true;
    }
  },
  async finishEvent(eventId) {
    await prisma.webhookEvent.update({
      where: { id: eventId },
      data: { processedAt: new Date() },
    });
  },
  async failEvent(eventId) {
    await prisma.webhookEvent.update({
      where: { id: eventId },
      data: { attempts: { increment: 1 } },
    });
  },
  async findUserIdByCustomer(customerId) {
    const subscription = await prisma.subscription.findFirst({
      where: { stripeCustomerId: customerId },
      select: { userId: true },
    });
    return subscription?.userId ?? null;
  },
  async getSubscriptionByCustomer(customerId) {
    return prisma.subscription.findFirst({
      where: { stripeCustomerId: customerId },
      select: { userId: true, currentPeriodEnd: true, priceId: true },
    });
  },
  async upsertSubscription(snapshot: SubscriptionSnapshot) {
    const data = {
      stripeCustomerId: snapshot.stripeCustomerId,
      stripeSubscriptionId: snapshot.stripeSubscriptionId,
      status: snapshot.status as
        | 'active'
        | 'trialing'
        | 'past_due'
        | 'canceled'
        | 'unpaid'
        | 'incomplete'
        | 'incomplete_expired'
        | 'paused',
      priceId: snapshot.priceId,
      currentPeriodEnd: snapshot.currentPeriodEnd,
      cancelAtPeriodEnd: snapshot.cancelAtPeriodEnd,
    };
    await prisma.subscription.upsert({
      where: { userId: snapshot.userId },
      update: data,
      create: { userId: snapshot.userId, ...data },
    });
  },
  async audit(input) {
    await audit({
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId ?? null,
      metadata: input.metadata,
    });
  },
};

export async function POST(request: Request) {
  const stripe = getStripe();
  const env = getEnv();
  if (!stripe || !env.STRIPE_WEBHOOK_SECRET) {
    log('warn', 'stripe.webhook_not_configured');
    return Response.json(
      { error: 'Billing webhooks are not configured.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const signature = request.headers.get('stripe-signature');
  if (!signature) {
    return Response.json({ error: 'Missing signature.' }, { status: 400 });
  }

  const rawBody = await request.text();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, env.STRIPE_WEBHOOK_SECRET);
  } catch (error) {
    log('warn', 'stripe.webhook_signature_failed', { error });
    return Response.json({ error: 'Invalid signature.' }, { status: 400 });
  }

  try {
    const result = await processStripeEvent(event, {
      store,
      retrieveSubscription: async (id) => {
        const subscription = await stripe.subscriptions.retrieve(id);
        return subscription as unknown as import('@/lib/billing/stripe').SubscriptionLike;
      },
    });
    return Response.json(result, { status: 200, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    log('error', 'stripe.webhook_processing_failed', { eventId: event.id, type: event.type, error });
    return Response.json({ error: 'Webhook processing failed.' }, { status: 500 });
  }
}
