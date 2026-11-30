import { Temporal } from "@js-temporal/polyfill";
import type { TaskDraft } from "@mochi/api-contracts";
import { canonicalTimezone } from "@mochi/api-contracts";

export function taskDue(draft: TaskDraft) {
  if (!draft.dueDate) { return { dueDate: null, dueTime: null, timezone: null, dueAt: null }; }
  const timezone = canonicalTimezone(draft.timezone!)!;
  const date = Temporal.PlainDate.from(draft.dueDate);
  if (!date.toZonedDateTime(timezone).toPlainDate().equals(date)) { throw new RangeError("This local calendar date does not exist."); }
  // Do not silently choose a repeated time or shift a nonexistent local time.
  // Recurrence/DST policies remain separate, later decisions.
  const dueAt = draft.dueTime ? new Date(Temporal.ZonedDateTime.from(`${draft.dueDate}T${draft.dueTime}[${timezone}]`, { disambiguation: "reject" }).epochMilliseconds) : null;
  return { dueDate: new Date(`${draft.dueDate}T00:00:00Z`), dueTime: draft.dueTime, timezone, dueAt };
}
