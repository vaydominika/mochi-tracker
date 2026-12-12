-- Additive: monthly and yearly events can repeat on a weekday of the month
-- ("the first Monday", "the last Friday"). Existing events keep 'date'.
ALTER TABLE "CalendarEvent" ADD COLUMN "repeatOn" TEXT NOT NULL DEFAULT 'date';
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_repeatOn_check" CHECK (
  "repeatOn" = 'date' OR ("repeatOn" IN ('weekday', 'last-weekday') AND "repeatFrequency" IN ('monthly', 'yearly'))
);
