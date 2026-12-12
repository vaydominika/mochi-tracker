import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { taskDraftSchema, taskCommandSchema, type TaskDraft } from "@mochi/api-contracts";
import { taskDue } from "../apps/web/lib/task-due";
import { compareSoonest } from "../apps/web/lib/task-order";
import { parseAccountCommand } from "../apps/desktop/electron/security.cts";

const draft: TaskDraft = { title: "A small task", notes: "", priority: "normal", categoryId: null, dueDate: null, dueTime: null, timezone: null, repeat: null };
test("task contracts reject owner injection, invalid calendar dates and inconsistent due intent", () => {
  assert.equal(taskDraftSchema.safeParse(draft).success, true);
  for (const value of [{ ...draft, userId: "forged" }, { ...draft, title: "  " }, { ...draft, title: "x".repeat(201) }, { ...draft, dueDate: "2026-02-30", timezone: "UTC" }, { ...draft, dueTime: "12:00" }, { ...draft, dueDate: "2026-01-01" }, { ...draft, notes: "x".repeat(4001) }]) { assert.equal(taskDraftSchema.safeParse(value).success, false); }
  assert.equal(taskCommandSchema.safeParse({ kind: "delete-task", id: randomUUID(), version: 0 }).success, false);
});
test("completion commands only name the task and the wanted done state", () => {
  const id = randomUUID();
  assert.equal(taskCommandSchema.safeParse({ kind: "complete-task", id, completed: true }).success, true);
  assert.equal(taskCommandSchema.safeParse({ kind: "complete-task", id, completed: false }).success, true);
  for (const value of [{ kind: "complete-task", id }, { kind: "complete-task", id, completed: "yes" }, { kind: "complete-task", id, completed: true, userId: "forged" }, { kind: "complete-task", id, completed: true, completedAt: "2026-01-01T00:00:00.000Z" }, { kind: "complete-task", id: "not-a-task", completed: true }]) {
    assert.equal(taskCommandSchema.safeParse(value).success, false);
  }
  const command = { kind: "complete-task", id, completed: true };
  assert.deepEqual(parseAccountCommand({ action: "tasks", command }), { action: "tasks", command });
  assert.throws(() => parseAccountCommand({ action: "tasks", command: { ...command, userId: "forged" } }));
});
test("one-off due dates preserve all-day intent and reject missing/repeated local times", () => {
  assert.deepEqual(taskDue(draft), { dueDate: null, dueTime: null, timezone: null, dueAt: null });
  const allDay = taskDue({ ...draft, dueDate: "2026-03-29", timezone: "Europe/Budapest" });
  assert.equal(allDay.dueDate?.toISOString().slice(0, 10), "2026-03-29"); assert.equal(allDay.dueAt, null);
  assert.equal(taskDue({ ...draft, dueDate: "2026-03-29", dueTime: "03:30", timezone: "Europe/Budapest" }).dueAt?.toISOString(), "2026-03-29T01:30:00.000Z");
  for (const [dueDate, dueTime] of [["2026-03-29", "02:30"], ["2026-10-25", "02:30"]]) {
    assert.throws(() => taskDue({ ...draft, dueDate: dueDate!, dueTime: dueTime!, timezone: "Europe/Budapest" }));
  }
  assert.throws(() => taskDue({ ...draft, dueDate: "2011-12-30", timezone: "Pacific/Apia" }));
});
test("task IPC commands are bounded, fixed-purpose and cannot inject owners", () => {
  const command = { kind: "create-task", commandId: randomUUID(), draft };
  assert.deepEqual(parseAccountCommand({ action: "tasks", command }), { action: "tasks", command });
  for (const value of [{ action: "tasks", url: "https://evil.test", command }, { action: "tasks", command: { ...command, userId: "forged" } }, { action: "tasks", command: { ...command, draft: { ...draft, userId: "forged" } } }, { action: "tasks", command: { kind: "fetch", url: "https://evil.test" } }, { action: "tasks", command: { ...command, draft: { ...draft, notes: "x".repeat(25000) } } }]) { assert.throws(() => parseAccountCommand(value)); }
});
test("My Day and reschedule commands accept only their own fields", () => {
  const id = randomUUID();
  assert.equal(taskCommandSchema.safeParse({ kind: "my-day" }).success, true);
  assert.equal(taskCommandSchema.safeParse({ kind: "reschedule-task", id, version: 1, dueDate: "2026-12-10" }).success, true);
  for (const value of [{ kind: "my-day", timezone: "UTC" }, { kind: "my-day", date: "2026-12-10" }, { kind: "reschedule-task", id, version: 1, dueDate: "2026-02-30" }, { kind: "reschedule-task", id, version: 1, dueDate: "2101-01-01" }, { kind: "reschedule-task", id, version: 1, dueDate: "2026-12-10", dueTime: "09:00" }, { kind: "reschedule-task", id, version: 1, dueDate: "2026-12-10", userId: "forged" }]) {
    assert.equal(taskCommandSchema.safeParse(value).success, false);
  }
  assert.deepEqual(parseAccountCommand({ action: "tasks", command: { kind: "my-day" } }), { action: "tasks", command: { kind: "my-day" } });
  assert.throws(() => parseAccountCommand({ action: "tasks", command: { kind: "my-day", userId: "forged" } }));
  assert.throws(() => parseAccountCommand({ action: "tasks", command: { kind: "reschedule-task", id, version: 1, dueDate: "2026-12-10", timezone: "UTC" } }));
});
test("soonest first puts waiting dated tasks first, timed before all-day, then undated, then done", () => {
  const row = (status: "pending" | "completed" | "skipped", dueDate: string | null, dueAt: string | null) => ({ occurrence: { id: randomUUID(), windowStart: null, dueDate, dueTime: null, timezone: null, dueAt, status, completedAt: null } });
  const rows = {
    undated: row("pending", null, null), doneEarly: row("completed", "2026-01-01", null), lateAllDay: row("pending", "2026-12-14", null),
    todayAllDay: row("pending", "2026-12-12", null), todayMorning: row("pending", "2026-12-12", "2026-12-12T08:00:00.000Z"), waiting: row("pending", "2026-12-08", null), skipped: row("skipped", "2026-12-10", null),
  };
  const order = Object.entries(rows).sort(([, left], [, right]) => compareSoonest(left, right)).map(([name]) => name);
  assert.deepEqual(order, ["waiting", "todayMorning", "todayAllDay", "lateAllDay", "undated", "doneEarly", "skipped"]);
});
test("several times a day need two to six ordered times starting with the task's time", () => {
  const daily = { frequency: "daily", interval: 1, weekdays: [], flexible: false, until: null, missed: "keep" } as const;
  const base = { ...draft, dueDate: "2026-12-11", dueTime: "09:00", timezone: "UTC" };
  assert.equal(taskDraftSchema.safeParse({ ...base, repeat: { ...daily, times: ["09:00", "19:00"] } }).success, true);
  assert.deepEqual(taskDraftSchema.parse({ ...base, repeat: daily }).repeat?.times, []);
  for (const times of [["09:00"], ["19:00", "09:00"], ["10:00", "19:00"], ["09:00", "09:00"], ["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00"], ["09:00", "25:00"]]) {
    assert.equal(taskDraftSchema.safeParse({ ...base, repeat: { ...daily, times } }).success, false, times.join());
  }
  assert.equal(taskDraftSchema.safeParse({ ...base, dueTime: null, repeat: { ...daily, frequency: "weekly", flexible: true, times: ["09:00", "19:00"] } }).success, false);
});
