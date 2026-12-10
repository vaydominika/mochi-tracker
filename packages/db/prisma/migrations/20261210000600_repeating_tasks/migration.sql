-- Additive: a task can repeat. The rule lives on the task; every repeat is its
-- own occurrence with a stable nominal key, so history is never overwritten.
ALTER TABLE "Task"
  ADD COLUMN "repeatFrequency" TEXT,
  ADD COLUMN "repeatInterval" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "repeatWeekdays" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[],
  ADD COLUMN "repeatFlexible" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "repeatStart" DATE,
  ADD COLUMN "repeatUntil" DATE,
  ADD COLUMN "repeatTime" TEXT,
  ADD COLUMN "repeatTimezone" TEXT,
  ADD COLUMN "repeatWeekStart" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "repeatMissed" TEXT NOT NULL DEFAULT 'keep',
  ADD COLUMN "repeatThrough" DATE;
ALTER TABLE "Task" ADD CONSTRAINT "Task_repeat_check" CHECK (
  ("repeatFrequency" IS NULL AND "repeatStart" IS NULL AND "repeatTimezone" IS NULL AND "repeatTime" IS NULL AND "repeatUntil" IS NULL AND "repeatThrough" IS NULL) OR
  ("repeatFrequency" IN ('daily','weekly','monthly','yearly') AND "repeatStart" IS NOT NULL AND "repeatTimezone" IS NOT NULL
    AND length("repeatTimezone") BETWEEN 1 AND 100 AND "repeatInterval" BETWEEN 1 AND 99 AND "repeatWeekStart" BETWEEN 1 AND 7
    AND "repeatMissed" IN ('keep','skip') AND ("repeatUntil" IS NULL OR "repeatUntil" >= "repeatStart")
    AND ("repeatTime" IS NULL OR "repeatTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'))
);
-- windowStart is set for repeats: equal to dueDate for a fixed day, the first
-- day of the week or month for "any time this week/month".
ALTER TABLE "TaskOccurrence" ADD COLUMN "windowStart" DATE;
ALTER TABLE "TaskOccurrence" DROP CONSTRAINT "TaskOccurrence_status_check";
ALTER TABLE "TaskOccurrence" ADD CONSTRAINT "TaskOccurrence_status_check" CHECK (
  ("status" IN ('pending','skipped') AND "completedAt" IS NULL) OR ("status"='completed' AND "completedAt" IS NOT NULL)
);
ALTER TABLE "TaskOccurrence" ADD CONSTRAINT "TaskOccurrence_window_check" CHECK (
  "windowStart" IS NULL OR ("dueDate" IS NOT NULL AND "windowStart" <= "dueDate")
);
