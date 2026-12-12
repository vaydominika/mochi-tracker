import { Temporal } from "@js-temporal/polyfill";
import { canonicalTimezone, eventLongestDays, type CalendarEventRecord, type EventDraft, type EventRepeat } from "@mochi/api-contracts";
import type { Prisma } from "@mochi/db";
import { slotsBetween, type RepeatPlan } from "./recurrence";

// Pure helpers for local calendar events (CAL-02); tasks.ts runs the commands.
export const eventSelect = {
  id: true, title: true, notes: true, allDay: true, startDate: true, lastDate: true, startTime: true, endTime: true,
  timezone: true, startAt: true, endAt: true, version: true,
  repeatFrequency: true, repeatInterval: true, repeatWeekdays: true, repeatUntil: true, repeatTimes: true, repeatWeekStart: true, repeatOn: true, skippedOccurrences: true,
  changes: { select: { occurrence: true, title: true, notes: true, allDay: true, startDate: true, lastDate: true, startTime: true, endTime: true, startAt: true, endAt: true }, orderBy: { occurrence: "asc" }, take: 500 },
} as const;
type EventRow = Prisma.CalendarEventGetPayload<{ select: typeof eventSelect }>;

function dateOnly(value: Date): string { return value.toISOString().slice(0, 10); }
function asDate(value: string): Date { return new Date(`${value}T00:00:00Z`); }

// A local date and time that does not exist, or happens twice, because the
// clocks change is refused rather than silently moved.
function instant(date: string, time: string, timezone: string): Date {
  return new Date(Temporal.ZonedDateTime.from(`${date}T${time}[${timezone}]`, { disambiguation: "reject" }).epochMilliseconds);
}

function repeatColumns(repeat: EventRepeat | null, weekStart: number) {
  if (!repeat) { return { repeatFrequency: null, repeatInterval: 1, repeatWeekdays: [] as number[], repeatUntil: null, repeatTimes: [] as string[], repeatWeekStart: 1, repeatOn: "date" }; }
  return { repeatFrequency: repeat.frequency, repeatInterval: repeat.interval, repeatWeekdays: repeat.weekdays, repeatUntil: repeat.until ? asDate(repeat.until) : null, repeatTimes: repeat.times, repeatWeekStart: weekStart, repeatOn: repeat.on };
}

// The stored form of a draft; weekStart (ISO 1 or 7) anchors weekly repeats.
// Throws RangeError for a missing or repeated local time.
export function eventColumns(draft: EventDraft, weekStart: number) {
  const timezone = canonicalTimezone(draft.timezone)!;
  const base = { title: draft.title, notes: draft.notes, allDay: draft.allDay, startDate: asDate(draft.startDate), lastDate: asDate(draft.endDate), timezone, ...repeatColumns(draft.repeat, weekStart) };
  if (draft.allDay) { return { ...base, startTime: null, endTime: null, startAt: null, endAt: null }; }
  const startAt = instant(draft.startDate, draft.startTime!, timezone);
  const endAt = instant(draft.endDate, draft.endTime!, timezone);
  if (endAt <= startAt) { throw new RangeError("The event must end after it starts."); }
  return { ...base, startTime: draft.startTime, endTime: draft.endTime, startAt, endAt };
}

function rowRepeat(row: EventRow): EventRepeat | null {
  if (!row.repeatFrequency) { return null; }
  return { frequency: row.repeatFrequency as EventRepeat["frequency"], interval: row.repeatInterval, weekdays: row.repeatWeekdays, until: row.repeatUntil ? dateOnly(row.repeatUntil) : null, times: row.repeatTimes, on: row.repeatOn as EventRepeat["on"] };
}

// The event as saved: for a repeating one, its first repeat and its rule.
export function publicEvent(row: EventRow): CalendarEventRecord {
  const repeat = rowRepeat(row);
  const startDate = dateOnly(row.startDate); const endDate = dateOnly(row.lastDate);
  return {
    id: row.id, title: row.title, notes: row.notes, allDay: row.allDay, startDate, endDate,
    startTime: row.startTime, endTime: row.endTime, timezone: row.timezone, startAt: row.startAt?.toISOString() ?? null, endAt: row.endAt?.toISOString() ?? null, version: row.version,
    repeat: repeat && { ...repeat, startDate, endDate, startTime: row.startTime, endTime: row.endTime }, occurrence: null, changed: false,
  };
}

function repeatPlan(row: EventRow): RepeatPlan {
  const repeat = rowRepeat(row)!;
  return { frequency: repeat.frequency, interval: repeat.interval, weekdays: repeat.weekdays, flexible: false, start: dateOnly(row.startDate), until: repeat.until, weekStart: row.repeatWeekStart, on: repeat.on };
}
// A wall-clock time in a zone. A local time skipped by a clock change moves
// forward; a repeated one uses the earlier offset (as for repeating tasks).
function zoned(dateTime: Temporal.PlainDateTime, timezone: string) { return dateTime.toZonedDateTime(timezone, { disambiguation: "compatible" }); }

