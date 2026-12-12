import "server-only";
import { createHash } from "node:crypto";
import { getDatabase, type Prisma } from "@mochi/db";
import { Temporal } from "@js-temporal/polyfill";
import { pointsForPriority, type Progress, calendarEventLimit, eventChangeLimit, eventSkipLimit, routineHistoryLength, routineLimit, type Routine, canonicalTimezone, myDayLimit, upcomingDays, upcomingLimit, validCalendarRange, type PlannedRepeat, taskResultSchema, type RepeatFrequency, type TaskCommand, type TaskDraft, type TaskQuery, type TaskRecord, type TaskResult } from "@mochi/api-contracts";
import { taskDue } from "./task-due";
import { compareSoonest } from "./task-order";
import { plannedSlots, slotDueAt, slotsBetween, type RepeatPlan } from "./recurrence";
import { executeHelperCommand, isHelperCommand } from "./helpers";
import { sendTestPush } from "./push-test";
import { compareEvents, eventColumns, eventInstances, eventSelect, eventsBetween, isOccurrence, publicEvent, sameEventSchedule } from "./calendar";

import { TaskProblem } from "./task-problem";
export { TaskProblem };
const categorySelect = { id: true, name: true, color: true, icon: true, version: true } as const;
const ruleFields = { repeatFrequency: true, repeatInterval: true, repeatWeekdays: true, repeatFlexible: true, repeatStart: true, repeatUntil: true,
  repeatTime: true, repeatTimes: true, repeatTimezone: true, repeatWeekStart: true, repeatMissed: true, repeatThrough: true } as const;
const stepFields = { select: { id: true, title: true, done: true } as const, orderBy: [{ position: "asc" as const }, { id: "asc" as const }] };
const taskFields = { id: true, title: true, notes: true, priority: true, version: true, archivedAt: true, createdAt: true, reminders: true, category: { select: categorySelect }, steps: stepFields, ...ruleFields } as const;
const occurrenceFields = { id: true, nominalKey: true, windowStart: true, dueDate: true, dueTime: true, timezone: true, dueAt: true, status: true, completedAt: true } as const;
// Enough occurrences to choose the one a task shows: the one-off, every pending
// repeat (oldest first) and anything open from shortly before today onwards.
function taskSelect() {
  const recent = new Date(Date.now() - 2 * 86400000);
  const where: Prisma.TaskOccurrenceWhereInput = { OR: [{ nominalKey: "once" }, { status: "pending" }, { dueDate: { gte: recent } }] };
  const orderBy: Prisma.TaskOccurrenceOrderByWithRelationInput[] = [{ dueDate: "asc" }, { dueAt: "asc" }, { nominalKey: "asc" }];
  return { ...taskFields, occurrences: { where, orderBy, take: 64, select: occurrenceFields } };
}
type TaskFields = Prisma.TaskGetPayload<{ select: typeof taskFields }>;
type RuleFields = Prisma.TaskGetPayload<{ select: typeof ruleFields & { id: true } }>;
type Occurrence = Prisma.TaskOccurrenceGetPayload<{ select: typeof occurrenceFields }>;
type SelectedTask = TaskFields & { occurrences: Occurrence[] };
type Tx = Prisma.TransactionClient;

function dateOnly(value: Date | null): string | null { return value?.toISOString().slice(0, 10) ?? null; }
function asDate(value: string): Date { return new Date(`${value}T00:00:00Z`); }
function localToday(timezone: string): string { return Temporal.Now.plainDateISO(canonicalTimezone(timezone) ?? "UTC").toString(); }
const flexibleKeys: Prisma.TaskOccurrenceWhereInput = { OR: [{ nominalKey: { startsWith: "w:" } }, { nominalKey: { startsWith: "m:" } }] };

function publicTask(task: TaskFields, occurrence: Occurrence): TaskRecord {
  return { id: task.id, title: task.title, notes: task.notes, priority: task.priority as TaskRecord["priority"], category: task.category as TaskRecord["category"], version: task.version,
    archivedAt: task.archivedAt?.toISOString() ?? null, createdAt: task.createdAt.toISOString(),
    repeat: task.repeatFrequency ? { frequency: task.repeatFrequency as RepeatFrequency, interval: task.repeatInterval, weekdays: task.repeatWeekdays, flexible: task.repeatFlexible,
      until: dateOnly(task.repeatUntil), missed: task.repeatMissed as "keep" | "skip", times: task.repeatTimes, start: dateOnly(task.repeatStart)! } : null,
    steps: task.steps, reminders: task.reminders,
    occurrence: { id: occurrence.id, windowStart: dateOnly(occurrence.windowStart), dueDate: dateOnly(occurrence.dueDate), dueTime: occurrence.dueTime, timezone: occurrence.timezone,
      dueAt: occurrence.dueAt?.toISOString() ?? null, status: occurrence.status as TaskRecord["occurrence"]["status"], completedAt: occurrence.completedAt?.toISOString() ?? null },
  };
}
// A repeating task shows the oldest repeat still waiting, else the one for
// today or this period, else the next one coming up, else its last one.
function shownOccurrence(task: SelectedTask): Occurrence | undefined {
  if (!task.repeatFrequency) { return task.occurrences.find((occurrence) => occurrence.nominalKey === "once"); }
  const today = localToday(task.repeatTimezone!);
  const series = task.occurrences.filter((occurrence) => occurrence.nominalKey !== "once");
  const started = (occurrence: Occurrence) => dateOnly(occurrence.windowStart ?? occurrence.dueDate)! <= today;
  return series.find((occurrence) => occurrence.status === "pending" && started(occurrence))
    ?? series.find((occurrence) => started(occurrence) && dateOnly(occurrence.dueDate)! >= today)
    ?? series.find((occurrence) => occurrence.status === "pending");
}
async function present(tx: Tx, task: SelectedTask): Promise<TaskRecord> {
  const occurrence = shownOccurrence(task)
    ?? await tx.taskOccurrence.findFirst({ where: { taskId: task.id, nominalKey: { not: "once" } }, orderBy: [{ dueDate: "desc" }, { nominalKey: "desc" }], select: occurrenceFields });
  if (!occurrence) { throw new Error("Task occurrence missing."); }
  return publicTask(task, occurrence);
}
// Timed occurrences first in time order, then all-day ones, then by title for a stable list.
function byDueTime(left: { dueAt: Date | null; task: { title: string; id: string } }, right: { dueAt: Date | null; task: { title: string; id: string } }) {
  const a = left.dueAt?.getTime() ?? Number.POSITIVE_INFINITY;
  const b = right.dueAt?.getTime() ?? Number.POSITIVE_INFINITY;
  return a === b ? left.task.title.localeCompare(right.task.title) || left.task.id.localeCompare(right.task.id) : a - b;
}

