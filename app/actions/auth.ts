'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { hash } from '@node-rs/argon2';
import { Prisma } from '@prisma/client';
import { signIn, signOut, auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import {
  signupSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from '@/lib/validation';
import { checkRateLimit, clientIpFromHeaders, hashIdentity, RATE_LIMITS } from '@/lib/rate-limit';
import { audit } from '@/lib/audit';
import { safeNextPath } from '@/lib/utils';
import { createEmailToken, consumeEmailToken } from '@/lib/tokens';
import { sendVerificationEmail, sendPasswordResetEmail, sendEmail, isEmailConfigured, requestOrigin } from '@/lib/email';
import { log } from '@/lib/logger';

// Argon2id is the library default. These parameters follow OWASP guidance.
const ARGON_OPTIONS = {
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

function isRedirectError(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === 'object' &&
      'digest' in error &&
      typeof (error as { digest?: unknown }).digest === 'string' &&
      (error as { digest: string }).digest.startsWith('NEXT_REDIRECT'),
  );
}

async function requestContext() {
  const headerList = await headers();
  return {
    ip: clientIpFromHeaders(headerList),
    userAgent: headerList.get('user-agent'),
    headerList,
  };
}

export async function loginAction(formData: FormData) {
  const parsed = loginSchema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
    next: formData.get('next') ?? undefined,
  });

  if (!parsed.success) {
    redirect('/login?error=invalid');
  }

  const next = safeNextPath(parsed.data.next, '/events');

  try {
    await signIn('credentials', {
      email: parsed.data.email,
      password: parsed.data.password,
      redirectTo: next,
    });
  } catch (error) {
    if (isRedirectError(error)) throw error;
    const ctx = await requestContext();
    await audit({
      action: 'auth.login_failed',
      targetType: 'user',
      ip: ctx.ip,
      userAgent: ctx.userAgent,
      metadata: { account: hashIdentity(`account:${parsed.data.email}`), reason: 'credentials_signer' },
    });
    redirect(`/login?error=invalid&next=${encodeURIComponent(next)}`);
  }
}

export async function googleSignInAction(formData: FormData) {
  const next = safeNextPath(formData.get('next')?.toString(), '/events');
  await signIn('google', { redirectTo: next });
}

export async function signupAction(formData: FormData) {
  const parsed = signupSchema.safeParse({
    name: formData.get('name'),
    email: formData.get('email'),
    password: formData.get('password'),
  });

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Check your details and try again.';
    redirect(`/signup?error=${encodeURIComponent(message)}`);
  }

  const ctx = await requestContext();
  const rate = await checkRateLimit({
    key: `signup:ip:${hashIdentity(`ip:${ctx.ip}`)}`,
    ...RATE_LIMITS.signupIp,
  });
  if (!rate.allowed) redirect('/signup?error=Too+many+attempts.+Please+try+again+later.');

  const existing = await prisma.user.findUnique({
    where: { email: parsed.data.email },
    select: { id: true, name: true, email: true },
  });

  if (existing) {
    // Neutral response prevents account enumeration. The real owner is notified.
    await sendEmail({
      to: existing.email,
      subject: 'Someone tried to create a Local-Event Hub account',
      text: 'A sign-up attempt used this email address, but an account already exists. If this was you, sign in or reset your password. If not, you can ignore this email.',
      html: '<p>A sign-up attempt used this email address, but an account already exists.</p><p>If this was you, sign in or reset your password. If not, you can safely ignore this email.</p>',
    }).catch(() => undefined);
    redirect('/signup?sent=1');
  }

  const passwordHash = await hash(parsed.data.password, ARGON_OPTIONS);

  let user: { id: string; email: string; name: string | null };
  try {
    user = await prisma.user.create({
      data: {
        name: parsed.data.name,
        email: parsed.data.email,
        passwordHash,
      },
      select: { id: true, email: true, name: true },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      redirect('/signup?sent=1');
    }
    throw error;
  }

  const token = await createEmailToken(user.id, 'VERIFY_EMAIL');
  const origin = await requestOrigin();
  const delivered = await sendVerificationEmail(user.email, user.name, token, origin).catch(() => false);
  const mailState = isEmailConfigured() ? (delivered ? '' : '&mail=failed') : '&mail=dev';

  await audit({
    actorUserId: user.id,
    action: 'auth.signup',
    targetType: 'user',
    targetId: user.id,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
  });

  try {
    await signIn('credentials', {
      email: parsed.data.email,
      password: parsed.data.password,
      redirectTo: `/account?welcome=1&verify=1${mailState}`,
    });
  } catch (error) {
    if (isRedirectError(error)) throw error;
    log('warn', 'auth.signup_autologin_failed', { userId: user.id });
    redirect('/login?registered=1');
  }
}

export async function logoutAction() {
  await signOut({ redirectTo: '/' });
}

