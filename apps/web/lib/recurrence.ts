import { Temporal } from "@js-temporal/polyfill";
import type { RepeatFrequency } from "@mochi/api-contracts";

// Pure recurrence rules: no database, clock or UI. All dates are local
// calendar dates (YYYY-MM-DD) in the rule's own timezone.
// on (monthly and yearly only): "date" repeats on the start date's day of the
// month; "weekday" on the same weekday and week of the month (the second
// Tuesday); "last-weekday" on the last such weekday of the month.
export type RepeatOn = "date" | "weekday" | "last-weekday";
export type RepeatPlan = {
  frequency: RepeatFrequency; interval: number; weekdays: number[]; flexible: boolean;
  start: string; until: string | null; weekStart: number; on?: RepeatOn;
};
// key is the stable nominal identity of one occurrence. A fixed-day slot has
// windowStart === dueDate; a flexible slot spans its week or month (trimmed to
// the rule's start and end) and is due on its last day.
export type Slot = { key: string; windowStart: string; dueDate: string };

const lastDate = Temporal.PlainDate.from("2100-12-31");
// How many past slots one catch-up may create, so a long absence stays bounded.
export const catchUpLimit = 31;

function earlier(left: Temporal.PlainDate, right: Temporal.PlainDate) { return Temporal.PlainDate.compare(left, right) <= 0 ? left : right; }
function later(left: Temporal.PlainDate, right: Temporal.PlainDate) { return Temporal.PlainDate.compare(left, right) >= 0 ? left : right; }

// The day in `month` (any date in it) matching the start date's weekday rule.
function weekdayIn(month: Temporal.PlainDate, start: Temporal.PlainDate, on: RepeatOn): Temporal.PlainDate {
  if (on === "last-weekday") {
    const last = month.with({ day: month.daysInMonth });
    return last.subtract({ days: (last.dayOfWeek - start.dayOfWeek + 7) % 7 });
  }
  const first = month.with({ day: 1 });
  const week = Math.ceil(start.day / 7);
  return first.add({ days: (start.dayOfWeek - first.dayOfWeek + 7) % 7 + (week - 1) * 7 });
}

// Chosen weekdays; an empty list means the start date's own weekday.
export function planWeekdays(plan: RepeatPlan): number[] {
  return plan.weekdays.length > 0 ? plan.weekdays : [Temporal.PlainDate.from(plan.start).dayOfWeek];
}

// Slots in period order, starting at the period that holds `from` (or the first one).
function* slotsFrom(plan: RepeatPlan, from: Temporal.PlainDate): Generator<Slot> {
  const start = Temporal.PlainDate.from(plan.start);
  const end = plan.until ? earlier(Temporal.PlainDate.from(plan.until), lastDate) : lastDate;
  const step = plan.interval;
  const elapsed = (unit: "days" | "weeks" | "months" | "years", anchor: Temporal.PlainDate) => {
    if (Temporal.PlainDate.compare(from, anchor) <= 0) { return 0; }
    const span = anchor.until(from, { largestUnit: unit });
    return Math.floor(span[unit] / step);
  };
  if (plan.frequency === "daily") {
    for (let index = elapsed("days", start); ; index += 1) {
      const date = start.add({ days: index * step });
      if (Temporal.PlainDate.compare(date, end) > 0) { return; }
      yield { key: `d:${date}`, windowStart: date.toString(), dueDate: date.toString() };
    }
  }
  if (plan.frequency === "weekly") {
    // Weeks are counted from the week holding the start date, using the week
    // start stored with the rule, so a later display setting never moves them.
    const firstWeek = start.subtract({ days: (start.dayOfWeek - plan.weekStart + 7) % 7 });
    const days = planWeekdays(plan).map((day) => (day - plan.weekStart + 7) % 7).sort((a, b) => a - b);
    for (let index = elapsed("weeks", firstWeek); ; index += 1) {
      const week = firstWeek.add({ weeks: index * step });
      if (Temporal.PlainDate.compare(later(week, start), end) > 0) { return; }
      if (plan.flexible) {
        yield { key: `w:${week}`, windowStart: later(week, start).toString(), dueDate: earlier(week.add({ days: 6 }), end).toString() };
        continue;
      }
      for (const offset of days) {
        const date = week.add({ days: offset });
        if (Temporal.PlainDate.compare(date, start) < 0) { continue; }
        if (Temporal.PlainDate.compare(date, end) > 0) { return; }
        yield { key: `d:${date}`, windowStart: date.toString(), dueDate: date.toString() };
      }
    }
  }
  if (plan.frequency === "monthly") {
    const firstMonth = start.with({ day: 1 });
    for (let index = elapsed("months", firstMonth); ; index += 1) {
      const month = firstMonth.add({ months: index * step });
      if (plan.flexible) {
        const opens = later(month, start);
        if (Temporal.PlainDate.compare(opens, end) > 0) { return; }
        yield { key: `m:${month.toPlainYearMonth()}`, windowStart: opens.toString(), dueDate: earlier(month.add({ months: 1 }).subtract({ days: 1 }), end).toString() };
        continue;
      }
      // The 31st falls on the last day of shorter months and returns to the 31st after.
      const date = plan.on && plan.on !== "date" ? weekdayIn(month, start, plan.on) : month.with({ day: Math.min(start.day, month.daysInMonth) });
      if (Temporal.PlainDate.compare(date, start) < 0) { continue; }
      if (Temporal.PlainDate.compare(date, end) > 0) { return; }
      yield { key: `d:${date}`, windowStart: date.toString(), dueDate: date.toString() };
    }
  }
  if (plan.frequency === "yearly") {
    for (let index = elapsed("years", start); ; index += 1) {
      // 29 February falls on 28 February in years without it.
      const date = plan.on && plan.on !== "date"
        ? weekdayIn(Temporal.PlainDate.from({ year: start.year + index * step, month: start.month, day: 1 }), start, plan.on)
        : Temporal.PlainDate.from({ year: start.year + index * step, month: start.month, day: start.day }, { overflow: "constrain" });
      if (Temporal.PlainDate.compare(date, end) > 0) { return; }
      yield { key: `d:${date}`, windowStart: date.toString(), dueDate: date.toString() };
    }
  }
}