// Every repeat that touches a day from `from` to `to` (inclusive), skipping
// removed ones and using a repeat's own changes, at most `limit`. A one-off
// event is returned as it is.
export function eventInstances(row: EventRow, from: string, to: string, limit: number): CalendarEventRecord[] {
  const series = publicEvent(row);
  if (!series.repeat) { return [series]; }
  const first = Temporal.PlainDate.from(series.startDate);
  const span = first.until(Temporal.PlainDate.from(series.endDate)).days;
  // Wall-clock length, so a repeat keeps its local start and end times across clock changes.
  const length = row.allDay ? null : Temporal.PlainDateTime.from(`${series.startDate}T${row.startTime}`).until(Temporal.PlainDateTime.from(`${series.endDate}T${row.endTime}`));
  const skipped = new Set(row.skippedOccurrences);
  const changed = new Set(row.changes.map((change) => change.occurrence));
  const times: (string | null)[] = row.allDay ? [null] : row.repeatTimes.length > 0 ? row.repeatTimes : [row.startTime];
  const instances: CalendarEventRecord[] = [];
  const begin = Temporal.PlainDate.from(from).subtract({ days: span }).toString();
  for (const slot of slotsBetween(repeatPlan(row), begin, to, limit)) {
    for (const time of times) {
      if (instances.length >= limit) { return instances; }
      const occurrence = row.repeatTimes.length > 0 ? `${slot.dueDate}@${time}` : slot.dueDate;
      if (skipped.has(occurrence) || changed.has(occurrence)) { continue; }
      if (!time || !length) {
        const endDate = Temporal.PlainDate.from(slot.dueDate).add({ days: span }).toString();
        if (endDate < from) { continue; }
        instances.push({ ...series, startDate: slot.dueDate, endDate, occurrence });
        continue;
      }
      const start = Temporal.PlainDateTime.from(`${slot.dueDate}T${time}`);
      const end = start.add(length);
      if (end.toPlainDate().toString() < from) { continue; }
      const startAt = zoned(start, row.timezone); let endAt = zoned(end, row.timezone);
      if (Temporal.ZonedDateTime.compare(endAt, startAt) <= 0) { endAt = startAt.add(length); }
      instances.push({ ...series, startDate: slot.dueDate, endDate: end.toPlainDate().toString(), startTime: time, endTime: end.toPlainTime().toString({ smallestUnit: "minute" }),
        startAt: new Date(startAt.epochMilliseconds).toISOString(), endAt: new Date(endAt.epochMilliseconds).toISOString(), occurrence });
    }
  }
  // A changed repeat shows on its own days, which may differ from the rule's.
  for (const change of row.changes) {
    if (instances.length >= limit) { break; }
    const startDate = dateOnly(change.startDate); const endDate = dateOnly(change.lastDate);
    if (skipped.has(change.occurrence) || startDate > to || endDate < from || !isOccurrence(row, change.occurrence)) { continue; }
    instances.push({ ...series, title: change.title, notes: change.notes, allDay: change.allDay, startDate, endDate, startTime: change.startTime, endTime: change.endTime,
      startAt: change.startAt?.toISOString() ?? null, endAt: change.endAt?.toISOString() ?? null, occurrence: change.occurrence, changed: true });
  }
  return instances;
}

// Whether `occurrence` names a repeat of this event (removed or not).
export function isOccurrence(row: EventRow, occurrence: string): boolean {
  if (!row.repeatFrequency) { return false; }
  const [date, time] = occurrence.split("@") as [string, string | undefined];
  if (row.repeatTimes.length > 0 ? !time || !row.repeatTimes.includes(time) : Boolean(time)) { return false; }
  return slotsBetween(repeatPlan(row), date, date, 1).some((slot) => slot.dueDate === date);
}

// Whether two saves keep the same days, times and rule, so removed repeats still apply.
export function sameEventSchedule(row: EventRow, columns: ReturnType<typeof eventColumns>): boolean {
  return row.allDay === columns.allDay && row.startDate.getTime() === columns.startDate.getTime() && row.lastDate.getTime() === columns.lastDate.getTime()
    && row.startTime === columns.startTime && row.endTime === columns.endTime && row.timezone === columns.timezone && row.repeatFrequency === columns.repeatFrequency
    && row.repeatInterval === columns.repeatInterval && row.repeatWeekdays.join() === columns.repeatWeekdays.join() && (row.repeatUntil?.getTime() ?? null) === (columns.repeatUntil?.getTime() ?? null)
    && row.repeatTimes.join() === columns.repeatTimes.join() && row.repeatWeekStart === columns.repeatWeekStart && row.repeatOn === columns.repeatOn;
}

// Events that may touch any day from `from` to `to` (inclusive local dates):
// one-off events by their days; repeating ones that started by `to` and have
// not ended (a repeat can start up to a year before the range and last into it).
export function eventsBetween(userId: string, from: string, to: string): Prisma.CalendarEventWhereInput {
  const earliest = Temporal.PlainDate.from(from).subtract({ days: eventLongestDays }).toString();
  return { userId, startDate: { lte: asDate(to) }, OR: [
    { repeatFrequency: null, lastDate: { gte: asDate(from) } },
    { repeatFrequency: { not: null }, OR: [{ repeatUntil: null }, { repeatUntil: { gte: asDate(earliest) } }] },
  ] };
}

// Earliest first; on the same day all-day events lead, then by start time.
export function compareEvents(left: CalendarEventRecord, right: CalendarEventRecord): number {
  if (left.startDate !== right.startDate) { return left.startDate < right.startDate ? -1 : 1; }
  if (left.allDay !== right.allDay) { return left.allDay ? -1 : 1; }
  const a = left.startAt ?? ""; const b = right.startAt ?? "";
  if (a !== b) { return a < b ? -1 : 1; }
  return left.title.localeCompare(right.title) || left.id.localeCompare(right.id) || (left.occurrence ?? "").localeCompare(right.occurrence ?? "");
}
