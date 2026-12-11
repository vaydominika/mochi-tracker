import type { TaskRecord } from "@mochi/api-contracts";

// "Soonest first": what still needs doing comes first, earliest date first and,
// on the same day, timed before all-day; tasks without a date follow, and done
// or skipped tasks come last. A flexible weekly or monthly repeat counts from
// the last day of its period. Keys compare as plain strings.
export function soonestKey(record: Pick<TaskRecord, "occurrence">): string {
  const { status, dueDate, dueAt } = record.occurrence;
  const group = status === "pending" ? (dueDate ? "0" : "1") : "2";
  return `${group}|${dueDate ?? "9999-12-31"}|${dueAt ?? "~"}`;
}
// Code-unit order, not locale order, so "~" (all day) sorts after any time.
export function compareSoonest(left: Pick<TaskRecord, "occurrence">, right: Pick<TaskRecord, "occurrence">): number {
  const a = soonestKey(left); const b = soonestKey(right);
  return a < b ? -1 : a > b ? 1 : 0;
}
