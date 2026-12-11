import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { eventDraftSchema, taskCommandSchema, validCalendarRange, type EventDraft } from "@mochi/api-contracts";
import { slotsBetween } from "../apps/web/lib/recurrence";
import { parseAccountCommand } from "../apps/desktop/electron/security.cts";

const draft: EventDraft = { title: "Coffee with Anna", notes: "", allDay: false, startDate: "2026-12-11", endDate: "2026-12-11", startTime: "16:00", endTime: "17:00", timezone: "Europe/Budapest" };
test("event drafts need sensible dates and times and reject owner injection", () => {
  assert.equal(eventDraftSchema.safeParse(draft).success, true);
  assert.equal(eventDraftSchema.safeParse({ ...draft, allDay: true, startTime: null, endTime: null, endDate: "2026-12-13" }).success, true);
  // An evening that runs past midnight is fine; ending before it starts is not.
  assert.equal(eventDraftSchema.safeParse({ ...draft, endDate: "2026-12-12", endTime: "01:00" }).success, true);
  for (const value of [{ ...draft, userId: "forged" }, { ...draft, title: " " }, { ...draft, endTime: "16:00" }, { ...draft, endDate: "2026-12-10" }, { ...draft, allDay: true }, { ...draft, endTime: null },
    { ...draft, startDate: "2026-02-30" }, { ...draft, endDate: "2027-12-12" }, { ...draft, timezone: "Mars/Base" }, { ...draft, startTime: "24:00" }]) {
    assert.equal(eventDraftSchema.safeParse(value).success, false, JSON.stringify(value));
  }
});
test("calendar ranges run forwards for at most six weeks", () => {
  assert.equal(validCalendarRange("2026-11-30", "2027-01-10"), true);
  assert.equal(validCalendarRange("2026-11-30", "2027-01-11"), false);
  assert.equal(validCalendarRange("2026-12-02", "2026-12-01"), false);
  assert.equal(taskCommandSchema.safeParse({ kind: "calendar", from: "2026-12-01", to: "2026-12-31", userId: "forged" }).success, false);
});
test("desktop calendar commands are fixed-purpose and cannot inject owners", () => {
  const command = { kind: "create-event", commandId: randomUUID(), draft };
  assert.deepEqual(parseAccountCommand({ action: "tasks", command }), { action: "tasks", command });
  assert.deepEqual(parseAccountCommand({ action: "tasks", command: { kind: "calendar", from: "2026-12-01", to: "2026-12-31" } }).action, "tasks");
  assert.throws(() => parseAccountCommand({ action: "tasks", command: { ...command, draft: { ...draft, userId: "forged" } } }));
  assert.throws(() => parseAccountCommand({ action: "tasks", command: { kind: "delete-event", id: randomUUID(), version: 1, userId: "forged" } }));
});
test("planned repeats list only fixed days inside the range", () => {
  const weekly = { frequency: "weekly" as const, interval: 1, weekdays: [1, 4], flexible: false, start: "2026-12-01", until: null, weekStart: 1 };
  assert.deepEqual(slotsBetween(weekly, "2026-12-07", "2026-12-17").map((slot) => slot.dueDate), ["2026-12-07", "2026-12-10", "2026-12-14", "2026-12-17"]);
  assert.deepEqual(slotsBetween({ ...weekly, until: "2026-12-10" }, "2026-12-07", "2026-12-31").map((slot) => slot.dueDate), ["2026-12-07", "2026-12-10"]);
  assert.deepEqual(slotsBetween({ ...weekly, weekdays: [], flexible: true }, "2026-12-07", "2026-12-31"), []);
  assert.equal(slotsBetween({ ...weekly, frequency: "daily", weekdays: [] }, "2026-12-01", "2026-12-31", 10).length, 10);
});
test("routine previews can include any-day periods, counted on their last day", () => {
  const flexible = { frequency: "weekly" as const, interval: 1, weekdays: [], flexible: true, start: "2026-12-01", until: null, weekStart: 1 };
  assert.deepEqual(slotsBetween(flexible, "2026-12-12", "2027-12-31", 3, true).map((slot) => slot.dueDate), ["2026-12-13", "2026-12-20", "2026-12-27"]);
});
