import { z } from "zod";
import { canonicalTimezone } from "./preferences";
import { progressSchema } from "./progress";
import { calendarDateSchema, eventDraftSchema, eventOccurrenceSchema, eventSchema, plannedRepeatSchema, calendarEventLimit } from "./calendar";

export const categoryColors = ["matcha", "sakura", "taro", "sesame"] as const;
export const categoryIcons = ["home", "paw", "heart", "book", "work", "leaf"] as const;
export const categoryDraftSchema = z.object({ name: z.string().trim().min(1).max(60), color: z.enum(categoryColors), icon: z.enum(categoryIcons) }).strict();
export const categorySchema = categoryDraftSchema.extend({ id: z.uuid(), version: z.number().int().positive() });
export const repeatFrequencies = ["daily", "weekly", "monthly", "yearly"] as const;
export type RepeatFrequency = (typeof repeatFrequencies)[number];
// Weekdays use ISO numbers: 1 is Monday and 7 is Sunday.
export const repeatRuleSchema = z.object({
  frequency: z.enum(repeatFrequencies), interval: z.number().int().min(1).max(99),
  weekdays: z.array(z.number().int().min(1).max(7)).max(7), flexible: z.boolean(),
  until: z.iso.date().nullable(), missed: z.enum(["keep", "skip"]),
  // Several times a day (REC-02): empty for one time or none, else every time,
  // earliest first, starting with the task's due time. Older clients send none.
  times: z.array(z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)).max(6).default([]),
}).strict();
export type RepeatRule = z.infer<typeof repeatRuleSchema>;
export const repeatTimesLimit = 6;
export const taskDraftSchema = z.object({
  title: z.string().trim().min(1).max(200), notes: z.string().trim().max(4000), priority: z.enum(["low", "normal", "high"]),
  categoryId: z.uuid().nullable(), dueDate: z.iso.date().nullable(), dueTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).nullable(),
  timezone: z.string().max(100).refine((value) => canonicalTimezone(value) !== null).nullable(),
  // Older clients send no repeat, which means a one-off task.
  repeat: repeatRuleSchema.nullable().default(null),
}).strict().superRefine((value, context) => {
  if ((!value.dueDate && (value.dueTime || value.timezone)) || (value.dueDate && !value.timezone)) {
    context.addIssue({ code: "custom", message: "A due date needs a timezone; a due time needs a date." });
  }
  if (value.dueDate && (value.dueDate < "1900-01-01" || value.dueDate > "2100-12-31")) {
    context.addIssue({ code: "custom", message: "Choose a due date between 1900 and 2100." });
  }
  const repeat = value.repeat;
  if (repeat) {
    if (!value.dueDate) { context.addIssue({ code: "custom", message: "A repeating task needs a start date." }); }
    if (repeat.flexible && (repeat.frequency === "daily" || repeat.frequency === "yearly")) { context.addIssue({ code: "custom", message: "Only weekly and monthly tasks can be done any time in their period." }); }
    if (repeat.flexible && value.dueTime) { context.addIssue({ code: "custom", message: "An any-time-this-week or month task has no time." }); }
    if (repeat.weekdays.length > 0 && (repeat.frequency !== "weekly" || repeat.flexible)) { context.addIssue({ code: "custom", message: "Weekdays are only for tasks on chosen days of the week." }); }
    // Strictly ascending keeps one spelling per rule, so retries compare equal.
    if (repeat.weekdays.some((day, index) => index > 0 && day <= repeat.weekdays[index - 1]!)) { context.addIssue({ code: "custom", message: "List each weekday once, Monday first." }); }
    if (repeat.times.length > 0) {
      if (repeat.flexible) { context.addIssue({ code: "custom", message: "An any-time-this-week or month task has no times." }); }
      else if (repeat.times.length < 2) { context.addIssue({ code: "custom", message: "Add a second time, or keep just the one." }); }
      else if (repeat.times[0] !== value.dueTime) { context.addIssue({ code: "custom", message: "The first time must be the task’s time." }); }
      else if (repeat.times.some((time, index) => index > 0 && time <= repeat.times[index - 1]!)) { context.addIssue({ code: "custom", message: "Each time can be used once. Put them in order, earliest first." }); }
    }
    if (repeat.until && (!value.dueDate || repeat.until < value.dueDate || repeat.until > "2100-12-31")) { context.addIssue({ code: "custom", message: "The end date must be on or after the start date." }); }
  }
});
export type TaskDraft = z.infer<typeof taskDraftSchema>;
export type CategoryDraft = z.infer<typeof categoryDraftSchema>;
export type TaskCategory = z.infer<typeof categorySchema>;
export const taskStatuses = ["pending", "completed"] as const;
export const occurrenceStatuses = ["pending", "completed", "skipped"] as const;
export type TaskStatus = (typeof taskStatuses)[number];
export const taskSchema = z.object({
  id: z.uuid(), title: z.string(), notes: z.string(), priority: z.enum(["low", "normal", "high"]),
  category: categorySchema.nullable(), version: z.number().int().positive(), archivedAt: z.iso.datetime().nullable(), createdAt: z.iso.datetime(),
  // The rule plus its start date; null for a one-off task.
  repeat: repeatRuleSchema.extend({ start: z.iso.date() }).nullable(),
  // A repeating task shows one occurrence: the oldest still waiting, else the
  // one for today or this period, else the next one coming up.
  occurrence: z.object({ id: z.uuid(), windowStart: z.iso.date().nullable(), dueDate: z.iso.date().nullable(), dueTime: z.string().nullable(), timezone: z.string().nullable(), dueAt: z.iso.datetime().nullable(), status: z.enum(occurrenceStatuses), completedAt: z.iso.datetime().nullable() }).strict(),
}).strict();
export type TaskRecord = z.infer<typeof taskSchema>;
export const taskQuerySchema = z.object({
  search: z.string().trim().max(100), archived: z.boolean(), category: z.union([z.literal("all"), z.literal("none"), z.uuid()]),
  priority: z.enum(["all", "low", "normal", "high"]), schedule: z.enum(["all", "dated", "undated"]), status: z.enum(["all", ...taskStatuses]),
  sort: z.enum(["soonest", "newest", "oldest", "priority", "title", "category", "changed"]), page: z.number().int().min(0).max(1000),
}).strict();
export type TaskQuery = z.infer<typeof taskQuerySchema>;
export const myDayLimit = 100;
// Routines: repeating tasks with what comes next and how recent ones went.
// History is newest first: done, skipped, or still waiting after its day.
export const routineLimit = 500;
export const routineHistoryLength = 10;
export const routineSchema = z.object({
  task: taskSchema, next: z.array(z.iso.date()).max(3),
  history: z.array(z.object({ date: z.iso.date(), status: z.enum(["completed", "skipped", "waiting"]) }).strict()).max(routineHistoryLength),
  lastDone: z.iso.datetime().nullable(), doneLast30: z.number().int().nonnegative(),
}).strict();
export type Routine = z.infer<typeof routineSchema>;
// "Coming up" on My Day: how far ahead it looks and how many rows it shows.
export const upcomingDays = 6;
export const upcomingLimit = 5;
const identity = { id: z.uuid(), version: z.number().int().positive() };
export const taskCommandSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("list-tasks"), query: taskQuerySchema }).strict(),
  z.object({ kind: z.literal("get-task"), id: z.uuid() }).strict(),
  z.object({ kind: z.literal("create-task"), commandId: z.uuid(), draft: taskDraftSchema }).strict(),
  z.object({ kind: z.literal("update-task"), ...identity, draft: taskDraftSchema }).strict(),
  z.object({ kind: z.literal("archive-task"), ...identity, archived: z.boolean() }).strict(),
  // Completion is occurrence state, not part of the task definition, so it is
  // idempotent by target state and neither needs nor changes the task version.
  // A repeating task must name the occurrence, so a retry never ticks off the next one.
  z.object({ kind: z.literal("complete-task"), id: z.uuid(), occurrenceId: z.uuid().optional(), completed: z.boolean() }).strict(),
  // Skipping lets one repeat go without doing it; complete-task with completed false undoes it.
  z.object({ kind: z.literal("skip-task"), id: z.uuid(), occurrenceId: z.uuid() }).strict(),
  z.object({ kind: z.literal("delete-task"), ...identity }).strict(),
  // My Day is computed from the saved timezone on the server, never from a client clock.
  z.object({ kind: z.literal("my-day") }).strict(),
  // Moving a task keeps its local time and timezone and changes only the date.
  z.object({ kind: z.literal("reschedule-task"), ...identity, dueDate: z.iso.date().refine((value) => value >= "1900-01-01" && value <= "2100-12-31") }).strict(),
  z.object({ kind: z.literal("list-categories") }).strict(),
  z.object({ kind: z.literal("create-category"), commandId: z.uuid(), draft: categoryDraftSchema }).strict(),
  z.object({ kind: z.literal("update-category"), ...identity, draft: categoryDraftSchema }).strict(),
  // The calendar reads tasks and events for a range of local days (at most six weeks).
  z.object({ kind: z.literal("calendar"), from: calendarDateSchema, to: calendarDateSchema }).strict(),
  z.object({ kind: z.literal("create-event"), commandId: z.uuid(), draft: eventDraftSchema }).strict(),
  z.object({ kind: z.literal("update-event"), ...identity, draft: eventDraftSchema }).strict(),
  z.object({ kind: z.literal("delete-event"), ...identity }).strict(),
  // Removes one repeat of a repeating event, leaving the rest.
  z.object({ kind: z.literal("skip-event"), ...identity, occurrence: eventOccurrenceSchema }).strict(),
  // Changes one repeat of a repeating event on its own; the draft has no repeat.
  z.object({ kind: z.literal("update-event-occurrence"), ...identity, occurrence: eventOccurrenceSchema, draft: eventDraftSchema }).strict(),
  // Every active repeating task, with its next dates and recent history.
  z.object({ kind: z.literal("list-routines") }).strict(),
]);
export type TaskCommand = z.infer<typeof taskCommandSchema>;
export const taskResultSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("tasks"), tasks: z.array(taskSchema).max(30), total: z.number().int().nonnegative(), page: z.number().int(), pageSize: z.literal(30) }).strict(),
  // Completing or undoing a task also reports the points total, so a level up can be cheered.
  z.object({ kind: z.literal("task"), task: taskSchema, progress: progressSchema.optional() }).strict(),
  z.object({ kind: z.literal("categories"), categories: z.array(categorySchema).max(200) }).strict(),
  z.object({ kind: z.literal("category"), category: categorySchema }).strict(),
  z.object({ kind: z.literal("deleted") }).strict(),
  // flexible holds weekly/monthly repeats that can be done any day of the current period.
  // upcoming holds a peek at the next six days: one row per task, daily repeats left out.
  z.object({ kind: z.literal("my-day"), date: z.iso.date(), timezone: z.string(), today: z.array(taskSchema).max(myDayLimit), overdue: z.array(taskSchema).max(myDayLimit), overdueTotal: z.number().int().nonnegative(), flexible: z.array(taskSchema).max(myDayLimit),
    upcoming: z.array(taskSchema).max(upcomingLimit), upcomingTotal: z.number().int().nonnegative(), upcomingEvents: z.array(eventSchema).max(upcomingLimit),
    progress: progressSchema }).strict(),
  // tasks are the occurrences in the range (done ones too); planned are repeats not made yet.
  z.object({ kind: z.literal("calendar"), from: z.iso.date(), to: z.iso.date(), timezone: z.string(), events: z.array(eventSchema).max(calendarEventLimit),
    tasks: z.array(taskSchema).max(2000), planned: z.array(plannedRepeatSchema).max(5000) }).strict(),
  z.object({ kind: z.literal("event"), event: eventSchema }).strict(),
  z.object({ kind: z.literal("routines"), date: z.iso.date(), routines: z.array(routineSchema).max(routineLimit) }).strict(),
]);
export type TaskResult = z.infer<typeof taskResultSchema>;
export type MyDay = Extract<TaskResult, { kind: "my-day" }>;
export type CalendarView = Extract<TaskResult, { kind: "calendar" }>;
export class TaskActionError extends Error {
  constructor(message: string, public readonly code: string) { super(message); }
}
export const defaultTaskQuery: TaskQuery = { search: "", archived: false, category: "all", priority: "all", schedule: "all", status: "all", sort: "soonest", page: 0 };
