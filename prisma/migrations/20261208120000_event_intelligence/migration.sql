-- Event intelligence engine: canonical fields, provenance, change log,
-- duplicate review queue, and interaction signals.

CREATE TYPE "EventAvailability" AS ENUM ('UNKNOWN', 'AVAILABLE', 'SOLD_OUT', 'WAITLIST', 'CANCELLED', 'POSTPONED', 'ENDED');
CREATE TYPE "DuplicateStatus" AS ENUM ('PENDING', 'MERGED', 'REJECTED');
CREATE TYPE "InteractionType" AS ENUM ('VIEW', 'CLICK', 'SAVE', 'RSVP', 'SHARE');
CREATE TYPE "EventChangeType" AS ENUM ('UPDATED', 'VERIFIED', 'TIME_CHANGED', 'VENUE_CHANGED', 'PRICE_CHANGED', 'SOLD_OUT', 'CANCELLED', 'POSTPONED', 'EXPIRED');

ALTER TABLE "Event"
  ADD COLUMN "organiser" TEXT,
  ADD COLUMN "subcategory" TEXT,
  ADD COLUMN "priceMin" INTEGER,
  ADD COLUMN "priceMax" INTEGER,
  ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'INR',
  ADD COLUMN "bookingUrl" TEXT,
  ADD COLUMN "ageRestriction" TEXT,
  ADD COLUMN "availability" "EventAvailability" NOT NULL DEFAULT 'UNKNOWN',
  ADD COLUMN "lastVerifiedAt" TIMESTAMP(3),
  ADD COLUMN "lastSeenAt" TIMESTAMP(3),
  ADD COLUMN "mergedIntoId" TEXT;

CREATE INDEX "Event_endAt_idx" ON "Event"("endAt");
CREATE INDEX "Event_availability_startAt_idx" ON "Event"("availability", "startAt");
CREATE INDEX "Event_mergedIntoId_idx" ON "Event"("mergedIntoId");
CREATE INDEX "Event_lastVerifiedAt_idx" ON "Event"("lastVerifiedAt");

ALTER TABLE "Event"
  ADD CONSTRAINT "Event_mergedIntoId_fkey"
  FOREIGN KEY ("mergedIntoId") REFERENCES "Event"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "EventSourceLink" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "sourceId" TEXT NOT NULL,
  "sourceEventId" TEXT NOT NULL,
  "sourceUrl" TEXT,
  "sourceTitle" TEXT,
  "isPrimary" BOOLEAN NOT NULL DEFAULT false,
  "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastVerifiedAt" TIMESTAMP(3),

  CONSTRAINT "EventSourceLink_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "EventSourceLink_sourceId_sourceEventId_key" ON "EventSourceLink"("sourceId", "sourceEventId");
CREATE INDEX "EventSourceLink_eventId_idx" ON "EventSourceLink"("eventId");
CREATE INDEX "EventSourceLink_lastSeenAt_idx" ON "EventSourceLink"("lastSeenAt");

ALTER TABLE "EventSourceLink"
  ADD CONSTRAINT "EventSourceLink_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EventSourceLink"
  ADD CONSTRAINT "EventSourceLink_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "EventSource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "EventChange" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "type" "EventChangeType" NOT NULL,
  "field" TEXT,
  "oldValue" JSONB,
  "newValue" JSONB,
  "sourceId" TEXT,
  "note" TEXT,
  "detectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "EventChange_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "EventChange_eventId_detectedAt_idx" ON "EventChange"("eventId", "detectedAt");
CREATE INDEX "EventChange_type_detectedAt_idx" ON "EventChange"("type", "detectedAt");

ALTER TABLE "EventChange"
  ADD CONSTRAINT "EventChange_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "DuplicateCandidate" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "candidateId" TEXT NOT NULL,
  "confidence" DOUBLE PRECISION NOT NULL,
  "status" "DuplicateStatus" NOT NULL DEFAULT 'PENDING',
  "reasons" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewedAt" TIMESTAMP(3),

  CONSTRAINT "DuplicateCandidate_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DuplicateCandidate_eventId_candidateId_key" ON "DuplicateCandidate"("eventId", "candidateId");
CREATE INDEX "DuplicateCandidate_status_confidence_idx" ON "DuplicateCandidate"("status", "confidence");
CREATE INDEX "DuplicateCandidate_candidateId_idx" ON "DuplicateCandidate"("candidateId");

CREATE TABLE "EventInteraction" (
  "id" TEXT NOT NULL,
  "userId" TEXT,
  "eventId" TEXT NOT NULL,
  "type" "InteractionType" NOT NULL,
  "weight" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "EventInteraction_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "EventInteraction_userId_eventId_type_key" ON "EventInteraction"("userId", "eventId", "type");
CREATE INDEX "EventInteraction_eventId_type_idx" ON "EventInteraction"("eventId", "type");
CREATE INDEX "EventInteraction_userId_createdAt_idx" ON "EventInteraction"("userId", "createdAt");
CREATE INDEX "EventInteraction_createdAt_idx" ON "EventInteraction"("createdAt");

ALTER TABLE "EventInteraction"
  ADD CONSTRAINT "EventInteraction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EventInteraction"
  ADD CONSTRAINT "EventInteraction_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill provenance for events imported before source links existed.
INSERT INTO "EventSourceLink" ("id", "eventId", "sourceId", "sourceEventId", "sourceUrl", "sourceTitle", "isPrimary", "firstSeenAt", "lastSeenAt", "lastVerifiedAt")
SELECT
  'link_' || md5(e."id" || ':' || e."sourceId" || ':' || e."externalId"),
  e."id",
  e."sourceId",
  e."externalId",
  e."sourceUrl",
  e."title",
  true,
  COALESCE(e."ingestedAt", e."createdAt"),
  COALESCE(e."ingestedAt", e."updatedAt"),
  COALESCE(e."ingestedAt", e."updatedAt")
FROM "Event" e
WHERE e."sourceId" IS NOT NULL AND e."externalId" IS NOT NULL
ON CONFLICT ("sourceId", "sourceEventId") DO NOTHING;

UPDATE "Event"
SET "lastSeenAt" = COALESCE("ingestedAt", "updatedAt"),
    "lastVerifiedAt" = COALESCE("ingestedAt", "updatedAt"),
    "availability" = CASE
      WHEN "endAt" < CURRENT_TIMESTAMP THEN 'ENDED'::"EventAvailability"
      WHEN "isPublished" THEN 'AVAILABLE'::"EventAvailability"
      ELSE 'UNKNOWN'::"EventAvailability"
    END;
