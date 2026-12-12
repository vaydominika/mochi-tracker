import { Temporal } from "@js-temporal/polyfill";
import { canonicalTimezone, type CalendarEventRecord, type EventDraft } from "@mochi/api-contracts";
import type { Prisma } from "@mochi/db";

// Pure helpers for local calendar events (CAL-02); tasks.ts runs the commands.
export const eventSelect = {
  id: true, title: true, notes: true, allDay: true, startDate: true, lastDate: true, startTime: true, endTime: true,
  timezone: true, startAt: true, endAt: true, version: true,
} as const;
type EventRow = Prisma.CalendarEventGetPayload<{ select: typeof eventSelect }>;

function dateOnly(value: Date): string { return value.toISOString().slice(0, 10); }
function asDate(value: string): Date { return new Date(`${value}T00:00:00Z`); }

// A local date and time that does not exist, or happens twice, because the
// clocks change is refused rather than silently moved.
function instant(date: string, time: string, timezone: string): Date {
  return new Date(Temporal.ZonedDateTime.from(`${date}T${time}[${timezone}]`, { disambiguation: "reject" }).epochMilliseconds);
}

// The stored form of a draft. Throws RangeError for a missing or repeated local time.
export function eventColumns(draft: EventDraft) {
  const timezone = canonicalTimezone(draft.timezone)!;
  const base = { title: draft.title, notes: draft.notes, allDay: draft.allDay, startDate: asDate(draft.startDate), lastDate: asDate(draft.endDate), timezone };
  if (draft.allDay) { return { ...base, startTime: null, endTime: null, startAt: null, endAt: null }; }
  const startAt = instant(draft.startDate, draft.startTime!, timezone);
  const endAt = instant(draft.endDate, draft.endTime!, timezone);
  if (endAt <= startAt) { throw new RangeError("The event must end after it starts."); }
  return { ...base, startTime: draft.startTime, endTime: draft.endTime, startAt, endAt };
}

export function publicEvent(row: EventRow): CalendarEventRecord {
  return {
    id: row.id, title: row.title, notes: row.notes, allDay: row.allDay, startDate: dateOnly(row.startDate), endDate: dateOnly(row.lastDate),
    startTime: row.startTime, endTime: row.endTime, timezone: row.timezone, startAt: row.startAt?.toISOString() ?? null, endAt: row.endAt?.toISOString() ?? null, version: row.version,
  };
}

// Events touching any day from `from` to `to` (inclusive local dates).
export function eventsBetween(userId: string, from: string, to: string): Prisma.CalendarEventWhereInput {
  return { userId, startDate: { lte: asDate(to) }, lastDate: { gte: asDate(from) } };
}

// Earliest first; on the same day all-day events lead, then by start time.
export function compareEvents(left: CalendarEventRecord, right: CalendarEventRecord): number {
  if (left.startDate !== right.startDate) { return left.startDate < right.startDate ? -1 : 1; }
  if (left.allDay !== right.allDay) { return left.allDay ? -1 : 1; }
  const a = left.startAt ?? ""; const b = right.startAt ?? "";
  if (a !== b) { return a < b ? -1 : 1; }
  return left.title.localeCompare(right.title) || left.id.localeCompare(right.id);
}
