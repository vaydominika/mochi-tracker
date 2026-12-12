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
// Repeats of one event removed or changed one by one ("Just this one").
export const eventSkipLimit = 500;
export const eventChangeLimit = 500;
export const eventTimesLimit = 6;

// How an event comes round again. Weekdays use ISO numbers (1 is Monday) and
// are only for weekly events; empty means the start date's own weekday. until
// is the last day a repeat may start. times lists every start time of a timed
// one-day event that happens several times a day, earliest first, starting
// with the event's own start time; empty means once a day. on (monthly and
// yearly only) is "date" for the start date's day of the month, "weekday" for
// the same weekday and week of the month (the first Monday) and
// "last-weekday" for the last such weekday of the month.
export const eventRepeatSchema = z.object({
  frequency: z.enum(["daily", "weekly", "monthly", "yearly"]), interval: z.number().int().min(1).max(99),
  weekdays: z.array(z.number().int().min(1).max(7)).max(7), until: localDate.nullable(),
  times: z.array(localTime).max(eventTimesLimit).default([]),
  on: z.enum(["date", "weekday", "last-weekday"]).default("date"),
}).strict();
export type EventRepeat = z.infer<typeof eventRepeatSchema>;
function minutes(time: string) { return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)); }
function isoWeekday(date: string) { return new Date(`${date}T12:00:00Z`).getUTCDay() || 7; }
// The fewest days between two starts of a repeat (a little cautious for
// several weekdays every few weeks and for short months).
export function shortestRepeatGap(repeat: EventRepeat, startDate: string): number {
  if (repeat.frequency === "daily") { return repeat.interval; }
  if (repeat.frequency === "monthly") { return 28 * repeat.interval; }
  if (repeat.frequency === "yearly") { return 364 * repeat.interval; }
  const days = repeat.weekdays.length > 0 ? repeat.weekdays : [isoWeekday(startDate)];
  if (days.length === 1) { return 7 * repeat.interval; }
  return Math.min(...days.map((day, index) => index === 0 ? days[0]! + 7 - days.at(-1)! : day - days[index - 1]!));
}

