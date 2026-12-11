import { z } from "zod";
import { canonicalTimezone } from "./preferences";

const localTime = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const localDate = z.iso.date().refine((value) => value >= "1900-01-01" && value <= "2100-12-31");
function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}
// The longest event Mochi keeps, and the widest range one calendar request reads
// (six weeks: a whole month grid).
export const eventLongestDays = 366;
export const calendarRangeDays = 42;
export const calendarEventLimit = 5000;

// A local calendar event (CAL-02). startDate and endDate are the first and last
// days it covers, both inclusive, in its own timezone. An all-day event has no
// times; a timed one starts at startTime on startDate and ends at endTime on endDate.
export const eventDraftSchema = z.object({
  title: z.string().trim().min(1).max(200), notes: z.string().trim().max(4000), allDay: z.boolean(),
  startDate: localDate, endDate: localDate, startTime: localTime.nullable(), endTime: localTime.nullable(),
  timezone: z.string().max(100).refine((value) => canonicalTimezone(value) !== null),
}).strict().superRefine((value, context) => {
  if (value.allDay && (value.startTime || value.endTime)) { context.addIssue({ code: "custom", message: "An all-day event has no start or end time." }); }
  if (!value.allDay && (!value.startTime || !value.endTime)) { context.addIssue({ code: "custom", message: "Choose when the event starts and ends." }); }
  if (value.endDate < value.startDate) { context.addIssue({ code: "custom", message: "The event must end on or after the day it starts." }); }
  else if (daysBetween(value.startDate, value.endDate) >= eventLongestDays) { context.addIssue({ code: "custom", message: "An event can last up to a year." }); }
  if (!value.allDay && value.startTime && value.endTime && value.endDate === value.startDate && value.endTime <= value.startTime) {
    context.addIssue({ code: "custom", message: "The event must end after it starts." });
  }
});
export type EventDraft = z.infer<typeof eventDraftSchema>;
export const eventSchema = z.object({
  id: z.uuid(), title: z.string(), notes: z.string(), allDay: z.boolean(), startDate: z.iso.date(), endDate: z.iso.date(),
  startTime: z.string().nullable(), endTime: z.string().nullable(), timezone: z.string(),
  startAt: z.iso.datetime().nullable(), endAt: z.iso.datetime().nullable(), version: z.number().int().positive(),
}).strict();
export type CalendarEventRecord = z.infer<typeof eventSchema>;
// A repeat that has not been made yet: shown on the calendar, but nothing to tick off.
export const plannedRepeatSchema = z.object({ taskId: z.uuid(), title: z.string(), date: z.iso.date(), time: z.string().nullable(), categoryColor: z.string().nullable() }).strict();
export type PlannedRepeat = z.infer<typeof plannedRepeatSchema>;
export const calendarDateSchema = localDate;
// Whether a calendar request reads a sensible range: forwards and at most six weeks.
export function validCalendarRange(from: string, to: string): boolean {
  return to >= from && daysBetween(from, to) < calendarRangeDays;
}
