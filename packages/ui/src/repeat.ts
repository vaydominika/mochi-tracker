import type { CalendarEventRecord, RepeatRule, TaskRecord } from "@mochi/api-contracts";

// 1 January 2024 was a Monday, so ISO weekday n is that date plus n - 1 days.
function weekdayName(day: number, width: "short" | "long") {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: width }).format(new Date(Date.UTC(2024, 0, day)));
}
export function weekdayLabel(day: number) { return weekdayName(day, "long"); }
export function weekdayShort(day: number) { return weekdayName(day, "short"); }
// ISO weekdays in display order for the saved week start (0 = Sunday first).
export function weekOrder(weekStart: number) { return weekStart === 0 ? [7, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 7]; }
export function ordinal(day: number) {
  const tens = day % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : ["th", "st", "nd", "rd"][day % 10] ?? "th";
  return `${day}${suffix}`;
}
function plural(count: number, unit: string) { return count === 1 ? unit : `${count} ${unit}s`; }

// Plain words for a rule, such as "Every day" or "Every 2 weeks on Mon and Thu".
export function repeatLabel(repeat: RepeatRule & { start: string }) {
  const start = new Date(`${repeat.start}T12:00:00Z`);
  const every = (unit: string) => `Every ${plural(repeat.interval, unit)}`;
  if (repeat.frequency === "daily") { return every("day"); }
  if (repeat.frequency === "weekly") {
    if (repeat.flexible) { return repeat.interval === 1 ? "Any day, every week" : `Any day, every ${repeat.interval} weeks`; }
    if (repeat.weekdays.length === 7 && repeat.interval === 1) { return "Every day of the week"; }
    const days = repeat.weekdays.map(weekdayShort);
    const list = days.length > 1 ? `${days.slice(0, -1).join(", ")} and ${days.at(-1)}` : days[0];
    return `${every("week")} on ${list}`;
  }
  if (repeat.frequency === "monthly") {
    if (repeat.flexible) { return repeat.interval === 1 ? "Any day, every month" : `Any day, every ${repeat.interval} months`; }
    return `${every("month")} on the ${ordinal(start.getUTCDate())}`;
  }
  return `${every("year")} on ${new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long" }).format(start)}`;
}

// Whether a task's shown occurrence is an any-day-this-week or month one.
export function isFlexible(task: TaskRecord) { return Boolean(task.repeat?.flexible); }

// "the second Tuesday" or "the last Friday" for a start date; null when the
// rule cannot apply (a fifth weekday, or not the last of its weekday).
export function weekdayOfMonth(startDate: string, on: "weekday" | "last-weekday"): string | null {
  const start = new Date(`${startDate}T12:00:00Z`);
  const day = start.getUTCDate();
  const monthDays = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate();
  const name = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long" }).format(start);
  if (on === "last-weekday") { return day + 7 > monthDays ? `the last ${name}` : null; }
  return day <= 28 ? `the ${["first", "second", "third", "fourth"][Math.ceil(day / 7) - 1]} ${name}` : null;
}

// Plain words for a repeating event, such as "Every week on Tue at 09:00 and 19:00".
export function eventRepeatLabel(event: Pick<CalendarEventRecord, "repeat">) {
  const repeat = event.repeat;
  if (!repeat) { return "Doesn’t repeat"; }
  const isoDay = new Date(`${repeat.startDate}T12:00:00Z`).getUTCDay() || 7;
  const weekdays = repeat.frequency === "weekly" && repeat.weekdays.length === 0 ? [isoDay] : repeat.weekdays;
  const every = repeat.interval === 1 ? `Every ${repeat.frequency === "monthly" ? "month" : "year"}` : `Every ${repeat.interval} ${repeat.frequency === "monthly" ? "months" : "years"}`;
  const month = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "long" }).format(new Date(`${repeat.startDate}T12:00:00Z`));
  const weekday = repeat.on !== "date" && (repeat.frequency === "monthly" || repeat.frequency === "yearly") ? weekdayOfMonth(repeat.startDate, repeat.on) : null;
  const words = weekday ? `${every} on ${weekday}${repeat.frequency === "yearly" ? ` of ${month}` : ""}` : repeatLabel({ ...repeat, weekdays, flexible: false, missed: "keep", start: repeat.startDate });
  const times = repeat.times.length > 1 ? ` at ${repeat.times.slice(0, -1).join(", ")} and ${repeat.times.at(-1)}` : "";
  return words + times;
}
