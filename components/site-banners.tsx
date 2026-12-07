import Link from 'next/link';
import { AlertTriangle, Clock3, MailWarning } from 'lucide-react';
import { resendVerificationAction } from '@/app/actions/auth';
import { Button } from '@/components/ui/button';
import type { Entitlement } from '@/lib/entitlement';
import { entitlementMessage } from '@/lib/entitlement';

export function SiteBanners({
  user,
  entitlement,
}: {
  user: { emailVerifiedAt: Date | null } | null;
  entitlement: Entitlement | null;
}) {
  if (!user) return null;

  const message = entitlement ? entitlementMessage(entitlement) : null;
  const isPastDue = entitlement?.reason === 'past_due_grace';
  const isCanceling =
    entitlement?.reason === 'cancel_at_period_end' || entitlement?.reason === 'canceled_until_period_end';

  return (
    <>
      {!user.emailVerifiedAt ? (
        <div className="border-b bg-warning-soft/70">
          <div className="container-page flex flex-col items-start justify-between gap-2 py-2.5 text-sm sm:flex-row sm:items-center">
            <p className="flex items-center gap-2 text-warning">
              <MailWarning className="size-4 shrink-0" />
              <span>
                Verify your email to RSVP and get reminders. Browsing and paying stay open.
              </span>
            </p>
            <form action={resendVerificationAction}>
              <Button variant="outline" size="sm" type="submit" className="h-7 bg-background/60 text-xs">
                Resend link
              </Button>
            </form>
          </div>
        </div>
      ) : null}

      {message ? (
        <div className={isPastDue ? 'border-b bg-danger-soft/70' : 'border-b bg-secondary/70'}>
          <div className="container-page flex flex-col items-start justify-between gap-2 py-2.5 text-sm sm:flex-row sm:items-center">
            <p className={`flex items-start gap-2 ${isPastDue ? 'text-danger' : 'text-muted-foreground'}`}>
              {isPastDue ? (
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              ) : (
                <Clock3 className="mt-0.5 size-4 shrink-0" />
              )}
              <span>{message}</span>
            </p>
            <Link href="/account/billing" className="shrink-0 text-sm font-semibold text-primary hover:underline">
              {isPastDue ? 'Update payment method' : isCanceling ? 'Manage membership' : 'View billing'}
            </Link>
          </div>
        </div>
      ) : null}
    </>
  );
}
