-- "mergedIntoId", "availability/startAt" and "lastVerifiedAt" indexes were
-- created by 20261208120000_event_intelligence. Cheapest-first browse sorting
-- still needed an index of its own.
CREATE INDEX "Event_priceMin_idx" ON "Event"("priceMin");
