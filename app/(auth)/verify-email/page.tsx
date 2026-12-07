import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, MailCheck, MailWarning } from 'lucide-react';
import { resendVerificationAction, verifyEmailAction, devVerificationLinkAction } from '@/app/actions/auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getSessionUser } from '@/lib/guards';

export const metadata: Metadata = {
  title: 'Verify your email',
  robots: { index: false, follow: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function VerifyEmailPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const token = first(params.token) ?? '';
  const sent = first(params.sent) === '1';
  const invalid = first(params.error) === 'invalid';
  const user = await getSessionUser();
  const devMail = process.env.NODE_ENV !== 'production';

  return (
    <div>
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Back home
      </Link>

      <div className="mt-6">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">One small step</p>
        <h1 className="mt-2 text-3xl">Verify your email</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Verification keeps RSVPs and billing tied to the right person. It takes one click — and
          you can still pay for Premium while you finish it.
        </p>
      </div>

      {invalid ? (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-danger/20 bg-danger-soft/60 p-3 text-sm text-danger">
          <MailWarning className="mt-0.5 size-4 shrink-0" />
          <span>
            This verification link is invalid, expired, or already used. Request a fresh one below.
          </span>
        </div>
      ) : null}

      {token && !invalid ? (
        <form action={verifyEmailAction} className="mt-6">
          <input type="hidden" name="token" value={token} />
          <Button type="submit" size="lg" className="w-full gap-2">
            <CheckCircle2 className="size-4" /> Verify my email
          </Button>
        </form>
      ) : null}

      <div className="mt-6 rounded-2xl border bg-card p-5">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <CheckCircle2 className="size-4 text-primary" /> Have a code from the email?
        </h2>
        <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
          If the button in the email does not open (for example on a phone), copy the code from
          the message and paste it here.
        </p>
        <form action={verifyEmailAction} className="mt-3 flex flex-col gap-2 sm:flex-row">
          <div className="flex-1">
            <Label htmlFor="verify-code" className="sr-only">
              Verification code
            </Label>
            <Input
              id="verify-code"
              name="token"
              autoComplete="one-time-code"
              required
              minLength={20}
              placeholder="Paste your verification code"
            />
          </div>
          <Button type="submit" variant="outline">
            Verify code
          </Button>
        </form>
      </div>

      {sent ? (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-success/20 bg-success-soft/60 p-3 text-sm text-success">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          If that address belongs to an unverified account, a fresh link is on its way.
        </div>
      ) : null}

      {devMail ? (
        <div className="mt-4 rounded-xl border border-warning/30 bg-warning-soft/60 p-4">
          <p className="flex items-start gap-2 text-sm font-medium">
            <MailWarning className="mt-0.5 size-4 shrink-0 text-warning" />
            Development shortcut
          </p>
          <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
            Open a verification link without waiting for email. This panel never appears in
            production.
          </p>
          <form action={devVerificationLinkAction} className="mt-3">
            {user ? (
              <Button type="submit" size="sm" variant="outline">
                Open verification link (dev)
              </Button>
            ) : (
              <p className="text-xs leading-5 text-muted-foreground">
                <Link href="/login?next=%2Fverify-email" className="font-medium text-primary underline underline-offset-2">
                  Sign in
                </Link>{' '}
                to open a verification link without email.
              </p>
            )}
          </form>
        </div>
      ) : null}

      <div className="mt-8 rounded-2xl border bg-secondary/40 p-5">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <MailCheck className="size-4 text-primary" /> Need another link?
        </h2>
        <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
          {user
            ? `We will send a new link to ${user.email}.`
            : 'Enter the email you signed up with and we will send a new link if it needs verification.'}
        </p>
        <form action={resendVerificationAction} className="mt-3 space-y-2">
          {user ? null : (
            <div>
              <Label htmlFor="verify-email" className="sr-only">
                Email
              </Label>
              <Input
                id="verify-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                placeholder="you@example.com"
              />
            </div>
          )}
          <Button type="submit" variant="outline" className="w-full sm:w-auto">
            Resend verification email
          </Button>
        </form>
      </div>
    </div>
  );
}
