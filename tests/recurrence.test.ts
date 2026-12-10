import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { taskDraftSchema, taskCommandSchema, type TaskDraft } from "@mochi/api-contracts";
import { catchUpLimit, plannedSlots, slotDueAt, type RepeatPlan } from "../apps/web/lib/recurrence";
import { parseAccountCommand } from "../apps/desktop/electron/security.cts";

const plan = (fields: Partial<RepeatPlan>): RepeatPlan => ({ frequency: "daily", interval: 1, weekdays: [], flexible: false, start: "2026-12-01", until: null, weekStart: 1, ...fields });
const keys = (result: ReturnType<typeof plannedSlots>) => [...result.past.map((slot) => slot.key), result.next?.key ?? "end"];

test("daily repeats make one occurrence a day and the next one ahead", () => {
  assert.deepEqual(keys(plannedSlots(plan({}), "2026-12-08", "2026-12-10")), ["d:2026-12-08", "d:2026-12-09", "d:2026-12-10", "d:2026-12-11"]);
  // Every 3 days stays anchored to the start date, not to when it was looked at.
  assert.deepEqual(keys(plannedSlots(plan({ interval: 3 }), "2026-12-10", "2026-12-10")), ["d:2026-12-10", "d:2026-12-13"]);
  assert.deepEqual(keys(plannedSlots(plan({ interval: 3 }), "2026-12-11", "2026-12-12")), ["d:2026-12-13"]);
  // A start in the future creates only that first occurrence.
  assert.deepEqual(keys(plannedSlots(plan({ start: "2027-01-05" }), "2027-01-05", "2026-12-10")), ["d:2027-01-05"]);
});

test("a long absence catches up only a bounded number of repeats", () => {
  const result = plannedSlots(plan({ start: "2025-01-01" }), "2025-01-01", "2026-12-10");
  assert.equal(result.past.length, catchUpLimit);
  assert.equal(result.past.at(-1)?.key, "d:2026-12-10"); assert.equal(result.next?.key, "d:2026-12-11");
});

test("weekly repeats use chosen weekdays in anchored weeks", () => {
  // 10 Dec 2026 is a Thursday. Monday and Thursday, every week.
  const weekly = plan({ frequency: "weekly", weekdays: [1, 4], start: "2026-12-01" });
  assert.deepEqual(keys(plannedSlots(weekly, "2026-12-01", "2026-12-10")), ["d:2026-12-03", "d:2026-12-07", "d:2026-12-10", "d:2026-12-14"]);
  // Every other week, counted from the week holding the start date.
  const fortnightly = plan({ frequency: "weekly", interval: 2, weekdays: [1], start: "2026-11-30" });
  assert.deepEqual(keys(plannedSlots(fortnightly, "2026-12-08", "2026-12-20")), ["d:2026-12-14", "d:2026-12-28"]);
  // A Sunday week start keeps Sunday in the same week as the following Monday.
  const sunday = plan({ frequency: "weekly", interval: 2, weekdays: [1, 7], start: "2026-12-06", weekStart: 7 });
  assert.deepEqual(keys(plannedSlots(sunday, "2026-12-06", "2026-12-08")), ["d:2026-12-06", "d:2026-12-07", "d:2026-12-20"]);
});

test("weekly and monthly any-day repeats cover their period and are due at its end", () => {
  const week = plannedSlots(plan({ frequency: "weekly", flexible: true, start: "2026-12-09" }), "2026-12-09", "2026-12-10");
  // The first week is trimmed to the start date; later weeks are whole.
  assert.deepEqual(week.past, [{ key: "w:2026-12-07", windowStart: "2026-12-09", dueDate: "2026-12-13" }]);
  assert.deepEqual(week.next, { key: "w:2026-12-14", windowStart: "2026-12-14", dueDate: "2026-12-20" });
  const month = plannedSlots(plan({ frequency: "monthly", flexible: true, start: "2026-11-15", until: "2027-01-10" }), "2026-12-01", "2026-12-10");
  assert.deepEqual(month.past, [{ key: "m:2026-12", windowStart: "2026-12-01", dueDate: "2026-12-31" }]);
  // The end date trims the last month.
  assert.deepEqual(month.next, { key: "m:2027-01", windowStart: "2027-01-01", dueDate: "2027-01-10" });
});

