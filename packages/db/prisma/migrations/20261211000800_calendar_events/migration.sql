-- Additive: local calendar events (CAL-02). No existing table changes.
-- startDate and lastDate are inclusive local days; timed events also keep
-- their local times and start/end instants.
CREATE TABLE "CalendarEvent" (
  "id" TEXT PRIMARY KEY, "userId" TEXT NOT NULL, "title" TEXT NOT NULL, "notes" TEXT NOT NULL DEFAULT '',
  "allDay" BOOLEAN NOT NULL, "startDate" DATE NOT NULL, "lastDate" DATE NOT NULL,
  "startTime" TEXT, "endTime" TEXT, "timezone" TEXT NOT NULL, "startAt" TIMESTAMP(3), "endAt" TIMESTAMP(3),
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CalendarEvent_title_check" CHECK (length(trim("title")) BETWEEN 1 AND 200),
  CONSTRAINT "CalendarEvent_notes_check" CHECK (length("notes") <= 4000),
  CONSTRAINT "CalendarEvent_timezone_check" CHECK (length("timezone") BETWEEN 1 AND 100),
  CONSTRAINT "CalendarEvent_range_check" CHECK ("lastDate" >= "startDate"),
  CONSTRAINT "CalendarEvent_time_check" CHECK (
    ("allDay" AND "startTime" IS NULL AND "endTime" IS NULL AND "startAt" IS NULL AND "endAt" IS NULL) OR
    (NOT "allDay" AND "startTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND "endTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND "startAt" IS NOT NULL AND "endAt" IS NOT NULL AND "endAt" > "startAt")
  ),
  CONSTRAINT "CalendarEvent_version_check" CHECK ("version" > 0),
  CONSTRAINT "CalendarEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "CalendarEvent_id_userId_key" ON "CalendarEvent"("id","userId");
CREATE INDEX "CalendarEvent_userId_startDate_idx" ON "CalendarEvent"("userId","startDate");
CREATE INDEX "CalendarEvent_userId_lastDate_idx" ON "CalendarEvent"("userId","lastDate");