// Slots to create: those still open on or after `floor` that have started by
// `today` (the most recent catchUpLimit of them), plus the next one to come.
// `next` is null when the series has ended.
export function plannedSlots(plan: RepeatPlan, floor: string, today: string): { past: Slot[]; next: Slot | null } {
  const lower = Temporal.PlainDate.from(floor);
  const now = Temporal.PlainDate.from(today);
  // Begin a period early so a week or month already under way is not missed.
  const from = lower.subtract({ years: plan.frequency === "yearly" ? plan.interval : 0, months: plan.frequency === "monthly" ? plan.interval : 0, weeks: plan.frequency === "weekly" ? plan.interval : 0, days: plan.frequency === "daily" ? plan.interval : 0 });
  const past: Slot[] = [];
  for (const slot of slotsFrom(plan, from)) {
    if (Temporal.PlainDate.compare(Temporal.PlainDate.from(slot.dueDate), lower) < 0) { continue; }
    if (Temporal.PlainDate.compare(Temporal.PlainDate.from(slot.windowStart), now) > 0) { return { past, next: slot }; }
    past.push(slot);
    if (past.length > catchUpLimit) { past.shift(); }
  }
  return { past, next: null };
}

// The instant a timed slot is due. A local time skipped by a clock change moves
// forward to the first valid instant; a repeated one uses the earlier offset.
export function slotDueAt(date: string, time: string | null, timezone: string): Date | null {
  if (!time) { return null; }
  const [hour, minute] = time.split(":").map(Number);
  const instant = Temporal.PlainDate.from(date).toZonedDateTime({ timeZone: timezone, plainTime: { hour: hour!, minute: minute! } });
  return new Date(instant.epochMilliseconds);
}

// Slots due from `from` to `to` (inclusive), for showing repeats that have not
// been made yet. Flexible weekly/monthly plans have no single day, so they give
// none unless asked for (then each period counts on its last day). At most `limit` slots.
export function slotsBetween(plan: RepeatPlan, from: string, to: string, limit = 400, includeFlexible = false): Slot[] {
  if (plan.flexible && !includeFlexible) { return []; }
  const lower = Temporal.PlainDate.from(from);
  const upper = Temporal.PlainDate.from(to);
  const begin = lower.subtract({ years: plan.frequency === "yearly" ? plan.interval : 0, months: plan.frequency === "monthly" ? plan.interval : 0, weeks: plan.frequency === "weekly" ? plan.interval : 0, days: plan.frequency === "daily" ? plan.interval : 0 });
  const slots: Slot[] = [];
  for (const slot of slotsFrom(plan, begin)) {
    const due = Temporal.PlainDate.from(slot.dueDate);
    if (Temporal.PlainDate.compare(due, upper) > 0 || slots.length >= limit) { break; }
    if (Temporal.PlainDate.compare(due, lower) >= 0) { slots.push(slot); }
  }
  return slots;
}
