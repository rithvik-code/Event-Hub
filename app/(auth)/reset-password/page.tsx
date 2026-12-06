import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, Info, KeyRound } from 'lucide-react';
import { resetPasswordAction } from '@/app/actions/auth';
import { PasswordInput } from '@/components/password-input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';

export const metadata: Metadata = {
  title: 'Choose a new password',
  robots: { index: false, follow: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function ResetPasswordPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const token = first(params.token) ?? '';
  const error = first(params.error);
  const invalid = first(params.error) === 'invalid' || !token;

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
        <h1 className="mt-2 text-3xl">Choose a new password</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          This also signs out any other devices using the old password.
        </p>
      </div>

      {invalid ? (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-danger/20 bg-danger-soft/60 p-3 text-sm text-danger">
          <Info className="mt-0.5 size-4 shrink-0" />
          <span>
            This reset link is missing or expired.{' '}
            <Link href="/forgot-password" className="font-medium underline underline-offset-2">
              Request a new one
            </Link>
            .
          </span>
        </div>
      ) : (
        <>
          {error ? (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-danger/20 bg-danger-soft/60 p-3 text-sm text-danger">
              <Info className="mt-0.5 size-4 shrink-0" /> {error}
            </div>
          ) : null}

          <form action={resetPasswordAction} className="mt-6 space-y-4">
            <input type="hidden" name="token" value={token} />
            <div>
              <Label htmlFor="reset-password">New password</Label>
              <div className="mt-1.5">
                <PasswordInput
                  id="reset-password"
                  autoComplete="new-password"
                  minLength={10}
                  placeholder="At least 10 characters"
                />
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">
                At least 10 characters, including a letter and a number.
              </p>
            </div>
            <Button type="submit" size="lg" className="w-full gap-2">
              <KeyRound className="size-4" /> Update password
            </Button>
          </form>
        </>
      )}
    </div>
  );
}
