import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Info, Mail } from 'lucide-react';
import { forgotPasswordAction } from '@/app/actions/auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export const metadata: Metadata = {
  title: 'Reset your password',
  description: 'Request a password reset link for your Local-Event Hub account.',
  robots: { index: false, follow: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function ForgotPasswordPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const sent = first(params.sent) === '1';
  const error = first(params.error);

  return (
    <div>
      <Link
        href="/login"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Back to sign in
      </Link>

      <div className="mt-6">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Account recovery</p>
        <h1 className="mt-2 text-3xl">Forgot your password?</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Enter the email on your account and we will send a single-use link. The link expires in 30
          minutes.
        </p>
      </div>

      {sent ? (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-success/20 bg-success-soft/60 p-3 text-sm text-success">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          <span className="text-success">
            If an account exists for that email, a reset link is on its way. For privacy, we show
            the same message either way.
          </span>
        </div>
      ) : null}
      {error ? (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-danger/20 bg-danger-soft/60 p-3 text-sm text-danger">
          <Info className="mt-0.5 size-4 shrink-0" /> Enter a valid email address and try again.
        </div>
      ) : null}

      <form action={forgotPasswordAction} className="mt-6 space-y-4">
        <div>
          <Label htmlFor="forgot-email">Email</Label>
          <Input
            id="forgot-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder="you@example.com"
            className="mt-1.5"
          />
        </div>
        <Button type="submit" size="lg" className="w-full gap-2">
          <Mail className="size-4" /> Send reset link
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        Remembered it?{' '}
        <Link href="/login" className="font-medium text-primary underline underline-offset-2">
          Sign in
        </Link>
      </p>
    </div>
  );
}
