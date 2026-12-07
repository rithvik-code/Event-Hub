-- Store UTRs in one canonical form so the unique index cannot be bypassed with
-- case variants, and reject values outside the validated format at the DB edge.

ALTER TABLE "ManualPayment"
  ADD CONSTRAINT "ManualPayment_utr_normalized"
  CHECK (
    "utr" = upper("utr")
    AND length("utr") BETWEEN 8 AND 30
    AND "utr" ~ '^[A-Z0-9]+$'
  );