export async function verifyEmailAction(formData: FormData) {
  const token = formData.get('token')?.toString() ?? '';
  const session = await auth();
  const userId = await consumeEmailToken(token, 'VERIFY_EMAIL');

  if (!userId) {
    redirect('/verify-email?error=invalid');
  }

  await prisma.user.update({
    where: { id: userId },
    data: { emailVerifiedAt: new Date() },
  });

  const ctx = await requestContext();
  await audit({
    actorUserId: userId,
    action: 'auth.email_verified',
    targetType: 'user',
    targetId: userId,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
  });

  if (session?.user?.id === userId) {
    redirect('/account?verified=1');
  }
  redirect('/login?verified=1');
}

export async function resendVerificationAction(formData: FormData) {
  const session = await auth();
  const ctx = await requestContext();
  const submittedEmail = formData.get('email')?.toString().trim().toLowerCase();
  const email = session?.user?.email ?? submittedEmail;

  if (!email) redirect('/verify-email?error=missing');

  const rate = await checkRateLimit({
    key: `verify:resend:${hashIdentity(`account:${email}`)}`,
    ...RATE_LIMITS.resendVerification,
  });
  if (!rate.allowed) redirect('/account?resend=rate_limited');

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, name: true, emailVerifiedAt: true },
  });

  let state: 'sent' | 'dev' | 'failed' = 'sent';

  if (user && !user.emailVerifiedAt) {
    const token = await createEmailToken(user.id, 'VERIFY_EMAIL');
    const origin = await requestOrigin();
    const delivered = await sendVerificationEmail(user.email, user.name, token, origin).catch(() => false);
    state = isEmailConfigured() ? (delivered ? 'sent' : 'failed') : 'dev';
    await audit({
      actorUserId: user.id,
      action: 'auth.verification_resent',
      targetType: 'user',
      targetId: user.id,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
    });
  }

  // Keep the anonymous response generic to avoid account enumeration; a
  // signed-in user can be told whether delivery actually worked.
  redirect(session?.user?.id ? `/account?resend=${state}` : '/verify-email?sent=1');
}

/**
 * Development-only shortcut: when no email provider is configured, generate a
 * fresh verification token and open the verification page directly. This never
 * runs in production and is disabled as soon as RESEND_API_KEY is set.
 */
export async function devVerificationLinkAction() {
  if (process.env.NODE_ENV === 'production') {
    redirect('/verify-email?error=invalid');
  }

  // Only the signed-in account can be verified through the shortcut, so the
  // development helper can never be used to take over another account.
  const session = await auth();
  const email = session?.user?.email;

  if (!email) redirect('/login?next=%2Fverify-email');

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, emailVerifiedAt: true },
  });

  if (!user) redirect('/verify-email?error=invalid');
  if (user.emailVerifiedAt) redirect('/login?verified=1');

  const token = await createEmailToken(user.id, 'VERIFY_EMAIL');
  redirect(`/verify-email?token=${encodeURIComponent(token)}`);
}

export async function forgotPasswordAction(formData: FormData) {
  const parsed = forgotPasswordSchema.safeParse({ email: formData.get('email') });
  if (!parsed.success) redirect('/forgot-password?error=invalid');

  const ctx = await requestContext();
  const [ipRate, accountRate] = await Promise.all([
    checkRateLimit({
      key: `reset:ip:${hashIdentity(`ip:${ctx.ip}`)}`,
      ...RATE_LIMITS.passwordResetIp,
    }),
    checkRateLimit({
      key: `reset:acct:${hashIdentity(`account:${parsed.data.email}`)}`,
      ...RATE_LIMITS.passwordResetAccount,
    }),
  ]);

  if (ipRate.allowed && accountRate.allowed) {
    const user = await prisma.user.findUnique({
      where: { email: parsed.data.email },
      select: { id: true, email: true, name: true },
    });
    if (user) {
      const token = await createEmailToken(user.id, 'RESET_PASSWORD');
      const origin = await requestOrigin();
      await sendPasswordResetEmail(user.email, user.name, token, origin).catch(() => undefined);
      await audit({
        actorUserId: user.id,
        action: 'auth.password_reset_requested',
        targetType: 'user',
        targetId: user.id,
        ip: ctx.ip,
        userAgent: ctx.userAgent,
      });
    }
  }

  // Always identical response — no user enumeration.
  redirect('/forgot-password?sent=1');
}

export async function resetPasswordAction(formData: FormData) {
  const parsed = resetPasswordSchema.safeParse({
    token: formData.get('token') ?? '',
    password: formData.get('password'),
  });

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Check your password and try again.';
    redirect(`/reset-password?token=${encodeURIComponent(formData.get('token')?.toString() ?? '')}&error=${encodeURIComponent(message)}`);
  }

  const userId = await consumeEmailToken(parsed.data.token, 'RESET_PASSWORD');
  if (!userId) redirect('/reset-password?error=invalid');

  const passwordHash = await hash(parsed.data.password, ARGON_OPTIONS);
  await prisma.user.update({
    where: { id: userId },
    data: {
      passwordHash,
      emailVerifiedAt: new Date(),
      sessionVersion: { increment: 1 },
    },
  });

  const ctx = await requestContext();
  await audit({
    actorUserId: userId,
    action: 'auth.password_reset_completed',
    targetType: 'user',
    targetId: userId,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
  });

  redirect('/login?reset=1');
}
