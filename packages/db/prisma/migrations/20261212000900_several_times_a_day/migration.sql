-- Additive: a repeat can come round several times a day (REC-02), such as
-- cleaning the litter box at 09:00 and 19:00. repeatTimes is empty for one
-- time (or none); otherwise it lists every time, earliest first, and
-- repeatTime is the first. Each time is its own occurrence.
ALTER TABLE "Task" ADD COLUMN "repeatTimes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Task" ADD CONSTRAINT "Task_repeatTimes_check" CHECK (
  cardinality("repeatTimes") = 0 OR (cardinality("repeatTimes") BETWEEN 2 AND 6 AND "repeatFrequency" IS NOT NULL AND NOT "repeatFlexible" AND "repeatTime" = "repeatTimes"[1])
);
