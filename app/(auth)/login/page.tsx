import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, CheckCircle2, Info, Mail } from 'lucide-react';
import { loginAction, googleSignInAction } from '@/app/actions/auth';
import { PasswordInput } from '@/components/password-input';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getSessionUser } from '@/lib/guards';
import { isGoogleConfigured } from '@/lib/env';
import { safeNextPath } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Sign in',
  description: 'Sign in to Local-Event Hub.',
  robots: { index: false, follow: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const next = safeNextPath(first(params.next), '/events');
  const user = await getSessionUser();
  if (user) redirect(next);

  const error = first(params.error);
  const verified = first(params.verified) === '1';
  const reset = first(params.reset) === '1';
  const registered = first(params.registered) === '1';

  return (
    <div>
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Back home
      </Link>

      <div className="mt-6">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Welcome back</p>
        <h1 className="mt-2 text-3xl">Sign in to your calendar</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          New here?{' '}
          <Link href={`/signup?next=${encodeURIComponent(next)}`} className="font-medium text-primary underline underline-offset-2">
            Create a free account
          </Link>
          .
        </p>
      </div>

      {verified ? (
        <Alert tone="success">
          <CheckCircle2 className="size-4" /> Email verified. You’re ready to go.
        </Alert>
      ) : null}
      {reset ? (
        <Alert tone="success">
          <CheckCircle2 className="size-4" /> Password updated. Sign in with your new password.
        </Alert>
      ) : null}
      {registered ? (
        <Alert tone="info">
          <Mail className="size-4" /> Account created. Check your email to verify your address.
        </Alert>
      ) : null}
      {error === 'invalid' ? (
        <Alert tone="danger">
          <Info className="size-4" /> Email or password was not recognized. Try again or reset your
          password.
        </Alert>
      ) : null}
      {error === 'RateLimit' ? (
        <Alert tone="danger">
          <Info className="size-4" /> Too many attempts. Please wait a few minutes and try again.
        </Alert>
      ) : null}

      <form action={loginAction} className="mt-6 space-y-4">
        <input type="hidden" name="next" value={next} />
        <div>
          <Label htmlFor="login-email">Email</Label>
          <Input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder="you@example.com"
            className="mt-1.5"
          />
        </div>
        <div>
          <div className="flex items-center justify-between">
            <Label htmlFor="login-password">Password</Label>
            <Link
              href="/forgot-password"
              className="text-xs font-medium text-primary hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <div className="mt-1.5">
            <PasswordInput id="login-password" />
          </div>
        </div>
        <Button type="submit" size="lg" className="w-full">
          Sign in
        </Button>
      </form>

      {isGoogleConfigured() ? (
        <>
          <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" /> or <span className="h-px flex-1 bg-border" />
          </div>
          <form action={googleSignInAction}>
            <input type="hidden" name="next" value={next} />
            <Button type="submit" variant="outline" size="lg" className="w-full">
              Continue with Google
            </Button>
          </form>
        </>
      ) : null}

      <p className="mt-6 text-center text-xs leading-5 text-muted-foreground">
        By signing in you agree to our{' '}
        <Link href="/terms" className="underline underline-offset-2">
          Terms
        </Link>{' '}
        and{' '}
        <Link href="/privacy" className="underline underline-offset-2">
          Privacy Policy
        </Link>
        .
      </p>
    </div>
  );
}

function Alert({ tone, children }: { tone: 'success' | 'danger' | 'info'; children: React.ReactNode }) {
  const classes = {
    success: 'border-success/20 bg-success-soft/60 text-success',
    danger: 'border-danger/20 bg-danger-soft/60 text-danger',
    info: 'border-primary/20 bg-primary-soft/50 text-primary',
  };
  return (
    <div className={`mt-4 flex items-start gap-2 rounded-xl border p-3 text-sm ${classes[tone]}`}>
      {children}
    </div>
  );
}