test("month ends and leap days fall back without losing the nominal day", () => {
  const monthly = plan({ frequency: "monthly", start: "2028-01-31" });
  assert.deepEqual(keys(plannedSlots(monthly, "2028-01-31", "2028-04-01")), ["d:2028-01-31", "d:2028-02-29", "d:2028-03-31", "d:2028-04-30"]);
  assert.deepEqual(keys(plannedSlots(monthly, "2029-02-01", "2029-02-01")), ["d:2029-02-28"]);
  const yearly = plan({ frequency: "yearly", start: "2028-02-29" });
  assert.deepEqual(keys(plannedSlots(yearly, "2029-01-01", "2029-03-01")), ["d:2029-02-28", "d:2030-02-28"]);
  assert.deepEqual(keys(plannedSlots(yearly, "2031-03-01", "2031-03-01")), ["d:2032-02-29"]);
});

test("an end date stops the series", () => {
  const ending = plan({ until: "2026-12-11" });
  assert.deepEqual(keys(plannedSlots(ending, "2026-12-10", "2026-12-10")), ["d:2026-12-10", "d:2026-12-11"]);
  assert.deepEqual(keys(plannedSlots(ending, "2026-12-12", "2026-12-12")), ["end"]);
});

test("clock changes move a missing time forward and use the earlier of a repeated one", () => {
  assert.equal(slotDueAt("2026-03-29", "02:30", "Europe/Budapest")?.toISOString(), "2026-03-29T01:30:00.000Z");
  assert.equal(slotDueAt("2026-10-25", "02:30", "Europe/Budapest")?.toISOString(), "2026-10-25T00:30:00.000Z");
  assert.equal(slotDueAt("2026-07-01", "08:00", "Europe/Budapest")?.toISOString(), "2026-07-01T06:00:00.000Z");
  assert.equal(slotDueAt("2026-07-01", null, "Europe/Budapest"), null);
});

const draft: TaskDraft = { title: "Water the plants", notes: "", priority: "normal", categoryId: null, dueDate: "2026-12-10", dueTime: null, timezone: "UTC", repeat: null };
const rule = { frequency: "weekly", interval: 1, weekdays: [1, 4], flexible: false, until: null, missed: "keep" } as const;
test("repeat rules in drafts are bounded and self-consistent", () => {
  assert.equal(taskDraftSchema.safeParse({ ...draft, repeat: rule }).success, true);
  // Older clients that send no repeat still make a one-off task.
  const legacy: Partial<TaskDraft> = { ...draft }; delete legacy.repeat;
  assert.equal(taskDraftSchema.parse(legacy).repeat, null);
  for (const repeat of [
    { ...rule, interval: 0 }, { ...rule, interval: 100 }, { ...rule, weekdays: [4, 1] }, { ...rule, weekdays: [1, 1] }, { ...rule, weekdays: [8] },
    { ...rule, frequency: "daily" }, { ...rule, frequency: "daily", weekdays: [], flexible: true }, { ...rule, flexible: true },
    { ...rule, until: "2026-12-09" }, { ...rule, missed: "carry" }, { ...rule, userId: "forged" },
  ]) { assert.equal(taskDraftSchema.safeParse({ ...draft, repeat }).success, false, JSON.stringify(repeat)); }
  assert.equal(taskDraftSchema.safeParse({ ...draft, dueDate: null, timezone: null, repeat: rule }).success, false);
  assert.equal(taskDraftSchema.safeParse({ ...draft, dueTime: "09:00", repeat: { ...rule, weekdays: [], flexible: true } }).success, false);
});

test("skip and completion commands name one occurrence and pass the desktop bridge", () => {
  const id = randomUUID(); const occurrenceId = randomUUID();
  assert.equal(taskCommandSchema.safeParse({ kind: "complete-task", id, occurrenceId, completed: true }).success, true);
  assert.equal(taskCommandSchema.safeParse({ kind: "skip-task", id, occurrenceId }).success, true);
  for (const value of [{ kind: "skip-task", id }, { kind: "skip-task", id, occurrenceId: "nope" }, { kind: "skip-task", id, occurrenceId, userId: "forged" }]) { assert.equal(taskCommandSchema.safeParse(value).success, false); }
  const command = { kind: "skip-task", id, occurrenceId };
  assert.deepEqual(parseAccountCommand({ action: "tasks", command }), { action: "tasks", command });
  const create = { kind: "create-task", commandId: randomUUID(), draft: { ...draft, repeat: rule } };
  assert.deepEqual(parseAccountCommand({ action: "tasks", command: create }), { action: "tasks", command: create });
  assert.throws(() => parseAccountCommand({ action: "tasks", command: { ...command, completed: true, userId: "forged" } }));
});