function rulePlan(task: RuleFields): RepeatPlan {
  return { frequency: task.repeatFrequency as RepeatFrequency, interval: task.repeatInterval, weekdays: task.repeatWeekdays, flexible: task.repeatFlexible,
    start: dateOnly(task.repeatStart)!, until: dateOnly(task.repeatUntil), weekStart: task.repeatWeekStart };
}
// The stored form of a draft's repeat rule. Weekly without chosen days means the start date's weekday.
function ruleColumns(draft: TaskDraft, weekStart: number) {
  const repeat = draft.repeat;
  if (!repeat || !draft.dueDate) {
    return { repeatFrequency: null, repeatInterval: 1, repeatWeekdays: [], repeatFlexible: false, repeatStart: null, repeatUntil: null, repeatTime: null, repeatTimes: [] as string[], repeatTimezone: null, repeatWeekStart: 1, repeatMissed: "keep", repeatThrough: null };
  }
  const weekdays = repeat.frequency === "weekly" && !repeat.flexible && repeat.weekdays.length === 0 ? [Temporal.PlainDate.from(draft.dueDate).dayOfWeek] : repeat.weekdays;
  return { repeatFrequency: repeat.frequency, repeatInterval: repeat.interval, repeatWeekdays: weekdays, repeatFlexible: repeat.flexible, repeatStart: asDate(draft.dueDate),
    repeatUntil: repeat.until ? asDate(repeat.until) : null, repeatTime: draft.dueTime, repeatTimes: repeat.flexible ? [] : repeat.times, repeatTimezone: canonicalTimezone(draft.timezone!)!, repeatWeekStart: weekStart, repeatMissed: repeat.missed, repeatThrough: null };
}
type RuleColumns = ReturnType<typeof ruleColumns>;
// Whether the schedule itself changed; the week start and cursor are bookkeeping.
function sameSchedule(task: RuleFields, columns: RuleColumns) {
  return task.repeatFrequency === columns.repeatFrequency && task.repeatInterval === columns.repeatInterval && task.repeatWeekdays.join() === columns.repeatWeekdays.join()
    && task.repeatFlexible === columns.repeatFlexible && dateOnly(task.repeatStart) === dateOnly(columns.repeatStart) && dateOnly(task.repeatUntil) === dateOnly(columns.repeatUntil)
    && task.repeatTime === columns.repeatTime && task.repeatTimes.join() === columns.repeatTimes.join() && task.repeatTimezone === columns.repeatTimezone && task.repeatMissed === columns.repeatMissed;
}

