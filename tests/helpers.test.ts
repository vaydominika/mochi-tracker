import assert from "node:assert/strict";
import { test } from "node:test";
import { pushSubscriptionSchema, reminderLabel, stickyDraftSchema, taskCommandSchema, taskDraftSchema } from "@mochi/api-contracts";
import { isDue, reminderBody, reminderFireAt } from "../apps/web/lib/reminder-time";
import { parseAccountCommand } from "../apps/desktop/electron/security.cts";

const base = { title: "Groceries", notes: "", priority: "normal", categoryId: null, dueDate: "2026-12-14", dueTime: "18:30", timezone: "Europe/Budapest", repeat: null } as const;

test("a timed reminder comes the chosen minutes before the task is due", () => {
  const dueAt = new Date("2026-12-14T17:30:00Z");
  assert.equal(reminderFireAt({ dueAt, dueDate: null, timezone: "Europe/Budapest" }, 0)?.toISOString(), "2026-12-14T17:30:00.000Z");
  assert.equal(reminderFireAt({ dueAt, dueDate: null, timezone: "Europe/Budapest" }, 15)?.toISOString(), "2026-12-14T17:15:00.000Z");
  assert.equal(reminderFireAt({ dueAt, dueDate: null, timezone: "Europe/Budapest" }, 1440)?.toISOString(), "2026-12-13T17:30:00.000Z");
});

test("an all-day reminder counts back from 09:00 on the task's own day", () => {
  const dueDate = new Date("2026-12-14T00:00:00Z");
  // 09:00 in Budapest in winter is 08:00 UTC.
  assert.equal(reminderFireAt({ dueAt: null, dueDate, timezone: "Europe/Budapest" }, 0)?.toISOString(), "2026-12-14T08:00:00.000Z");
  assert.equal(reminderFireAt({ dueAt: null, dueDate, timezone: "Europe/Budapest" }, 1440)?.toISOString(), "2026-12-13T08:00:00.000Z");
  assert.equal(reminderFireAt({ dueAt: null, dueDate: null, timezone: null }, 0), null);
});

test("a reminder is due once its time has come, but not long after", () => {
  const fireAt = new Date("2026-12-14T08:00:00Z");
  const grace = 15 * 60000;
  assert.equal(isDue(fireAt, new Date("2026-12-14T07:59:59Z"), grace), false);
  assert.equal(isDue(fireAt, new Date("2026-12-14T08:00:00Z"), grace), true);
  assert.equal(isDue(fireAt, new Date("2026-12-14T08:14:59Z"), grace), true);
  assert.equal(isDue(fireAt, new Date("2026-12-14T08:15:00Z"), grace), false);
});

test("reminder words stay short and kind", () => {
  assert.equal(reminderBody(0, "18:30"), "It’s time · 18:30");
  assert.equal(reminderBody(15, "18:30"), "In 15 minutes · 18:30");
  assert.equal(reminderBody(60, "18:30"), "In 1 hour · 18:30");
  assert.equal(reminderBody(1440, "18:30"), "Tomorrow at 18:30");
  assert.equal(reminderBody(0, null), "Today, whenever suits.");
  assert.equal(reminderLabel(1440, false), "The day before, at 9:00");
  assert.equal(reminderLabel(120, true), "2 hours before");
});

test("reminders need a day, come from the known choices and are listed once", () => {
  assert.ok(taskDraftSchema.safeParse({ ...base, reminders: [0, 15, 1440] }).success);
  assert.equal(taskDraftSchema.safeParse({ ...base, reminders: [7] }).success, false);
  assert.equal(taskDraftSchema.safeParse({ ...base, reminders: [15, 0] }).success, false);
  assert.equal(taskDraftSchema.safeParse({ ...base, reminders: [0, 5, 15, 30] }).success, false);
  assert.equal(taskDraftSchema.safeParse({ ...base, dueDate: null, dueTime: null, timezone: null, reminders: [0] }).success, false);
  // Older clients send none, which keeps what the task has.
  const parsed = taskDraftSchema.parse(base);
  assert.equal(parsed.reminders, undefined);
  assert.equal(parsed.steps, undefined);
});

test("steps are short, at most 30, and each listed once", () => {
  const id = "5b0f5c1e-6a4b-4d8e-9f3a-2c1d0e9b8a7f";
  assert.ok(taskDraftSchema.safeParse({ ...base, steps: [{ title: "Oat milk", done: false }, { id, title: "Bread", done: true }] }).success);
  assert.equal(taskDraftSchema.safeParse({ ...base, steps: [{ title: "  ", done: false }] }).success, false);
  assert.equal(taskDraftSchema.safeParse({ ...base, steps: [{ id, title: "A", done: false }, { id, title: "B", done: false }] }).success, false);
  assert.equal(taskDraftSchema.safeParse({ ...base, steps: Array.from({ length: 31 }, (_, index) => ({ title: `Step ${index}`, done: false })) }).success, false);
});

test("stickies and push subscriptions are checked at the boundary", () => {
  assert.ok(stickyDraftSchema.safeParse({ text: "Film: Totoro", color: "lemon" }).success);
  assert.equal(stickyDraftSchema.safeParse({ text: "", color: "lemon" }).success, false);
  assert.equal(stickyDraftSchema.safeParse({ text: "Hi", color: "neon" }).success, false);
  const keys = { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" };
  assert.ok(pushSubscriptionSchema.safeParse({ endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys }).success);
  assert.equal(pushSubscriptionSchema.safeParse({ endpoint: "http://example.test/push", keys }).success, false);
  assert.equal(taskCommandSchema.safeParse({ kind: "my-week", weeksAgo: 53 }).success, false);
});

test("the desktop app lets through the new helpers but not the reminder feed", () => {
  const sticky = { kind: "create-sticky", commandId: "5b0f5c1e-6a4b-4d8e-9f3a-2c1d0e9b8a7f", draft: { text: "Hi", color: "lemon" } };
  assert.deepEqual(parseAccountCommand({ action: "tasks", command: sticky }), { action: "tasks", command: sticky });
  assert.deepEqual(parseAccountCommand({ action: "test-notification" }), { action: "test-notification" });
  assert.throws(() => parseAccountCommand({ action: "tasks", command: { kind: "create-sticky", commandId: "x", draft: { text: "Hi", color: "lemon", owner: "someone" } } }));
  assert.throws(() => parseAccountCommand({ action: "tasks", command: { kind: "desktop-reminders", deviceId: "5b0f5c1e-6a4b-4d8e-9f3a-2c1d0e9b8a7f" } }));
  assert.throws(() => parseAccountCommand({ action: "test-notification", extra: true }));
});
