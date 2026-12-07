/* eslint-disable @next/next/no-img-element */
import { CheckCircle2, IndianRupee, QrCode, ShieldCheck, Smartphone } from 'lucide-react';
import { submitUpiPaymentAction } from '@/app/actions/payments';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { UpiPlan, UpiPlanId } from '@/lib/payments/upi';

export function UpiPaymentPanel({
  plans,
  qrByPlan,
  staticQrPath,
  upiId,
  payeeName,
  isPremium,
}: {
  plans: UpiPlan[];
  qrByPlan: Record<UpiPlanId, string | null>;
  staticQrPath: string | null;
  upiId: string | null;
  payeeName: string | null;
  isPremium: boolean;
}) {
  const qrFor = (plan: UpiPlan) => qrByPlan[plan.id] ?? staticQrPath;

  return (
    <section
      id="upi"
      aria-labelledby="upi-heading"
      className="mt-8 scroll-mt-24 rounded-2xl border-2 border-primary/30 bg-card p-5 shadow-soft sm:p-6"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-primary">
            <Smartphone className="size-3.5" /> Pay with UPI
          </p>
          <h2 id="upi-heading" className="mt-1.5 text-xl">
            GPay, PhonePe, Paytm — pay in rupees
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            Scan the QR with any UPI app, pay the exact amount, then submit the 12-digit UPI
            reference (UTR). Your payment goes straight to the organiser&apos;s account — no card
            needed. Access is switched on as soon as the payment is verified.
          </p>
        </div>
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
          <QrCode className="size-5" />
        </span>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        {plans.map((plan) => {
          const qr = qrFor(plan);
          return (
            <div key={plan.id} className="rounded-2xl border bg-secondary/20 p-4 sm:p-5">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-base font-semibold">{plan.label} membership</h3>
                <p className="flex items-center text-lg font-semibold">
                  <IndianRupee className="size-4" />
                  {plan.amountInr}
                </p>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {plan.durationDays} days of Premium access · pay once, renew when you like
              </p>

              <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center">
                {qr ? (
                  <img
                    src={qr}
                    alt={`UPI QR code to pay ₹${plan.amountInr} for ${plan.label} membership`}
                    width={132}
                    height={132}
                    className="size-[132px] shrink-0 rounded-xl border bg-white p-1.5"
                  />
                ) : (
                  <div className="flex size-[132px] shrink-0 flex-col items-center justify-center rounded-xl border border-dashed text-center text-[11px] text-muted-foreground">
                    <QrCode className="mb-1 size-5" />
                    QR not configured
                  </div>
                )}
                <div className="min-w-0 space-y-2 text-xs leading-5 text-muted-foreground">
                  {payeeName ? (
                    <p>
                      Payee: <span className="font-medium text-foreground">{payeeName}</span>
                    </p>
                  ) : null}
                  {upiId ? (
                    <p>
                      UPI ID:{' '}
                      <code className="break-all rounded bg-background px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                        {upiId}
                      </code>
                    </p>
                  ) : null}
                  <p>1. Scan or enter the UPI ID.</p>
                  <p>2. Pay exactly ₹{plan.amountInr}.</p>
                  <p>3. Copy the UTR from the payment receipt and submit it here.</p>
                </div>
              </div>

              <form action={submitUpiPaymentAction} className="mt-4 space-y-3">
                <input type="hidden" name="plan" value={plan.id} />
                <div>
                  <Label htmlFor={`utr-${plan.id}`} className="text-xs">
                    UPI reference (UTR)
                  </Label>
                  <Input
                    id={`utr-${plan.id}`}
                    name="utr"
                    required
                    minLength={8}
                    maxLength={30}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="e.g. 416382917305"
                    className="mt-1 font-mono uppercase tracking-wide"
                  />
                </div>
                <div>
                  <Label htmlFor={`note-${plan.id}`} className="text-xs">
                    Note for the organiser <span className="font-normal">(optional)</span>
                  </Label>
                  <Input
                    id={`note-${plan.id}`}
                    name="payerNote"
                    maxLength={200}
                    autoComplete="off"
                    placeholder="Your name or GPay note"
                    className="mt-1"
                  />
                </div>
                <Button type="submit" className="w-full gap-2">
                  <CheckCircle2 className="size-4" />
                  {isPremium ? `Renew ${plan.label.toLowerCase()} membership` : `Submit ${plan.label.toLowerCase()} payment`}
                </Button>
              </form>
            </div>
          );
        })}
      </div>

      <p className="mt-4 flex items-start gap-1.5 text-xs leading-5 text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-primary" />
        Payments are verified manually against the bank/UPI statement. Submitting a false reference
        does not unlock anything and may be reported. Premium time is added only after approval.
      </p>
    </section>
  );
}