// Creates the repeats that have come due since the cursor, plus the next one.
// Retries and concurrent requests are safe: each repeat has a unique nominal key.
async function generateRepeats(tx: Tx, userId: string, task: RuleFields) {
  if (!task.repeatFrequency || !task.repeatTimezone) { return; }
  const timezone = task.repeatTimezone;
  const today = localToday(timezone);
  const through = dateOnly(task.repeatThrough);
  if (through && through >= today) { return; }
  const plan = rulePlan(task);
  // A new or changed rule starts today: no backlog before it existed.
  const floor = through ? Temporal.PlainDate.from(through).add({ days: 1 }).toString() : (plan.start > today ? plan.start : today);
  const { past, next } = plannedSlots(plan, floor, today);
  const slots = next ? [...past, next] : past;
  if (slots.length > 0) {
    // Several times a day: one occurrence per time, keyed by day and time.
    const times: (string | null)[] = plan.flexible ? [null] : task.repeatTimes.length > 0 ? task.repeatTimes : [task.repeatTime];
    await tx.taskOccurrence.createMany({ skipDuplicates: true, data: slots.flatMap((slot) => times.map((time) => ({ userId, taskId: task.id, nominalKey: task.repeatTimes.length > 0 ? `${slot.key}@${time}` : slot.key,
      windowStart: asDate(slot.windowStart), dueDate: asDate(slot.dueDate), dueTime: time, timezone, dueAt: slotDueAt(slot.dueDate, time, timezone) }))) });
  }
  // "Let missed ones go": a repeat whose day or period has ended is skipped, keeping its history.
  if (task.repeatMissed === "skip") {
    await tx.taskOccurrence.updateMany({ where: { taskId: task.id, userId, status: "pending", nominalKey: { not: "once" }, dueDate: { lt: asDate(today) } }, data: { status: "skipped" } });
  }
  const cursor = next?.dueDate ?? past.at(-1)?.dueDate ?? today;
  await tx.task.update({ where: { id: task.id, userId }, data: { repeatThrough: asDate(cursor) } });
}
// Brings every active repeating task up to date before it is read.
async function generateAllRepeats(tx: Tx, userId: string, locked: boolean) {
  const where: Prisma.TaskWhereInput = { userId, archivedAt: null, repeatFrequency: { not: null }, OR: [{ repeatThrough: null }, { repeatThrough: { lt: new Date(Date.now() + 2 * 86400000) } }] };
  if (!await tx.task.count({ where })) { return; }
  // Serialize with edits so a stale rule never adds repeats after a change.
  if (!locked) { await tx.$queryRaw`SELECT id FROM "User" WHERE id=${userId} FOR UPDATE`; }
  for (const task of await tx.task.findMany({ where, select: { id: true, ...ruleFields }, take: 5000 })) { await generateRepeats(tx, userId, task); }
}
/** Makes the repeats a reminder may need, as reading the tasks would. */
export async function refreshRepeats(userId: string): Promise<void> {
  await getDatabase().$transaction(async (tx) => { await generateAllRepeats(tx, userId, false); }, { timeout: 10000 });
}
// Replaces a task's checklist with the saved one, keeping the ids of steps it still has.
async function saveSteps(tx: Tx, userId: string, taskId: string, draft: TaskDraft) {
  if (!draft.steps) { return; }
  const existing = new Set((await tx.taskStep.findMany({ where: { taskId, userId }, select: { id: true } })).map((step) => step.id));
  const kept = draft.steps.flatMap((step) => step.id && existing.has(step.id) ? [step.id] : []);
  await tx.taskStep.deleteMany({ where: { taskId, userId, id: { notIn: kept } } });
  for (const [position, step] of draft.steps.entries()) {
    if (step.id && existing.has(step.id)) { await tx.taskStep.update({ where: { id: step.id }, data: { title: step.title, done: step.done, position } }); }
    else { await tx.taskStep.create({ data: { userId, taskId, title: step.title, done: step.done, position } }); }
  }
}
function missing(): never { throw new TaskProblem(404, "NOT_FOUND", "This item is unavailable."); }
function stale(): never { throw new TaskProblem(409, "STALE", "Another change was saved. Reload this item before trying again."); }

