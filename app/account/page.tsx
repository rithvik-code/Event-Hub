import type { Metadata } from 'next';
import Link from 'next/link';
import {
  CheckCircle2,
  Download,
  KeyRound,
  MailCheck,
  MailWarning,
  Settings,
  Sparkles,
  Star,
  UserRound,
} from 'lucide-react';
import { resendVerificationAction, devVerificationLinkAction } from '@/app/actions/auth';
import { updateProfileAction } from '@/app/actions/account';
import { AccountDangerZone } from '@/components/account-danger-zone';
import { SubscriptionBadge } from '@/components/subscription-badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getEntitlementForUser, getSubscriptionForUser } from '@/lib/entitlement.server';
import { requirePageUser } from '@/lib/guards';
import { formatEventDate } from '@/lib/format';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Account settings',
  robots: { index: false, follow: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function AccountPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const user = await requirePageUser('/account');
  const [entitlement, subscription] = await Promise.all([
    getEntitlementForUser(user.id),
    getSubscriptionForUser(user.id),
  ]);

  const saved = first(params.saved) === '1';
  const verified = first(params.verified) === '1';
  const welcome = first(params.welcome) === '1';
  const verifyRequired = first(params.verify) === 'required';
  const upgraded = first(params.upgraded) === '1';
  const billingPending = first(params.billing) === 'pending';
  const resend = first(params.resend);
  const mail = first(params.mail);
  const error = first(params.error);
  const devMail = process.env.NODE_ENV !== 'production';

  return (
    <div className="container-page py-10 sm:py-12">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Account</p>
          <h1 className="mt-2 text-3xl sm:text-4xl">Settings & membership</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Signed in as {user.email}
            {user.emailVerifiedAt ? ' · verified' : ' · email not verified'}.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <SubscriptionBadge
            status={subscription?.status ?? 'active'}
            cancelAtPeriodEnd={subscription?.cancelAtPeriodEnd}
            isPremium={entitlement.isPremium}
          />
          <Link href="/account/billing" className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'gap-1.5')}>
            <Settings className="size-3.5" /> Billing
          </Link>
        </div>
      </div>

      {verified ? <Notice tone="success">Email verified. You can RSVP and set reminders now.</Notice> : null}
      {saved ? <Notice tone="success">Profile saved.</Notice> : null}
      {welcome ? (
        <Notice tone="info">
          Welcome to Local-Event Hub. Verify your email, then explore the calendar.
        </Notice>
      ) : null}
      {upgraded ? (
        <Notice tone="success">
          Membership is active. VIP events, RSVPs, reminders, and your schedule are unlocked.
        </Notice>
      ) : null}
      {billingPending ? (
        <Notice tone="info">
          Payment received. Your membership is still confirming — refresh in a moment or check your
          billing page.
        </Notice>
      ) : null}
      {verifyRequired ? (
        <Notice tone="warning">
          Verify your email before RSVPing or setting reminders. Browsing and Premium payments do
          not require verification.
        </Notice>
      ) : null}
      {resend === 'sent' ? <Notice tone="success">New verification email sent.</Notice> : null}
      {resend === 'dev' || mail === 'dev' ? (
        <Notice tone="warning">
          Email delivery is not configured here, so no message was sent. Use “Open link (dev)”
          below to verify instantly.
        </Notice>
      ) : null}
      {resend === 'failed' || mail === 'failed' ? (
        <Notice tone="danger">
          We could not send that email. Check the Resend API key and sender domain, then try again.
        </Notice>
      ) : null}
      {resend === 'rate_limited' ? (
        <Notice tone="warning">Too many requests. Wait a few minutes and try again.</Notice>
      ) : null}
      {error === 'profile' ? <Notice tone="danger">Check your name and try again.</Notice> : null}
      {error === 'delete' ? (
        <Notice tone="danger">The email you typed did not match. No changes were made.</Notice>
      ) : null}

      {!user.emailVerifiedAt ? (
        <div className="mt-5 flex flex-col items-start justify-between gap-3 rounded-2xl border border-warning/30 bg-warning-soft/60 p-4 sm:flex-row sm:items-center">
          <p className="flex items-start gap-2 text-sm text-muted-foreground">
            <MailWarning className="mt-0.5 size-4 shrink-0 text-warning" />
            Verify {user.email} to unlock RSVPs and reminders. Verification is not required to
            browse or to pay for Premium. Codes are valid for 24 hours.
          </p>
          <form action={resendVerificationAction}>
            <Button variant="outline" size="sm" type="submit" className="gap-1.5">
              <MailCheck className="size-3.5" /> Resend link
            </Button>
          </form>
          {devMail ? (
            <form action={devVerificationLinkAction}>
              <Button variant="outline" size="sm" type="submit">
                Open link (dev)
              </Button>
            </form>
          ) : null}
        </div>
      ) : null}

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <section className="rounded-2xl border bg-card p-5 shadow-soft sm:p-6" aria-labelledby="profile-heading">
            <h2 id="profile-heading" className="flex items-center gap-2 text-lg">
              <UserRound className="size-4 text-primary" /> Profile
            </h2>
            <form action={updateProfileAction} className="mt-4 space-y-4">
              <div>
                <Label htmlFor="account-name">Name</Label>
                <Input
                  id="account-name"
                  name="name"
                  defaultValue={user.name ?? ''}
                  required
                  minLength={2}
                  maxLength={80}
                  className="mt-1.5"
                />
              </div>
              <div>
                <Label htmlFor="account-email">Email</Label>
                <Input id="account-email" value={user.email} disabled readOnly className="mt-1.5" />
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Email changes require verification. Contact support for now if you need a new
                  address.
                </p>
              </div>

              <fieldset className="space-y-3 rounded-xl border p-4">
                <legend className="px-1 text-sm font-medium">Email preferences</legend>
                <label className="flex cursor-pointer items-start gap-3 text-sm">
                  <input
                    type="checkbox"
                    name="emailReminders"
                    defaultChecked={user.emailReminders}
                    className="mt-0.5 size-4 rounded border-input accent-primary"
                  />
                  <span>
                    <span className="font-medium">Event reminders</span>
                    <span className="block text-xs text-muted-foreground">
                      Needed for reminder emails. Turning this off stops reminder delivery.
                    </span>
                  </span>
                </label>
                <label className="flex cursor-pointer items-start gap-3 text-sm">
                  <input
                    type="checkbox"
                    name="productUpdates"
                    defaultChecked={user.productUpdates}
                    className="mt-0.5 size-4 rounded border-input accent-primary"
                  />
                  <span>
                    <span className="font-medium">Occasional product updates</span>
                    <span className="block text-xs text-muted-foreground">
                      A short note when something useful ships. Never sold or shared.
                    </span>
                  </span>
                </label>
              </fieldset>

              <Button type="submit">Save profile</Button>
            </form>
          </section>

          <section className="rounded-2xl border bg-card p-5 shadow-soft sm:p-6" aria-labelledby="data-heading">
            <h2 id="data-heading" className="flex items-center gap-2 text-lg">
              <Download className="size-4 text-primary" /> Your data
            </h2>
            <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
              Download a JSON copy of your profile, RSVPs, reminders, saved events, and subscription
              status. We do not include password hashes or provider tokens.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <a href="/api/account/export" className={cn(buttonVariants({ variant: 'outline' }), 'gap-2')}>
                <Download className="size-4" /> Export my data
              </a>
              <Link href="/privacy" className={cn(buttonVariants({ variant: 'ghost' }), 'gap-2')}>
                Privacy policy
              </Link>
            </div>
          </section>

          <AccountDangerZone email={user.email} />
        </div>

        <aside className="space-y-5">
          <section className="rounded-2xl border bg-card p-5 shadow-soft" aria-labelledby="membership-heading">
            <div className="flex items-center justify-between">
              <h2 id="membership-heading" className="text-lg">
                Membership
              </h2>
              {entitlement.isPremium ? (
                <Star className="size-4 fill-vip text-vip" />
              ) : (
                <Sparkles className="size-4 text-muted-foreground" />
              )}
            </div>

            {entitlement.isPremium ? (
              <>
                <p className="mt-2 text-sm text-muted-foreground">
                  Premium is active
                  {entitlement.premiumUntil
                    ? ` until ${formatEventDate(entitlement.premiumUntil)}`
                    : ''}
                  .
                </p>
                <ul className="mt-3 space-y-2 text-sm">
                  {['RSVPs & waitlists', 'Email and push reminders', 'VIP events', 'Offline sync'].map(
                    (item) => (
                      <li key={item} className="flex items-center gap-2">
                        <CheckCircle2 className="size-4 text-success" /> {item}
                      </li>
                    ),
                  )}
                </ul>
                <Link
                  href="/dashboard"
                  className={cn(buttonVariants({ size: 'sm' }), 'mt-4 w-full gap-1.5')}
                >
                  Go to dashboard
                </Link>
              </>
            ) : (
              <>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  You are on the free plan. Browsing stays free forever; Premium adds RSVPs,
                  reminders, VIP events, and offline sync.
                </p>
                <Link
                  href="/pricing"
                  className={cn(buttonVariants({ size: 'sm' }), 'mt-4 w-full gap-1.5')}
                >
                  <Sparkles className="size-3.5" /> See Premium
                </Link>
              </>
            )}
          </section>

          <section className="rounded-2xl border bg-card p-5 shadow-soft" aria-labelledby="security-heading">
            <h2 id="security-heading" className="flex items-center gap-2 text-sm font-semibold">
              <KeyRound className="size-4 text-primary" /> Security
            </h2>
            <ul className="mt-3 space-y-2 text-xs leading-5 text-muted-foreground">
              <li>Passwords are hashed with Argon2id and never logged.</li>
              <li>Changing your password signs out other sessions.</li>
              <li>Sessions are checked against the database on every request.</li>
            </ul>
            <Link
              href="/forgot-password"
              className="mt-3 inline-flex text-xs font-medium text-primary underline underline-offset-2"
            >
              Reset your password
            </Link>
          </section>
        </aside>
      </div>
    </div>
  );
}

function Notice({
  tone,
  children,
}: {
  tone: 'success' | 'warning' | 'danger' | 'info';
  children: React.ReactNode;
}) {
  const tones = {
    success: 'border-success/20 bg-success-soft/60 text-success',
    warning: 'border-warning/25 bg-warning-soft/60 text-warning',
    danger: 'border-danger/20 bg-danger-soft/60 text-danger',
    info: 'border-primary/20 bg-primary-soft/50 text-primary',
  };
  return (
    <div className={cn('mt-4 flex items-start gap-2 rounded-xl border p-3 text-sm', tones[tone])}>
      {children}
    </div>
  );
}
