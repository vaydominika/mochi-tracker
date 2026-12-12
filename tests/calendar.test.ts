import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { eventDraftSchema, taskCommandSchema, validCalendarRange, type EventDraft } from "@mochi/api-contracts";
import { slotsBetween } from "../apps/web/lib/recurrence";
import { eventColumns, eventInstances, isOccurrence } from "../apps/web/lib/calendar";
import { parseAccountCommand } from "../apps/desktop/electron/security.cts";

const draft: EventDraft = { title: "Coffee with Anna", notes: "", allDay: false, startDate: "2026-12-11", endDate: "2026-12-11", startTime: "16:00", endTime: "17:00", timezone: "Europe/Budapest", repeat: null };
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

const weekly = { frequency: "weekly" as const, interval: 1, weekdays: [], until: null, times: [], on: "date" as const };
test("repeating events need a rule that fits the event", () => {
  for (const value of [{ ...draft, repeat: weekly }, { ...draft, repeat: { ...weekly, frequency: "daily" as const } }, { ...draft, repeat: { ...weekly, weekdays: [1, 3, 5] } },
    { ...draft, startTime: "09:00", endTime: "09:30", repeat: { ...weekly, frequency: "daily" as const, times: ["09:00", "13:00", "19:00"] } },
    // A night shift that runs past midnight can still repeat every day.
    { ...draft, startTime: "22:00", endDate: "2026-12-12", endTime: "06:00", repeat: { ...weekly, frequency: "daily" as const } }]) {
    assert.equal(eventDraftSchema.safeParse(value).success, true, JSON.stringify(value));
  }
  // An older client sends no repeat at all.
  const older: Partial<EventDraft> = { ...draft }; delete older.repeat;
  assert.equal(eventDraftSchema.parse(older).repeat, null);
  for (const value of [{ ...draft, repeat: { ...weekly, frequency: "monthly" as const, weekdays: [1] } }, { ...draft, repeat: { ...weekly, weekdays: [3, 1] } },
    { ...draft, repeat: { ...weekly, until: "2026-12-10" } }, { ...draft, repeat: { ...weekly, interval: 0 } },
    // Lasting longer than the gap to the next repeat would overlap it.
    { ...draft, allDay: true, startTime: null, endTime: null, endDate: "2026-12-12", repeat: { ...weekly, frequency: "daily" as const } },
    { ...draft, allDay: true, startTime: null, endTime: null, endDate: "2026-12-12", repeat: { ...weekly, weekdays: [5, 6] } },
    { ...draft, repeat: { ...weekly, times: ["16:00"] } }, { ...draft, repeat: { ...weekly, times: ["10:00", "16:00"] } }, { ...draft, repeat: { ...weekly, times: ["16:00", "16:00"] } },
    { ...draft, repeat: { ...weekly, times: ["16:00", "16:30"] } }, { ...draft, allDay: true, startTime: null, endTime: null, repeat: { ...weekly, times: ["16:00", "18:00"] } },
    { ...draft, repeat: { ...weekly, times: ["16:00", "17:00", "18:00", "19:00", "20:00", "21:00", "22:00"] } }]) {
    assert.equal(eventDraftSchema.safeParse(value).success, false, JSON.stringify(value));
  }
});
function row(value: EventDraft, skipped: string[] = []) {
  return { id: randomUUID(), version: 1, ...eventColumns(value, 1), skippedOccurrences: skipped, changes: [] };
}
test("repeating events expand into the range, keep local times across clock changes and skip removed repeats", () => {
  const monthly = row({ ...draft, startDate: "2027-01-31", endDate: "2027-01-31", repeat: { ...weekly, frequency: "monthly" } });
  assert.deepEqual(eventInstances(monthly, "2027-02-01", "2027-03-31", 50).map((event) => event.startDate), ["2027-02-28", "2027-03-31"]);
  // 16:00 in Budapest is 15:00 UTC in winter and 14:00 UTC in summer.
  const daily = row({ ...draft, startDate: "2027-03-27", endDate: "2027-03-27", repeat: { ...weekly, frequency: "daily", until: "2027-03-29" } }, ["2027-03-29"]);
  assert.deepEqual(eventInstances(daily, "2027-03-01", "2027-03-31", 50).map((event) => [event.occurrence, event.startAt, event.endTime]), [["2027-03-27", "2027-03-27T15:00:00.000Z", "17:00"], ["2027-03-28", "2027-03-28T14:00:00.000Z", "17:00"]]);
  // A repeat that started before the range but lasts into it is shown.
  const overnight = row({ ...draft, startTime: "22:00", endDate: "2026-12-12", endTime: "06:00", repeat: { ...weekly, frequency: "daily" } });
  assert.deepEqual(eventInstances(overnight, "2026-12-20", "2026-12-20", 50).map((event) => [event.startDate, event.endDate]), [["2026-12-19", "2026-12-20"], ["2026-12-20", "2026-12-21"]]);
  const several = row({ ...draft, startTime: "09:00", endTime: "09:15", repeat: { ...weekly, frequency: "daily", times: ["09:00", "19:00"] } }, ["2026-12-12@19:00"]);
  assert.deepEqual(eventInstances(several, "2026-12-12", "2026-12-12", 50).map((event) => [event.occurrence, event.startTime, event.endTime]), [["2026-12-12@09:00", "09:00", "09:15"]]);
  assert.equal(isOccurrence(several, "2026-12-13@19:00"), true);
  assert.equal(isOccurrence(several, "2026-12-13"), false);
  assert.equal(isOccurrence(several, "2026-12-13@12:00"), false);
  assert.equal(isOccurrence(several, "2026-12-10@09:00"), false);
  assert.equal(eventInstances(row(draft), "2026-12-11", "2026-12-11", 50)[0]!.occurrence, null);
});

