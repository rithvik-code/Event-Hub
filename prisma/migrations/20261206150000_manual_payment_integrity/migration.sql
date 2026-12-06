-- Database-level integrity for manual UPI payments.
--
-- The application already derives these values server-side, but a CHECK
-- constraint ensures a tampered or buggy write cannot persist a plan/duration
-- mismatch or a nonsensical amount.

ALTER TABLE "ManualPayment"
  ADD CONSTRAINT "ManualPayment_duration_matches_plan"
  CHECK (
    ("plan" = 'MONTHLY' AND "durationDays" = 30)
    OR ("plan" = 'YEARLY' AND "durationDays" = 365)
  );

ALTER TABLE "ManualPayment"
  ADD CONSTRAINT "ManualPayment_amount_positive"
  CHECK ("amountInr" > 0 AND "amountInr" <= 1000000);
