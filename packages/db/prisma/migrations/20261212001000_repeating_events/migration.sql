-- Additive: repeating calendar events. Existing events stay one-off
-- (repeatFrequency NULL); no data is changed.
ALTER TABLE "CalendarEvent"
  ADD COLUMN "repeatFrequency" TEXT,
  ADD COLUMN "repeatInterval" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "repeatWeekdays" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[],
  ADD COLUMN "repeatUntil" DATE,
  ADD COLUMN "repeatTimes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "repeatWeekStart" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "skippedOccurrences" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_repeat_check" CHECK (
  ("repeatFrequency" IS NULL AND "repeatInterval" = 1 AND cardinality("repeatWeekdays") = 0 AND "repeatUntil" IS NULL AND cardinality("repeatTimes") = 0 AND cardinality("skippedOccurrences") = 0) OR
  ("repeatFrequency" IN ('daily', 'weekly', 'monthly', 'yearly') AND "repeatInterval" BETWEEN 1 AND 99 AND "repeatWeekStart" IN (1, 7)
    AND "repeatWeekdays" <@ ARRAY[1, 2, 3, 4, 5, 6, 7] AND ("repeatUntil" IS NULL OR "repeatUntil" >= "startDate")
    AND cardinality("skippedOccurrences") <= 500
    AND (cardinality("repeatTimes") = 0 OR (cardinality("repeatTimes") BETWEEN 2 AND 6 AND NOT "allDay" AND "lastDate" = "startDate" AND "startTime" = "repeatTimes"[1])))
);
