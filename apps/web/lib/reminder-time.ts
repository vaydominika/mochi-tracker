import { Temporal } from "@js-temporal/polyfill";
import { allDayReminderTime, canonicalTimezone } from "@mochi/api-contracts";

// Pure reminder timing: no database or clock. A timed occurrence is reminded
// the chosen minutes before its due instant; an all-day one counts back from
// 09:00 on its local day (a missing 09:00 on a clock-change day moves forward).
export type ReminderTarget = { dueAt: Date | null; dueDate: Date | null; timezone: string | null };

export function reminderFireAt(target: ReminderTarget, minutesBefore: number): Date | null {
  if (target.dueAt) { return new Date(target.dueAt.getTime() - minutesBefore * 60000); }
  if (!target.dueDate || !target.timezone) { return null; }
  const timezone = canonicalTimezone(target.timezone);
  if (!timezone) { return null; }
  const day = target.dueDate.toISOString().slice(0, 10);
  const morning = Temporal.PlainDateTime.from(`${day}T${allDayReminderTime}`).toZonedDateTime(timezone, { disambiguation: "later" });
  return new Date(morning.epochMilliseconds - minutesBefore * 60000);
}

/** The gentle line under a reminder's title. */
export function reminderBody(minutesBefore: number, dueTime: string | null): string {
  if (!dueTime) { return minutesBefore >= 1440 ? "Tomorrow, whenever suits." : "Today, whenever suits."; }
  if (minutesBefore === 0) { return `It’s time · ${dueTime}`; }
  if (minutesBefore >= 1440) { return `Tomorrow at ${dueTime}`; }
  if (minutesBefore >= 60) { return `In ${minutesBefore / 60} hour${minutesBefore === 60 ? "" : "s"} · ${dueTime}`; }
  return `In ${minutesBefore} minutes · ${dueTime}`;
}

/** Whether a reminder time has come, within the grace window after it. */
export function isDue(fireAt: Date, now: Date, graceMs: number): boolean {
  return fireAt.getTime() <= now.getTime() && fireAt.getTime() > now.getTime() - graceMs;
}
