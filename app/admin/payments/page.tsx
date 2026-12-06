import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  CircleAlert,
  Clock3,
  IndianRupee,
  Shield,
  XCircle,
} from 'lucide-react';
import { approveUpiPaymentAction, rejectUpiPaymentAction } from '@/app/actions/payments';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { prisma } from '@/lib/db';
import { requireAdminPage } from '@/lib/guards';
import { formatEventDateTime } from '@/lib/format';
import { formatInr } from '@/lib/payments/upi';

export const metadata: Metadata = {
  title: 'UPI payments',
  robots: { index: false, follow: false },
};

// The review queue contains member PII and payment references.
export const dynamic = 'force-dynamic';

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

const ERRORS: Record<string, string> = {
  missing: 'That payment could not be found.',
  not_found: 'That payment no longer exists.',
  already_reviewed: 'That payment was already reviewed.',
  self_review: 'You cannot approve a payment submitted from your own account.',
  invalid_state: 'That payment failed an integrity check and was not approved.',
  rate_limited: 'Too many review actions. Wait a minute and try again.',
  reason: 'Add a short reason when rejecting a payment.',
};

export default async function AdminPaymentsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const admin = await requireAdminPage();

  const [pending, reviewed, approvedTotals] = await Promise.all([
    prisma.manualPayment.findMany({
      where: { status: 'PENDING' },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        plan: true,
        amountInr: true,
        durationDays: true,
        utr: true,
        payerNote: true,
        createdAt: true,
        user: { select: { id: true, email: true, name: true } },
      },
    }),
    prisma.manualPayment.findMany({
      where: { status: { in: ['APPROVED', 'REJECTED'] } },
      orderBy: { reviewedAt: 'desc' },
      take: 25,
      select: {
        id: true,
        plan: true,
        amountInr: true,
        utr: true,
        status: true,
        reviewedAt: true,
        rejectionReason: true,
        user: { select: { email: true } },
        reviewedBy: { select: { email: true } },
      },
    }),
    prisma.manualPayment.aggregate({
      where: { status: 'APPROVED' },
      _count: { _all: true },
      _sum: { amountInr: true },
    }),
  ]);

  const approved = first(params.approved) === '1';
  const rejected = first(params.rejected) === '1';
  const error = first(params.error);

  return (
    <div className="container-page py-10 sm:py-12">
      <Link
        href="/admin"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Admin
      </Link>

      <div className="mt-5">
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-primary">
          <Shield className="size-3.5" /> Admin
        </p>
        <h1 className="mt-2 text-3xl sm:text-4xl">UPI payments</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          Match each UTR against your bank or UPI app statement, then approve to add the membership
          time. Approving twice is impossible — the update only succeeds while the payment is still
          pending. You cannot approve your own payment, and every review action is rate-limited and
          written to the audit log.
        </p>
      </div>

      {approved ? <Notice tone="success">Payment approved. Premium time was added to the member.</Notice> : null}
      {rejected ? <Notice tone="danger">Payment rejected. The member can submit a corrected reference.</Notice> : null}
      {error ? <Notice tone="danger">{ERRORS[error] ?? 'That action could not be completed.'}</Notice> : null}

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <Stat icon={<Clock3 className="size-4" />} label="Waiting for review" value={String(pending.length)} />
        <Stat icon={<BadgeCheck className="size-4" />} label="Approved payments" value={String(approvedTotals._count._all)} />
        <Stat
          icon={<IndianRupee className="size-4" />}
          label="Approved value"
          value={formatInr(approvedTotals._sum.amountInr ?? 0)}
        />
      </div>

      <section className="mt-8" aria-labelledby="pending-heading">
        <h2 id="pending-heading" className="text-xl">
          Pending review
        </h2>
        <div className="mt-4 space-y-3">
          {pending.length ? (
            pending.map((payment) => {
              const isSelf = payment.user.id === admin.id;
              return (
              <div key={payment.id} className="rounded-2xl border bg-card p-4 shadow-soft sm:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                      {formatInr(payment.amountInr)}
                      <Badge variant="secondary" className="capitalize">
                        {payment.plan.toLowerCase()} · {payment.durationDays} days
                      </Badge>
                    </p>
                    <p className="mt-1 truncate text-sm text-muted-foreground">
                      {payment.user.name ? `${payment.user.name} · ` : ''}
                      {payment.user.email}
                    </p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Submitted {formatEventDateTime(payment.createdAt)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-secondary/60 px-3 py-2 text-left sm:text-right">
                    <p className="text-[10px] uppercase tracking-[0.08em] text-muted-foreground">UTR</p>
                    <p className="font-mono text-sm font-semibold">{payment.utr}</p>
                    {payment.payerNote ? (
                      <p className="mt-1 max-w-[18rem] text-[11px] text-muted-foreground">
                        “{payment.payerNote}”
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="mt-4 flex flex-col gap-3 border-t pt-4 lg:flex-row lg:items-end">
                  <form action={approveUpiPaymentAction} className="shrink-0">
                    <input type="hidden" name="paymentId" value={payment.id} />
                    <Button
                      type="submit"
                      size="sm"
                      className="w-full gap-1.5 lg:w-auto"
                      disabled={isSelf}
                      title={isSelf ? 'You cannot approve your own payment' : undefined}
                    >
                      <CheckCircle2 className="size-4" /> Approve &amp; activate
                    </Button>
                    {isSelf ? (
                      <p className="mt-1 max-w-[16rem] text-[11px] text-warning">
                        This payment belongs to your own account. A second admin must review it.
                      </p>
                    ) : null}
                  </form>

                  <form action={rejectUpiPaymentAction} className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-end">
                    <input type="hidden" name="paymentId" value={payment.id} />
                    <div className="flex-1">
                      <Label htmlFor={`reason-${payment.id}`} className="text-xs">
                        Reason if rejecting
                      </Label>
                      <Input
                        id={`reason-${payment.id}`}
                        name="reason"
                        required
                        minLength={3}
                        maxLength={300}
                        placeholder="e.g. UTR not found in bank statement"
                        className="mt-1"
                      />
                    </div>
                    <Button type="submit" variant="outline" size="sm" className="gap-1.5">
                      <XCircle className="size-4" /> Reject
                    </Button>
                  </form>
                </div>
              </div>
              );
            })
          ) : (
            <div className="rounded-2xl border border-dashed bg-card/50 px-4 py-10 text-center text-sm text-muted-foreground">
              Nothing waiting. New UPI submissions appear here automatically.
            </div>
          )}
        </div>
      </section>

      <section className="mt-10" aria-labelledby="reviewed-heading">
        <h2 id="reviewed-heading" className="text-xl">
          Recently reviewed
        </h2>
        <div className="mt-4 overflow-hidden rounded-2xl border bg-card shadow-soft">
          {reviewed.length ? (
            <div className="divide-y">
              {reviewed.map((payment) => (
                <div key={payment.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{payment.user.email}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatInr(payment.amountInr)} · <span className="font-mono">{payment.utr}</span>
                      {payment.reviewedAt ? ` · ${formatEventDateTime(payment.reviewedAt)}` : ''}
                      {payment.reviewedBy ? ` · by ${payment.reviewedBy.email}` : ''}
                    </p>
                    {payment.rejectionReason ? (
                      <p className="mt-0.5 text-xs text-danger">{payment.rejectionReason}</p>
                    ) : null}
                  </div>
                  <Badge variant={payment.status === 'APPROVED' ? 'success' : 'danger'}>
                    {payment.status === 'APPROVED' ? (
                      <BadgeCheck className="size-3" />
                    ) : (
                      <CircleAlert className="size-3" />
                    )}
                    {payment.status.toLowerCase()}
                  </Badge>
                </div>
              ))}
            </div>
          ) : (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">
              No payments reviewed yet.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-2xl border bg-card p-4 shadow-soft">
      <span className="flex size-8 items-center justify-center rounded-lg bg-primary-soft text-primary">
        {icon}
      </span>
      <p className="mt-3 text-2xl font-semibold">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

function Notice({ tone, children }: { tone: 'success' | 'danger'; children: React.ReactNode }) {
  const classes =
    tone === 'success'
      ? 'border-success/20 bg-success-soft/60 text-success'
      : 'border-danger/20 bg-danger-soft/60 text-danger';
  return <div className={`mt-4 rounded-xl border p-3 text-sm ${classes}`}>{children}</div>;
}
