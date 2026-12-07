import 'server-only';
import { z } from 'zod';

/**
 * Environment validation.
 *
 * Parsed lazily so that `next build` can complete without production secrets
 * (Vercel injects them at runtime), while a running production server fails
 * fast if anything required is missing.
 */

const optional = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value === '' ? undefined : value));

const booleanish = z
  .string()
  .trim()
  .optional()
  .transform((value) => value === 'true' || value === '1');

/**
 * Vercel knows the production hostname at build and runtime, so a deployment
 * does not need NEXT_PUBLIC_APP_URL just to satisfy validation. An explicit
 * value still wins (for custom domains).
 */
const vercelAppUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL}`
    : undefined;

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  DIRECT_URL: optional,
  AUTH_SECRET: z.string().min(32, 'AUTH_SECRET must be at least 32 characters'),
  AUTH_URL: z.string().url().optional(),
  NEXT_PUBLIC_APP_URL: z.string().url().default(vercelAppUrl ?? 'http://localhost:3000'),
  GOOGLE_CLIENT_ID: optional,
  GOOGLE_CLIENT_SECRET: optional,
  STRIPE_SECRET_KEY: optional,
  STRIPE_WEBHOOK_SECRET: optional,
  STRIPE_PRICE_MONTHLY: optional,
  STRIPE_PRICE_ANNUAL: optional,
  RESEND_API_KEY: optional,
  EMAIL_FROM: z.string().min(3).default('Local-Event Hub <hello@localhub.dev>'),
  UPSTASH_REDIS_REST_URL: optional,
  UPSTASH_REDIS_REST_TOKEN: optional,
  // External event discovery. Each connector stays disabled until its key is set.
  TICKETMASTER_API_KEY: optional,
  SEATGEEK_CLIENT_ID: optional,
  EVENTBRITE_TOKEN: optional,
  // Comma-separated hostnames allowed for admin-supplied ICS feeds. This is an
  // SSRF boundary, not a convenience setting: empty means no ICS feeds sync.
  ICS_ALLOWED_HOSTS: optional.refine(
    (value) =>
      value === undefined ||
      value
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean)
        .every((entry) => /^(\*\.)?[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i.test(entry)),
    'ICS_ALLOWED_HOSTS must be a comma-separated list of hostnames',
  ),
  UPI_ID: optional.refine(
    (value) => value === undefined || /^[A-Za-z0-9._-]{2,256}@[A-Za-z]{2,64}$/.test(value),
    'UPI_ID must look like name@bank (letters, numbers, dot, dash, underscore)',
  ),
  UPI_PAYEE_NAME: z
    .string()
    .trim()
    .max(100)
    .default('Local-Event Hub')
    .refine(
      (value) => /^[\p{L}\p{M}\p{N} .&'()-]*$/u.test(value),
      'UPI_PAYEE_NAME contains unsupported characters',
    )
    .transform((value) => value || 'Local-Event Hub'),
  // Optional static QR image served from /public (e.g. the GPay scanner image).
  // Only same-origin absolute paths are accepted; `//host` and `..` are rejected.
  UPI_QR_IMAGE_PATH: optional.refine(
    (value) =>
      value === undefined ||
      (/^\/(?!\/)[A-Za-z0-9._~\-/]+$/.test(value) && !value.includes('..')),
    'UPI_QR_IMAGE_PATH must be a same-origin path such as /upi-qr.png',
  ),
  UPI_MONTHLY_PRICE_INR: z.coerce.number().int().positive().default(99),
  UPI_YEARLY_PRICE_INR: z.coerce.number().int().positive().default(499),
  ENABLE_DEV_BILLING: booleanish,
  RATE_LIMIT_SALT: z.string().min(8, 'RATE_LIMIT_SALT must be at least 8 characters'),
  SENTRY_DSN: optional,
});

const validatedSchema = schema.superRefine((value, ctx) => {
  if (value.NODE_ENV !== 'production' || process.env.NEXT_PHASE === 'phase-production-build') {
    return;
  }

  // Stripe is optional when UPI is set up. If only part of Stripe is
  // configured, fail loudly rather than silently degrading checkout.
  const stripeKeys = [
    'STRIPE_SECRET_KEY',
    'STRIPE_WEBHOOK_SECRET',
    'STRIPE_PRICE_MONTHLY',
    'STRIPE_PRICE_ANNUAL',
  ] as const;
  const stripeConfigured = stripeKeys.some((key) => Boolean(value[key]));
  const stripeComplete = stripeKeys.every((key) => Boolean(value[key]));

  if (stripeConfigured && !stripeComplete) {
    for (const key of stripeKeys) {
      if (!value[key]) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Stripe is partially configured — set every Stripe variable or none',
          path: [key],
        });
      }
    }
  }

  const hasUpiDestination = Boolean(
    value.UPI_ID || value.UPI_QR_IMAGE_PATH?.startsWith('/'),
  );
  if (!stripeComplete && !hasUpiDestination) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Configure Stripe or a UPI payment destination before going live',
      path: ['UPI_ID'],
    });
  }

  if (value.ENABLE_DEV_BILLING) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'ENABLE_DEV_BILLING must be false in production',
      path: ['ENABLE_DEV_BILLING'],
    });
  }
  if (!value.NEXT_PUBLIC_APP_URL.startsWith('https://')) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'NEXT_PUBLIC_APP_URL must use HTTPS in production',
      path: ['NEXT_PUBLIC_APP_URL'],
    });
  }
  if (value.AUTH_URL && !value.AUTH_URL.startsWith('https://')) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'AUTH_URL must use HTTPS in production',
      path: ['AUTH_URL'],
    });
  }
  if (/dev-only|replace|change-me/i.test(value.AUTH_SECRET)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'AUTH_SECRET must be a real production secret',
      path: ['AUTH_SECRET'],
    });
  }
  if (value.RATE_LIMIT_SALT.includes('replace') || value.RATE_LIMIT_SALT.includes('change-me')) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'RATE_LIMIT_SALT must be a real secret in production',
      path: ['RATE_LIMIT_SALT'],
    });
  }
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

export function getEnv(): Env {
  if (cached) return cached;
  const result = validatedSchema.safeParse(process.env);
  if (!result.success) {
    const details = result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
    // Never print secret values — only the variable names and reasons.
    throw new Error(
      `Invalid environment configuration:\n${details.join('\n')}\n\n` +
        'Add the missing values in your host (Vercel → Project → Settings → Environment Variables), then redeploy.',
    );
  }
  cached = result.data;
  return cached;
}

export function isBillingConfigured(): boolean {
  const env = getEnv();
  return Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_PRICE_MONTHLY && env.STRIPE_PRICE_ANNUAL);
}

export function isGoogleConfigured(): boolean {
  const env = getEnv();
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

export function isDevBillingEnabled(): boolean {
  const env = getEnv();
  return env.NODE_ENV !== 'production' && env.ENABLE_DEV_BILLING;
}
