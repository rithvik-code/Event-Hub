import { NextResponse } from 'next/server';
import { syncCheckoutSession } from '@/lib/billing/stripe';
import { getSessionUser } from '@/lib/guards';
import { checkRateLimit } from '@/lib/rate-limit';
import { log } from '@/lib/logger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Stripe Checkout success return.
 *
 * Reconciles the completed session before rendering the account page so access
 * is instant even if the webhook has not arrived yet. The session id is
 * verified against the signed-in user; foreign or invalid ids are ignored.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const sessionId = url.searchParams.get('session_id');
  const user = await getSessionUser();

  if (!user) {
    const login = new URL('/login', url.origin);
    login.searchParams.set('next', '/account');
    return NextResponse.redirect(login);
  }

  let upgraded = false;
  if (sessionId) {
    try {
      const limit = await checkRateLimit({
        key: `billing:sync:${user.id}`,
        limit: 12,
        windowSeconds: 60,
      });
      if (limit.allowed) {
        upgraded = await syncCheckoutSession(user.id, sessionId);
      }
    } catch (error) {
      log('warn', 'billing.checkout_sync_failed', { error });
    }
  }

  const target = new URL('/account', url.origin);
  if (upgraded) target.searchParams.set('upgraded', '1');
  else if (sessionId) target.searchParams.set('billing', 'pending');
  return NextResponse.redirect(target);
}
