import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, CheckCircle2, Info, Mail, ShieldCheck } from 'lucide-react';
import { signupAction, googleSignInAction } from '@/app/actions/auth';
import { PasswordInput } from '@/components/password-input';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getSessionUser } from '@/lib/guards';
import { isGoogleConfigured } from '@/lib/env';
import { safeNextPath } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Create your free account',
  description: 'Join Local-Event Hub free. Browse events forever; upgrade when you want RSVPs and reminders.',
  robots: { index: false, follow: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function SignupPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const next = safeNextPath(first(params.next), '/events');
  const error = first(params.error);
  const sent = first(params.sent) === '1';

  const user = await getSessionUser();
  if (user) redirect(next);

  return (
    <div>
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Back home
      </Link>

      <div className="mt-6">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Join free</p>
        <h1 className="mt-2 text-3xl">Start with a free account</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Browsing never costs anything. Premium is there when you want to RSVP, set reminders, and
          unlock VIP events.
        </p>
      </div>

      {sent ? (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-success/20 bg-success-soft/60 p-3 text-sm text-success">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          <span>
            If that email can be used, we sent a verification link. Check your inbox (and spam).
          </span>
        </div>
      ) : null}

      {error ? (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-danger/20 bg-danger-soft/60 p-3 text-sm text-danger">
          <Info className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      <form action={signupAction} className="mt-6 space-y-4">
        <input type="hidden" name="next" value={next} />
        <div>
          <Label htmlFor="signup-name">Name</Label>
          <Input
            id="signup-name"
            name="name"
            autoComplete="name"
            required
            minLength={2}
            maxLength={80}
            placeholder="Alex Rivera"
            className="mt-1.5"
          />
        </div>
        <div>
          <Label htmlFor="signup-email">Email</Label>
          <Input
            id="signup-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder="you@example.com"
            className="mt-1.5"
          />
        </div>
        <div>
          <Label htmlFor="signup-password">Password</Label>
          <div className="mt-1.5">
            <PasswordInput
              id="signup-password"
              autoComplete="new-password"
              minLength={10}
              placeholder="At least 10 characters"
            />
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            At least 10 characters, including a letter and a number. We hash passwords with
            Argon2id.
          </p>
        </div>

        <Button type="submit" size="lg" className="w-full">
          Create free account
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

      <div className="mt-5 flex items-start gap-2 rounded-xl bg-secondary/60 p-3 text-xs leading-5 text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
        <span>
          We verify email before RSVPs or billing. You can delete your account and data at any time
          from account settings.
        </span>
      </div>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        Already have an account?{' '}
        <Link
          href={`/login?next=${encodeURIComponent(next)}`}
          className="font-medium text-primary underline underline-offset-2"
        >
          Sign in
        </Link>
      </p>
      <p className="mt-5 text-center text-xs leading-5 text-muted-foreground">
        By creating an account you agree to our{' '}
        <Link href="/terms" className="underline underline-offset-2">
          Terms
        </Link>{' '}
        and{' '}
        <Link href="/privacy" className="underline underline-offset-2">
          Privacy Policy
        </Link>
        .
      </p>

      {sent ? (
        <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
          <Mail className="size-3.5" /> No email after a few minutes? Try signing in or resetting
          your password.
        </p>
      ) : null}
    </div>
  );
}
