-- Additive: one repeat of a repeating event changed on its own. Rows go with
-- their event (cascade) and stay with its owner through the composite key.
CREATE TABLE "CalendarEventChange" (
  "id" TEXT PRIMARY KEY, "eventId" TEXT NOT NULL, "userId" TEXT NOT NULL, "occurrence" TEXT NOT NULL,
  "title" TEXT NOT NULL, "notes" TEXT NOT NULL DEFAULT '', "allDay" BOOLEAN NOT NULL, "startDate" DATE NOT NULL, "lastDate" DATE NOT NULL,
  "startTime" TEXT, "endTime" TEXT, "startAt" TIMESTAMP(3), "endAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CalendarEventChange_occurrence_check" CHECK ("occurrence" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}(@([01][0-9]|2[0-3]):[0-5][0-9])?$'),
  CONSTRAINT "CalendarEventChange_title_check" CHECK (length(trim("title")) BETWEEN 1 AND 200),
  CONSTRAINT "CalendarEventChange_notes_check" CHECK (length("notes") <= 4000),
  CONSTRAINT "CalendarEventChange_range_check" CHECK ("lastDate" >= "startDate"),
  CONSTRAINT "CalendarEventChange_time_check" CHECK (
    ("allDay" AND "startTime" IS NULL AND "endTime" IS NULL AND "startAt" IS NULL AND "endAt" IS NULL) OR
    (NOT "allDay" AND "startTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND "endTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND "startAt" IS NOT NULL AND "endAt" IS NOT NULL AND "endAt" > "startAt")
  ),
  CONSTRAINT "CalendarEventChange_eventId_userId_fkey" FOREIGN KEY ("eventId", "userId") REFERENCES "CalendarEvent"("id", "userId") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "CalendarEventChange_eventId_occurrence_key" ON "CalendarEventChange"("eventId", "occurrence");
CREATE INDEX "CalendarEventChange_userId_idx" ON "CalendarEventChange"("userId");