test("a repeat changed on its own shows on its new day, in place of the rule's", () => {
  const daily = row({ ...draft, startDate: "2026-12-14", endDate: "2026-12-14", repeat: { ...weekly, frequency: "daily" } });
  const moved = { occurrence: "2026-12-15", title: "Coffee, later", notes: "", allDay: false, startDate: new Date("2026-12-20T00:00:00Z"), lastDate: new Date("2026-12-20T00:00:00Z"), startTime: "18:00", endTime: "19:00", startAt: new Date("2026-12-20T17:00:00Z"), endAt: new Date("2026-12-20T18:00:00Z") };
  const withChange = { ...daily, changes: [moved] };
  assert.deepEqual(eventInstances(withChange, "2026-12-14", "2026-12-16", 50).map((event) => event.occurrence), ["2026-12-14", "2026-12-16"]);
  const shown = eventInstances(withChange, "2026-12-20", "2026-12-20", 50);
  assert.deepEqual(shown.map((event) => [event.occurrence, event.title, event.startTime, event.changed]), [["2026-12-20", "Coffee with Anna", "16:00", false], ["2026-12-15", "Coffee, later", "18:00", true]]);
  // A removed repeat stays removed even if it was changed before.
  assert.equal(eventInstances({ ...withChange, skippedOccurrences: ["2026-12-15"] }, "2026-12-20", "2026-12-20", 50).length, 1);
});

test("monthly and yearly events can repeat on a weekday of the month", () => {
  // 7 December 2026 is the first Monday of December; 25 December 2026 is the last Friday.
  const firstMonday = { ...draft, startDate: "2026-12-07", endDate: "2026-12-07", repeat: { ...weekly, frequency: "monthly" as const, on: "weekday" as const } };
  assert.equal(eventDraftSchema.safeParse(firstMonday).success, true);
  assert.deepEqual(eventInstances(row(firstMonday), "2026-12-01", "2027-03-31", 50).map((event) => event.startDate), ["2026-12-07", "2027-01-04", "2027-02-01", "2027-03-01"]);
  const lastFriday = { ...draft, startDate: "2026-12-25", endDate: "2026-12-25", repeat: { ...weekly, frequency: "monthly" as const, interval: 2, on: "last-weekday" as const } };
  assert.deepEqual(eventInstances(row(lastFriday), "2026-12-01", "2027-05-31", 50).map((event) => event.startDate), ["2026-12-25", "2027-02-26", "2027-04-30"]);
  // The last Sunday of March, when the clocks go forward in Europe.
  const clocks = { ...draft, allDay: true, startTime: null, endTime: null, startDate: "2026-03-29", endDate: "2026-03-29", repeat: { ...weekly, frequency: "yearly" as const, on: "last-weekday" as const } };
  assert.deepEqual(eventInstances(row(clocks), "2027-03-01", "2027-03-31", 50).map((event) => event.startDate), ["2027-03-28"]);
  assert.equal(isOccurrence(row(clocks), "2028-03-26"), true);
  for (const value of [{ ...firstMonday, repeat: { ...firstMonday.repeat, frequency: "weekly" as const } }, { ...firstMonday, startDate: "2026-12-29", endDate: "2026-12-29" },
    { ...lastFriday, startDate: "2026-12-18", endDate: "2026-12-18" }]) {
    assert.equal(eventDraftSchema.safeParse(value).success, false, JSON.stringify(value));
  }
});