export async function executeTaskCommand(userId: string, command: TaskCommand): Promise<TaskResult> {
  // A test reminder talks to the browser's push service, so it runs outside the transaction.
  if (command.kind === "test-push") { return sendTestPush(userId, command.endpoint); }
  const result = await getDatabase().$transaction(async (tx) => {
    // Serialize owner mutations, including receipt claims, limits and stale checks.
    const reading = command.kind.startsWith("list-") || command.kind === "get-task" || command.kind === "my-day" || command.kind === "calendar" || command.kind === "list-routines" || command.kind === "my-week" || command.kind === "push-status";
    if (!reading) { await tx.$queryRaw`SELECT id FROM "User" WHERE id=${userId} FOR UPDATE`; }
    const findTask = async (id: string): Promise<SelectedTask> => {
      const task = await tx.task.findFirst({ where: { id, userId }, select: taskSelect() });
      return task ?? missing();
    };
    const getTask = async (id: string) => present(tx, await findTask(id));
    const userToday = async () => {
      const settings = await tx.userSettings.findUnique({ where: { userId }, select: { timezone: true, weekStart: true } });
      const timezone = canonicalTimezone(settings?.timezone ?? "UTC") ?? "UTC";
      // Settings keep 0 for Sunday; repeat rules use ISO weekdays (7 is Sunday).
      return { timezone, weekStart: settings?.weekStart === 0 ? 7 : 1, date: localToday(timezone) };
    };
    const userProgress = async (): Promise<Progress | undefined> => {
      const settings = await tx.userSettings.findUnique({ where: { userId }, select: { points: true, showLevel: true } });
      return settings ?? undefined;
    };
    if (isHelperCommand(command)) { return executeHelperCommand(tx, userId, command); }
    if (command.kind === "list-categories") {
      return { kind: "categories", categories: await tx.category.findMany({ where: { userId }, select: categorySelect, orderBy: [{ name: "asc" }, { id: "asc" }], take: 200 }) };
    }
    if (command.kind === "list-tasks") {
      await generateAllRepeats(tx, userId, false);
      const query = command.query;
      const day = asDate((await userToday()).date);
      const filters: Prisma.TaskWhereInput[] = [];
      const where: Prisma.TaskWhereInput = { userId, archivedAt: query.archived ? { not: null } : null, AND: filters };
      if (query.search) { where.OR = [{ title: { contains: query.search, mode: "insensitive" } }, { notes: { contains: query.search, mode: "insensitive" } }]; }
      if (query.category !== "all") { where.categoryId = query.category === "none" ? null : query.category; }
      if (query.priority !== "all") { where.priority = query.priority; }
      const once = { nominalKey: "once" } as const;
      // Repeating tasks always have dates.
      if (query.schedule === "dated") { filters.push({ OR: [{ repeatFrequency: { not: null } }, { repeatFrequency: null, occurrences: { some: { ...once, dueDate: { not: null } } } }] }); }
      if (query.schedule === "undated") { filters.push({ repeatFrequency: null, occurrences: { some: { ...once, dueDate: null } } }); }
      if (query.status !== "all") {
        // A repeating task counts as done while today's or this period's repeat
        // is done or skipped and none is still waiting, matching what it shows.
        const repeatDone: Prisma.TaskWhereInput = { repeatFrequency: { not: null }, AND: [
          { occurrences: { some: { nominalKey: { not: "once" }, status: { in: ["completed", "skipped"] }, windowStart: { lte: day }, dueDate: { gte: day } } } },
          { occurrences: { none: { nominalKey: { not: "once" }, status: "pending", windowStart: { lte: day } } } },
        ] };
        filters.push(query.status === "completed"
          ? { OR: [{ repeatFrequency: null, occurrences: { some: { ...once, status: "completed" } } }, repeatDone] }
          : { OR: [{ repeatFrequency: null, occurrences: { some: { ...once, status: "pending" } } }, { repeatFrequency: { not: null }, NOT: repeatDone }] });
      }
      if (query.sort === "soonest") {
        // The order depends on the occurrence each task shows, which is chosen
        // here rather than in SQL, so rank every match (at most 5,000) first.
        const ranked: TaskRecord[] = [];
        for (const task of await tx.task.findMany({ where, select: taskSelect(), take: 5000 })) { ranked.push(await present(tx, task)); }
        ranked.sort((left, right) => compareSoonest(left, right) || left.title.localeCompare(right.title) || left.id.localeCompare(right.id));
        const tasks = ranked.slice(query.page * 30, query.page * 30 + 30);
        return { kind: "tasks", tasks, total: ranked.length, page: query.page, pageSize: 30 };
      }
      const orderings: Record<Exclude<TaskQuery["sort"], "soonest">, Prisma.TaskOrderByWithRelationInput[]> = {
        newest: [{ createdAt: "desc" }, { id: "asc" }],
        oldest: [{ createdAt: "asc" }, { id: "asc" }],
        priority: [{ priorityRank: "desc" }, { createdAt: "desc" }, { id: "asc" }],
        title: [{ title: "asc" }, { id: "asc" }],
        // Tasks without a category come after every category (PostgreSQL puts
        // NULL last when sorting upwards).
        category: [{ category: { name: "asc" } }, { title: "asc" }, { id: "asc" }],
        changed: [{ updatedAt: "desc" }, { id: "asc" }],
      };
      const orderBy = orderings[query.sort];
      const [tasks, total] = await Promise.all([tx.task.findMany({ where, select: taskSelect(), orderBy, take: 30, skip: query.page * 30 }), tx.task.count({ where })]);
      const records: TaskRecord[] = [];
      for (const task of tasks) { records.push(await present(tx, task)); }
      return { kind: "tasks", tasks: records, total, page: query.page, pageSize: 30 };
    }
    if (command.kind === "my-day") {
      await generateAllRepeats(tx, userId, false);
      const { timezone, date } = await userToday();
      const day = asDate(date);
      const live: Prisma.TaskOccurrenceWhereInput = { userId, task: { archivedAt: null } };
      const select = { ...occurrenceFields, task: { select: taskFields } } as const;
      const overdueWhere: Prisma.TaskOccurrenceWhereInput = { ...live, status: "pending", dueDate: { lt: day } };
      const [today, overdue, overdueTotal, flexible] = await Promise.all([
        tx.taskOccurrence.findMany({ where: { ...live, dueDate: day, NOT: flexibleKeys }, select, orderBy: [{ dueAt: "asc" }, { id: "asc" }], take: myDayLimit }),
        // Oldest waiting first, so nothing slips further out of sight.
        tx.taskOccurrence.findMany({ where: overdueWhere, select, orderBy: [{ dueDate: "asc" }, { dueAt: "asc" }, { id: "asc" }], take: myDayLimit }),
        tx.taskOccurrence.count({ where: overdueWhere }),
        // Weekly and monthly repeats that can be done any day of the current period.
        tx.taskOccurrence.findMany({ where: { ...live, ...flexibleKeys, windowStart: { lte: day }, dueDate: { gte: day } }, select, orderBy: [{ dueDate: "asc" }, { id: "asc" }], take: myDayLimit }),
      ]);
      // Coming up: the next few days, one row per task. Daily repeats happen
      // every day anyway, so they would only crowd out the rarer things.
      const horizon = asDate(Temporal.PlainDate.from(date).add({ days: upcomingDays }).toString());
      const upcomingRows = await tx.taskOccurrence.findMany({
        where: { ...live, status: "pending", dueDate: { gt: day, lte: horizon }, NOT: flexibleKeys, task: { archivedAt: null, OR: [{ repeatFrequency: null }, { repeatFrequency: { not: "daily" } }] } },
        select, orderBy: [{ dueDate: "asc" }, { dueAt: "asc" }, { id: "asc" }], take: 500,
      });
      const seen = new Set<string>();
      const upcoming: typeof upcomingRows = [];
      for (const row of upcomingRows) {
        if (!seen.has(row.task.id)) { seen.add(row.task.id); upcoming.push(row); }
      }
      upcoming.sort((left, right) => (left.dueDate!.getTime() - right.dueDate!.getTime()) || byDueTime(left, right));
      // Events still to come today and in the next few days, for the same card.
      const lastUpcoming = Temporal.PlainDate.from(date).add({ days: upcomingDays }).toString();
      const now = new Date().toISOString();
      const upcomingEvents = (await tx.calendarEvent.findMany({ where: eventsBetween(userId, date, lastUpcoming), select: eventSelect, orderBy: [{ startDate: "asc" }, { startAt: "asc" }], take: calendarEventLimit }))
        .flatMap((row) => eventInstances(row, date, lastUpcoming, 64))
        .filter((event) => event.startDate <= lastUpcoming && (event.allDay ? event.startDate >= date : event.endAt! > now))
        .sort(compareEvents).slice(0, upcomingLimit);
      const toRecord = ({ task, ...occurrence }: (typeof today)[number]) => publicTask(task, occurrence);
      overdue.sort((left, right) => (left.dueDate!.getTime() - right.dueDate!.getTime()) || byDueTime(left, right));
      flexible.sort((left, right) => (left.dueDate!.getTime() - right.dueDate!.getTime()) || left.task.title.localeCompare(right.task.title) || left.id.localeCompare(right.id));
      return { kind: "my-day", date, timezone, today: today.sort(byDueTime).map(toRecord), overdue: overdue.map(toRecord), overdueTotal, flexible: flexible.map(toRecord),
        upcoming: upcoming.slice(0, upcomingLimit).map(toRecord), upcomingTotal: upcoming.length, upcomingEvents,
        progress: (await userProgress()) ?? { points: 0, showLevel: true } };
    }
    if (command.kind === "list-routines") {
      await generateAllRepeats(tx, userId, false);
      const { date } = await userToday();
      const tasks = await tx.task.findMany({ where: { userId, archivedAt: null, repeatFrequency: { not: null } }, select: taskSelect(), orderBy: [{ title: "asc" }, { id: "asc" }], take: routineLimit });
      const since = new Date(Date.now() - 30 * 86400000);
      const routines: Routine[] = [];
      for (const task of tasks) {
        const record = await present(tx, task);
        const [past, last, doneLast30] = await Promise.all([
          // The most recent repeats whose day or period has begun, newest first.
          tx.taskOccurrence.findMany({ where: { taskId: task.id, userId, nominalKey: { not: "once" }, windowStart: { lte: asDate(date) }, OR: [{ status: { not: "pending" } }, { dueDate: { lt: asDate(date) } }] }, select: { dueDate: true, status: true }, orderBy: [{ dueDate: "desc" }, { nominalKey: "desc" }], take: routineHistoryLength }),
          tx.taskOccurrence.findFirst({ where: { taskId: task.id, userId, status: "completed" }, select: { completedAt: true }, orderBy: { completedAt: "desc" } }),
          tx.taskOccurrence.count({ where: { taskId: task.id, userId, status: "completed", completedAt: { gte: since } } }),
        ]);
        // What comes next: the next three repeat days from tomorrow on (or this period's end for any-day ones).
        const tomorrow = Temporal.PlainDate.from(date).add({ days: 1 }).toString();
        const horizon = Temporal.PlainDate.from(date).add({ years: 2 }).toString();
        const next = slotsBetween(rulePlan(task), tomorrow, horizon, 3, true).map((slot) => slot.dueDate);
        routines.push({ task: record, next, history: past.map((row) => ({ date: dateOnly(row.dueDate)!, status: row.status === "pending" ? "waiting" : row.status as "completed" | "skipped" })),
          lastDone: last?.completedAt?.toISOString() ?? null, doneLast30 });
      }
      return { kind: "routines", date, routines };
    }
    if (command.kind === "calendar") {
      if (!validCalendarRange(command.from, command.to)) { throw new TaskProblem(400, "INVALID", "Choose a range of up to six weeks."); }
      await generateAllRepeats(tx, userId, false);
      const { timezone } = await userToday();
      const live: Prisma.TaskOccurrenceWhereInput = { userId, task: { archivedAt: null } };
      const [events, occurrences, repeating] = await Promise.all([
        tx.calendarEvent.findMany({ where: eventsBetween(userId, command.from, command.to), select: eventSelect, orderBy: [{ startDate: "asc" }, { startAt: "asc" }, { id: "asc" }], take: calendarEventLimit }),
        // Flexible weekly/monthly repeats have no single day, so they stay on My Day.
        tx.taskOccurrence.findMany({ where: { ...live, dueDate: { gte: asDate(command.from), lte: asDate(command.to) }, NOT: flexibleKeys }, select: { ...occurrenceFields, task: { select: taskFields } }, orderBy: [{ dueDate: "asc" }, { dueAt: "asc" }, { id: "asc" }], take: 2000 }),
        tx.task.findMany({ where: { userId, archivedAt: null, repeatFrequency: { not: null }, repeatFlexible: false }, select: { id: true, title: true, category: { select: { color: true } }, ...ruleFields }, take: 5000 }),
      ]);
      // Repeats after the last one made so far are shown as planned, without an occurrence yet.
      const planned: PlannedRepeat[] = [];
      for (const task of repeating) {
        const through = dateOnly(task.repeatThrough);
        const from = through && through >= command.from ? Temporal.PlainDate.from(through).add({ days: 1 }).toString() : command.from;
        if (from > command.to) { continue; }
        for (const slot of slotsBetween(rulePlan(task), from, command.to, 64)) {
          if (planned.length >= 5000) { break; }
          for (const time of task.repeatTimes.length > 0 ? task.repeatTimes : [task.repeatTime]) {
            planned.push({ taskId: task.id, title: task.title, date: slot.dueDate, time, categoryColor: task.category?.color ?? null });
          }
        }
      }
      planned.sort((left, right) => left.date.localeCompare(right.date) || (left.time ?? "~").localeCompare(right.time ?? "~") || left.title.localeCompare(right.title));
      occurrences.sort((left, right) => (left.dueDate!.getTime() - right.dueDate!.getTime()) || byDueTime(left, right));
      const shown = events.flatMap((row) => eventInstances(row, command.from, command.to, 300)).sort(compareEvents).slice(0, calendarEventLimit);
      return { kind: "calendar", from: command.from, to: command.to, timezone, events: shown, tasks: occurrences.map(({ task, ...occurrence }) => publicTask(task, occurrence)), planned };
    }
    if (command.kind === "create-event" || command.kind === "update-event" || command.kind === "delete-event" || command.kind === "skip-event" || command.kind === "update-event-occurrence") {
      const missingEvent = (): never => { throw new TaskProblem(404, "NOT_FOUND", "This event is unavailable."); };
      const weekStart = (await userToday()).weekStart;
      const columnsFor = (draft: Parameters<typeof eventColumns>[0]) => {
        try { return eventColumns(draft, draft.repeat ? weekStart : 1); }
        catch { throw new TaskProblem(400, "INVALID_TIME", "This local time is missing or repeated because the clocks change. Choose another time."); }
      };
      if (command.kind === "create-event") {
        const digest = createHash("sha256").update(JSON.stringify({ kind: command.kind, draft: command.draft })).digest("hex");
        const receipt = await tx.taskCommandReceipt.findUnique({ where: { userId_commandId: { userId, commandId: command.commandId } } });
        if (receipt) {
          if (receipt.kind !== command.kind || (receipt.resourceId && receipt.digest !== digest)) { throw new TaskProblem(409, "COMMAND_REUSED", "This save was already used for something else. Start a new event."); }
          if (!receipt.resourceId) { throw new TaskProblem(410, "DELETED", "This event was deleted. Start a new event."); }
          const existing = await tx.calendarEvent.findFirst({ where: { id: receipt.resourceId, userId }, select: eventSelect });
          return { kind: "event", event: publicEvent(existing ?? missingEvent()) };
        }
        if (await tx.calendarEvent.count({ where: { userId } }) >= calendarEventLimit) { throw new TaskProblem(422, "LIMIT", "You can keep up to 5,000 events."); }
        const event = await tx.calendarEvent.create({ data: { userId, ...columnsFor(command.draft) }, select: eventSelect });
        await tx.taskCommandReceipt.create({ data: { userId, commandId: command.commandId, kind: command.kind, digest, resourceId: event.id } });
        return { kind: "event", event: publicEvent(event) };
      }
      const current = await tx.calendarEvent.findFirst({ where: { id: command.id, userId }, select: eventSelect }) ?? missingEvent();
      // A retried removal of a repeat that is already gone succeeds.
      if (command.kind === "skip-event" && current.skippedOccurrences.includes(command.occurrence)) { return { kind: "event", event: publicEvent(current) }; }
      if (current.version !== command.version) { stale(); }
      if (command.kind === "update-event") {
        const columns = columnsFor(command.draft);
        // Removed repeats stay removed only while the days, times and rule are unchanged.
        const kept = Boolean(columns.repeatFrequency) && sameEventSchedule(current, columns);
        const skippedOccurrences = kept ? current.skippedOccurrences : [];
        // Changes to single repeats follow the same rule as removed ones.
        if (!kept) { await tx.calendarEventChange.deleteMany({ where: { eventId: command.id, userId } }); }
        const event = await tx.calendarEvent.update({ where: { id: command.id, userId, version: command.version }, data: { ...columns, skippedOccurrences, version: { increment: 1 } }, select: eventSelect });
        return { kind: "event", event: publicEvent(event) };
      }
      if (command.kind === "skip-event") {
        if (!isOccurrence(current, command.occurrence)) { throw new TaskProblem(400, "INVALID", "This event does not repeat on that day."); }
        if (current.skippedOccurrences.length >= eventSkipLimit) { throw new TaskProblem(422, "LIMIT", "Too many repeats of this event have been removed. Change its repeat instead."); }
        await tx.calendarEventChange.deleteMany({ where: { eventId: command.id, userId, occurrence: command.occurrence } });
        const event = await tx.calendarEvent.update({ where: { id: command.id, userId, version: command.version }, data: { skippedOccurrences: [...current.skippedOccurrences, command.occurrence].sort(), version: { increment: 1 } }, select: eventSelect });
        return { kind: "event", event: publicEvent(event) };
      }
      if (command.kind === "update-event-occurrence") {
        if (command.draft.repeat) { throw new TaskProblem(400, "INVALID", "One repeat cannot have a repeat of its own."); }
        if (!isOccurrence(current, command.occurrence) || current.skippedOccurrences.includes(command.occurrence)) { throw new TaskProblem(400, "INVALID", "This event does not repeat on that day."); }
        const { title, notes, allDay, startDate, lastDate, startTime, endTime, startAt, endAt } = columnsFor(command.draft);
        const fields = { title, notes, allDay, startDate, lastDate, startTime, endTime, startAt, endAt };
        const existing = current.changes.some((change) => change.occurrence === command.occurrence);
        if (!existing && current.changes.length >= eventChangeLimit) { throw new TaskProblem(422, "LIMIT", "Too many repeats of this event have been changed. Change the whole event instead."); }
        await tx.calendarEventChange.upsert({ where: { eventId_occurrence: { eventId: command.id, occurrence: command.occurrence } }, create: { eventId: command.id, userId, occurrence: command.occurrence, ...fields }, update: fields });
        const event = await tx.calendarEvent.update({ where: { id: command.id, userId, version: command.version }, data: { version: { increment: 1 } }, select: eventSelect });
        return { kind: "event", event: publicEvent(event) };
      }
      // As with tasks, a late retry of the creation cannot bring a deleted event back.
      await tx.taskCommandReceipt.updateMany({ where: { userId, kind: "create-event", resourceId: command.id }, data: { resourceId: null, digest: "deleted" } });
      await tx.calendarEvent.delete({ where: { id: command.id, userId, version: command.version } });
      return { kind: "deleted" };
    }
    if (command.kind === "get-task") {
      await generateAllRepeats(tx, userId, false);
      return { kind: "task", task: await getTask(command.id) };
    }

    if (command.kind === "create-task" || command.kind === "create-category") {
      const digest = createHash("sha256").update(JSON.stringify({ kind: command.kind, draft: command.draft })).digest("hex");
      const receipt = await tx.taskCommandReceipt.findUnique({ where: { userId_commandId: { userId, commandId: command.commandId } } });
      if (receipt) {
        if (receipt.kind !== command.kind) { throw new TaskProblem(409, "COMMAND_REUSED", "This save was already used for a different item."); }
        if (!receipt.resourceId) { throw new TaskProblem(410, "DELETED", "This item was permanently deleted. Start a new item."); }
        if (receipt.digest !== digest) { throw new TaskProblem(409, "COMMAND_REUSED", "This save was already used for different details. Start a new item."); }
        if (command.kind === "create-task") { return { kind: "task", task: await getTask(receipt.resourceId) }; }
        const category = await tx.category.findFirst({ where: { id: receipt.resourceId, userId }, select: categorySelect });
        return { kind: "category", category: category ?? missing() };
      }
      if (command.kind === "create-category") {
        if (await tx.category.count({ where: { userId } }) >= 200) { throw new TaskProblem(422, "LIMIT", "You can keep up to 200 categories."); }
        const category = await tx.category.create({ data: { userId, ...command.draft }, select: categorySelect });
        await tx.taskCommandReceipt.create({ data: { userId, commandId: command.commandId, kind: command.kind, digest, resourceId: category.id } });
        return { kind: "category", category };
      }
      if (await tx.task.count({ where: { userId } }) >= 5000) { throw new TaskProblem(422, "LIMIT", "You can keep up to 5,000 tasks, including archived tasks."); }
    }
    if (command.kind === "update-category") {
      const category = await tx.category.findFirst({ where: { id: command.id, userId }, select: categorySelect });
      if (!category) { missing(); }
      if (category.version !== command.version) { stale(); }
      const updated = await tx.category.update({ where: { id: command.id, userId, version: command.version }, data: { ...command.draft, version: { increment: 1 } }, select: categorySelect });
      return { kind: "category", category: updated };
    }
    if (command.kind === "create-task" || command.kind === "update-task") {
      const draft = command.draft;
      if (draft.categoryId && !await tx.category.findFirst({ where: { id: draft.categoryId, userId }, select: { id: true } })) { missing(); }
      let due: ReturnType<typeof taskDue> | null = null;
      // A repeat's times follow the clock-change policy in recurrence.ts instead.
      if (!draft.repeat) {
        try { due = taskDue(draft); }
        catch { throw new TaskProblem(400, "INVALID_TIME", "This local time is missing or repeated because the clocks change. Choose another time."); }
      }
      const columns = ruleColumns(draft, draft.repeat ? (await userToday()).weekStart : 1);
      // Reminders need a day; a task that loses its date keeps none.
      const reminders = draft.dueDate ? draft.reminders : [];
      const data = { title: draft.title, notes: draft.notes, priority: draft.priority, priorityRank: draft.priority === "high" ? 2 : draft.priority === "low" ? 0 : 1, categoryId: draft.categoryId, ...(reminders ? { reminders } : {}) };
      const ended = () => new TaskProblem(422, "REPEAT_ENDED", "This repeat ends before today. Choose a later end date.");
      if (command.kind === "create-task") {
        const task = await tx.task.create({ data: { userId, ...data, ...columns, ...(due ? { occurrences: { create: due } } : {}) }, select: { id: true, ...ruleFields } });
        await generateRepeats(tx, userId, task);
        if (!await tx.taskOccurrence.count({ where: { taskId: task.id } })) { throw ended(); }
        await saveSteps(tx, userId, task.id, draft);
        const digest = createHash("sha256").update(JSON.stringify({ kind: command.kind, draft })).digest("hex");
        await tx.taskCommandReceipt.create({ data: { userId, commandId: command.commandId, kind: command.kind, digest, resourceId: task.id } });
        return { kind: "task", task: await getTask(task.id) };
      }
      const current = await findTask(command.id);
      if (current.version !== command.version) { stale(); }
      const where = { id: command.id, userId, version: command.version };
      await saveSteps(tx, userId, command.id, draft);
      if (!columns.repeatFrequency) {
        await tx.task.update({ where, data: { ...data, ...columns, version: { increment: 1 } } });
        // Repeats not yet done are dropped when a task stops repeating; done and skipped ones stay as history.
        if (current.repeatFrequency) { await tx.taskOccurrence.deleteMany({ where: { taskId: command.id, userId, status: "pending", nominalKey: { not: "once" } } }); }
        await tx.taskOccurrence.upsert({ where: { taskId_nominalKey: { taskId: command.id, nominalKey: "once" }, userId }, create: { userId, taskId: command.id, ...due! }, update: due! });
        return { kind: "task", task: await getTask(command.id) };
      }
      if (current.repeatFrequency && sameSchedule(current, columns)) {
        await tx.task.update({ where, data: { ...data, version: { increment: 1 } } });
        return { kind: "task", task: await getTask(command.id) };
      }
      // A new or changed schedule: keep history and repeats still waiting from
      // before today; replace the ones from today on, which nobody has touched.
      const today = localToday(columns.repeatTimezone);
      await tx.taskOccurrence.deleteMany({ where: { taskId: command.id, userId, status: "pending", OR: [{ nominalKey: "once" }, { dueDate: { gte: asDate(today) } }] } });
      const task = await tx.task.update({ where, data: { ...data, ...columns, version: { increment: 1 } }, select: { id: true, ...ruleFields } });
      await generateRepeats(tx, userId, task);
      if (!await tx.taskOccurrence.count({ where: { taskId: task.id, nominalKey: { not: "once" } } })) { throw ended(); }
      return { kind: "task", task: await getTask(command.id) };
    }
    const current = await findTask(command.id);
    if (command.kind === "tick-step") {
      const step = await tx.taskStep.findFirst({ where: { id: command.stepId, taskId: command.id, userId }, select: { done: true } });
      if (!step) { missing(); }
      if (step.done !== command.done) { await tx.taskStep.update({ where: { id: command.stepId }, data: { done: command.done } }); }
      return { kind: "task", task: await getTask(command.id) };
    }
    if (command.kind === "complete-task" || command.kind === "skip-task") {
      let occurrence: Occurrence | null;
      if (command.occurrenceId) { occurrence = await tx.taskOccurrence.findFirst({ where: { id: command.occurrenceId, taskId: command.id, userId }, select: occurrenceFields }); }
      else if (current.repeatFrequency) { throw new TaskProblem(400, "OCCURRENCE", "Choose which repeat of this task to change."); }
      else { occurrence = await tx.taskOccurrence.findFirst({ where: { taskId: command.id, userId, nominalKey: "once" }, select: occurrenceFields }); }
      if (!occurrence) { missing(); }
      // Idempotent by target state: a repeated or concurrent request keeps the
      // first completion time instead of creating or moving a completion.
      if (command.kind === "skip-task") {
        if (occurrence.nominalKey === "once") { throw new TaskProblem(422, "NOT_REPEATING", "Only a repeating task can be skipped."); }
        if (occurrence.status !== "pending") { return { kind: "task", task: publicTask(current, occurrence) }; }
        const skipped = await tx.taskOccurrence.update({ where: { id: occurrence.id, userId }, data: { status: "skipped", completedAt: null }, select: occurrenceFields });
        return { kind: "task", task: publicTask(current, skipped) };
      }
      const status = command.completed ? "completed" : "pending";
      if (occurrence.status === status) { return { kind: "task", task: publicTask(current, occurrence), progress: await userProgress() }; }
      // Points: finishing earns a few (more for important tasks) and undoing
      // takes back exactly what that completion earned. Mutations hold the
      // owner lock above, so the total and the occurrence change together.
      let points = 0;
      if (command.completed) {
        const earned = pointsForPriority(current.priority as TaskRecord["priority"]);
        const awarded = await tx.userSettings.updateMany({ where: { userId }, data: { points: { increment: earned } } });
        points = awarded.count > 0 ? earned : 0;
      } else {
        const { points: earned } = await tx.taskOccurrence.findUniqueOrThrow({ where: { id: occurrence.id, userId }, select: { points: true } });
        if (earned > 0) {
          const taken = await tx.userSettings.updateMany({ where: { userId, points: { gte: earned } }, data: { points: { decrement: earned } } });
          if (taken.count === 0) { await tx.userSettings.updateMany({ where: { userId }, data: { points: 0 } }); }
        }
      }
      const updated = await tx.taskOccurrence.update({ where: { id: occurrence.id, userId }, data: { status, completedAt: command.completed ? new Date() : null, points }, select: occurrenceFields });
      return { kind: "task", task: publicTask(current, updated), progress: await userProgress() };
    }
    if (command.kind === "reschedule-task") {
      if (current.version !== command.version) { stale(); }
      if (current.repeatFrequency) { throw new TaskProblem(422, "REPEATING", "A repeating task keeps its schedule. Skip this one instead, or edit the task."); }
      const occurrence = current.occurrences.find((row) => row.nominalKey === "once")!;
      let timezone = occurrence.timezone;
      if (!timezone) { timezone = (await userToday()).timezone; }
      let due: ReturnType<typeof taskDue>;
      try { due = taskDue({ title: current.title, notes: current.notes, priority: "normal", categoryId: null, dueDate: command.dueDate, dueTime: occurrence.dueTime, timezone, repeat: null }); }
      catch { throw new TaskProblem(400, "INVALID_TIME", "This local time is missing or repeated on that day because the clocks change. Edit the task to choose another time."); }
      await tx.task.update({ where: { id: command.id, userId, version: command.version }, data: { version: { increment: 1 } } });
      await tx.taskOccurrence.update({ where: { taskId_nominalKey: { taskId: command.id, nominalKey: "once" }, userId }, data: due });
      return { kind: "task", task: await getTask(command.id) };
    }
    if (command.kind === "archive-task") {
      if (Boolean(current.archivedAt) === command.archived) { return { kind: "task", task: await present(tx, current) }; }
      if (current.version !== command.version) { stale(); }
      // An archived task makes no new repeats, and restoring it does not backfill the gap.
      const task = await tx.task.update({ where: { id: command.id, userId, version: command.version }, data: { archivedAt: command.archived ? new Date() : null, version: { increment: 1 }, ...(command.archived ? {} : { repeatThrough: null }) }, select: { id: true, ...ruleFields } });
      if (!command.archived) { await generateRepeats(tx, userId, task); }
      return { kind: "task", task: await getTask(command.id) };
    }
    if (current.version !== command.version) { stale(); }
    // Physical deletion cascades the task's occurrences/history. No content or
    // task identifier remains in the receipt, but retries cannot resurrect it.
    await tx.taskCommandReceipt.updateMany({ where: { userId, kind: "create-task", resourceId: command.id }, data: { resourceId: null, digest: "deleted" } });
    await tx.task.delete({ where: { id: command.id, userId, version: command.version } });
    return { kind: "deleted" };
  }, { timeout: 10000 });
  return taskResultSchema.parse(result);
}