// A local calendar event (CAL-02). startDate and endDate are the first and last
// days it covers, both inclusive, in its own timezone. An all-day event has no
// times; a timed one starts at startTime on startDate and ends at endTime on endDate.
export const eventDraftSchema = z.object({
  title: z.string().trim().min(1).max(200), notes: z.string().trim().max(4000), allDay: z.boolean(),
  startDate: localDate, endDate: localDate, startTime: localTime.nullable(), endTime: localTime.nullable(),
  timezone: z.string().max(100).refine((value) => canonicalTimezone(value) !== null),
  // Older clients send no repeat, which means a one-off event.
  repeat: eventRepeatSchema.nullable().default(null),
}).strict().superRefine((value, context) => {
  if (value.allDay && (value.startTime || value.endTime)) { context.addIssue({ code: "custom", message: "An all-day event has no start or end time." }); }
  if (!value.allDay && (!value.startTime || !value.endTime)) { context.addIssue({ code: "custom", message: "Choose when the event starts and ends." }); }
  if (value.endDate < value.startDate) { context.addIssue({ code: "custom", message: "The event must end on or after the day it starts." }); }
  else if (daysBetween(value.startDate, value.endDate) >= eventLongestDays) { context.addIssue({ code: "custom", message: "An event can last up to a year." }); }
  if (!value.allDay && value.startTime && value.endTime && value.endDate === value.startDate && value.endTime <= value.startTime) {
    context.addIssue({ code: "custom", message: "The event must end after it starts." });
  }
  const repeat = value.repeat;
  if (repeat) {
    if (repeat.weekdays.length > 0 && repeat.frequency !== "weekly") { context.addIssue({ code: "custom", message: "Weekdays are only for weekly events." }); }
    // Strictly ascending keeps one spelling per rule.
    if (repeat.weekdays.some((day, index) => index > 0 && day <= repeat.weekdays[index - 1]!)) { context.addIssue({ code: "custom", message: "List each weekday once, Monday first." }); }
    if (repeat.on !== "date") {
      const day = Number(value.startDate.slice(8, 10));
      const monthDays = new Date(Date.UTC(Number(value.startDate.slice(0, 4)), Number(value.startDate.slice(5, 7)), 0)).getUTCDate();
      if (repeat.frequency !== "monthly" && repeat.frequency !== "yearly") { context.addIssue({ code: "custom", message: "Only monthly and yearly events can repeat on a weekday of the month." }); }
      else if (repeat.on === "weekday" && day > 28) { context.addIssue({ code: "custom", message: "There is not always a fifth one. Choose the last one instead." }); }
      else if (repeat.on === "last-weekday" && day + 7 <= monthDays) { context.addIssue({ code: "custom", message: "The first day is not the last one of its weekday that month." }); }
    }
    if (repeat.until && repeat.until < value.startDate) { context.addIssue({ code: "custom", message: "The repeat must end on or after the first day." }); }
    const span = daysBetween(value.startDate, value.endDate);
    const length = value.allDay || !value.startTime || !value.endTime ? (span + 1) * 1440 : span * 1440 + minutes(value.endTime) - minutes(value.startTime);
    if (length > shortestRepeatGap(repeat, value.startDate) * 1440) { context.addIssue({ code: "custom", message: "A repeating event must end before it comes round again." }); }
    if (repeat.times.length > 0) {
      if (value.allDay || span > 0 || !value.startTime) { context.addIssue({ code: "custom", message: "Only a timed event within one day can happen several times a day." }); }
      else if (repeat.times.length < 2) { context.addIssue({ code: "custom", message: "Add a second time, or keep just the one." }); }
      else if (repeat.times[0] !== value.startTime) { context.addIssue({ code: "custom", message: "The first time must be the event’s start time." }); }
      else if (repeat.times.some((time, index) => index > 0 && time <= repeat.times[index - 1]!)) { context.addIssue({ code: "custom", message: "Each time can be used once. Put them in order, earliest first." }); }
      else if (repeat.times.some((time, index) => index > 0 && minutes(time) - minutes(repeat.times[index - 1]!) < length)) { context.addIssue({ code: "custom", message: "Each time must end before the next one starts." }); }
    }
  }
});
export type EventDraft = z.infer<typeof eventDraftSchema>;
export const eventSchema = z.object({
  id: z.uuid(), title: z.string(), notes: z.string(), allDay: z.boolean(), startDate: z.iso.date(), endDate: z.iso.date(),
  startTime: z.string().nullable(), endTime: z.string().nullable(), timezone: z.string(),
  startAt: z.iso.datetime().nullable(), endAt: z.iso.datetime().nullable(), version: z.number().int().positive(),
  // For a repeating event: its rule and first days and times, which the editor
  // changes. The fields above then describe one repeat, named by occurrence
  // (its start date, plus "@HH:MM" for several times a day).
  repeat: eventRepeatSchema.extend({ startDate: z.iso.date(), endDate: z.iso.date(), startTime: z.string().nullable(), endTime: z.string().nullable() }).nullable(),
  occurrence: z.string().nullable(),
  // Whether this repeat was changed on its own ("Just this one").
  changed: z.boolean(),
}).strict();
export type CalendarEventRecord = z.infer<typeof eventSchema>;
// A repeat that has not been made yet: shown on the calendar, but nothing to tick off.
export const plannedRepeatSchema = z.object({ taskId: z.uuid(), title: z.string(), date: z.iso.date(), time: z.string().nullable(), categoryColor: z.string().nullable() }).strict();
export type PlannedRepeat = z.infer<typeof plannedRepeatSchema>;
export const calendarDateSchema = localDate;
export const eventOccurrenceSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}(?:@(?:[01]\d|2[0-3]):[0-5]\d)?$/);
// Whether a calendar request reads a sensible range: forwards and at most six weeks.
export function validCalendarRange(from: string, to: string): boolean {
  return to >= from && daysBetween(from, to) < calendarRangeDays;
}
