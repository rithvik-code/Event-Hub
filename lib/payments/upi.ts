import 'server-only';
import { getEnv } from '@/lib/env';
import { UPI_PLANS, type UpiPlanId } from '@/lib/payments/plans';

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

/** UPI `pn` is a display hint; keep it short and free of control characters. */
function payeeNameForUri(name: string): string {
  return name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 50);
}

export function getUpiPlan(plan: UpiPlanId): UpiPlan {
  const env = getEnv();
  const base = UPI_PLANS[plan];
  const amountInr = plan === 'monthly' ? env.UPI_MONTHLY_PRICE_INR : env.UPI_YEARLY_PRICE_INR;

  let upiUri: string | null = null;
  if (env.UPI_ID) {
    const params = new URLSearchParams({
      pa: env.UPI_ID,
      pn: payeeNameForUri(env.UPI_PAYEE_NAME),
      am: String(amountInr),
      cu: 'INR',
      tn: `Local-Event Hub ${base.label}`,
    });
    upiUri = `upi://pay?${params.toString()}`;
  }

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
