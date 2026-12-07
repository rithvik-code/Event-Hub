import 'server-only';
import { getEnv } from '@/lib/env';
import { UPI_PLANS, buildUpiUri, type UpiPlanId } from '@/lib/payments/plans';

export { UPI_PLANS };
export type { UpiPlanId };

export type UpiPlan = {
  id: UpiPlanId;
  label: string;
  cadence: string;
  durationDays: number;
  amountInr: number;
  amountLabel: string;
  priceId: string;
  upiUri: string | null;
};

const UPI_QR_PATH_PATTERN = /^\/(?!\/)[A-Za-z0-9._~\-/]+$/;

/**
 * Only same-origin absolute paths are accepted. Rejecting `//host`, `..`, and
 * schemes prevents the static QR setting from becoming an open image source.
 */
export function getUpiQrImagePath(): string | null {
  const path = getEnv().UPI_QR_IMAGE_PATH;
  if (!path || !UPI_QR_PATH_PATTERN.test(path) || path.includes('..')) return null;
  return path;
}

export function isUpiConfigured(): boolean {
  const env = getEnv();
  return Boolean(env.UPI_ID || getUpiQrImagePath());
}

export function getUpiId(): string | null {
  return getEnv().UPI_ID ?? null;
}

export function getUpiPayeeName(): string | null {
  const env = getEnv();
  return env.UPI_ID ? env.UPI_PAYEE_NAME : null;
}

export function getUpiPlan(plan: UpiPlanId): UpiPlan {
  const env = getEnv();
  const base = UPI_PLANS[plan];
  const amountInr = plan === 'monthly' ? env.UPI_MONTHLY_PRICE_INR : env.UPI_YEARLY_PRICE_INR;

  const upiUri = env.UPI_ID
    ? buildUpiUri({
        upiId: env.UPI_ID,
        payeeName: env.UPI_PAYEE_NAME,
        amountInr,
        note: `Local-Event Hub ${base.label}`,
      })
    : null;

  return {
    id: plan,
    label: base.label,
    cadence: base.cadence,
    durationDays: base.durationDays,
    amountInr,
    amountLabel: formatInr(amountInr),
    priceId: base.priceId,
    upiUri,
  };
}

export function getUpiPlans(): UpiPlan[] {
  return [getUpiPlan('monthly'), getUpiPlan('yearly')];
}

export function isUpiPlan(value: unknown): value is UpiPlanId {
  return value === 'monthly' || value === 'yearly';
}

export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

/**
 * Build a scannable QR for the exact amount. If the deployment ships a static
 * GPay/UPI scanner image instead, the page uses that file and this returns null.
 */
export async function getUpiQrDataUrl(plan: UpiPlan): Promise<string | null> {
  if (!plan.upiUri) return null;
  const QRCode = (await import('qrcode')).default;
  return QRCode.toDataURL(plan.upiUri, {
    width: 256,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: { dark: '#111827', light: '#ffffff' },
  });
}
