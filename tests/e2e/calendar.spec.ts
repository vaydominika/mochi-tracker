import { expect, test, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { taskResultSchema, type CalendarView, type EventDraft, type TaskDraft } from "@mochi/api-contracts";
import { accountRequest, fixtureEmail, signUp, testDatabase, verifiedAccount } from "./account-fixtures";

const call = (context: APIRequestContext, data: unknown) => context.post("/api/v1/tasks", { data });
const taskDraft: TaskDraft = { title: "Plan dinner", notes: "", priority: "normal", categoryId: null, dueDate: null, dueTime: null, timezone: null, repeat: null };
function day(offset = 0) { return new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10); }
function event(fields: Partial<EventDraft> = {}): EventDraft {
  return { title: "Coffee with Anna", notes: "", allDay: false, startDate: day(1), endDate: day(1), startTime: "16:00", endTime: "17:00", timezone: "UTC", repeat: null, ...fields };
}
async function createEvent(context: APIRequestContext, fields: Partial<EventDraft> = {}, commandId = randomUUID()) {
  const response = await call(context, { kind: "create-event", commandId, draft: event(fields) });
  expect(response.status()).toBe(200);
  const result = taskResultSchema.parse(await response.json());
  if (result.kind !== "event") { throw new Error("Event fixture failed."); } return result.event;
}
async function calendar(context: APIRequestContext, from: string, to: string): Promise<CalendarView> {
  const response = await call(context, { kind: "calendar", from, to });
  expect(response.status()).toBe(200); expect(response.headers()["cache-control"]).toBe("no-store");
  const result = taskResultSchema.parse(await response.json());
  if (result.kind !== "calendar") { throw new Error("Calendar failed."); } return result;
}
test.beforeEach(async () => {
  const database = await testDatabase();
  try { await database.query('DELETE FROM "RateLimit"'); } finally { await database.end(); }
});

test("events need a verified owner and valid, bounded details", async () => {
  const guest = await accountRequest(); const owner = await verifiedAccount();
  try {
    expect((await call(guest, { kind: "calendar", from: day(0), to: day(1) })).status()).toBe(401);
    await signUp(guest, fixtureEmail());
    expect((await call(guest, { kind: "create-event", commandId: randomUUID(), draft: event() })).status()).toBe(401);
    for (const draft of [event({ title: " " }), event({ endDate: day(0) }), event({ endTime: "15:00" }), event({ allDay: true }), event({ startTime: null }), event({ timezone: "Mars/Base" }), { ...event(), userId: owner.id }, event({ endDate: day(400) }), event({ notes: "x".repeat(4001) })]) {
      expect((await call(owner.context, { kind: "create-event", commandId: randomUUID(), draft })).status()).toBe(400);
    }
    for (const range of [{ from: day(0), to: day(42) }, { from: day(1), to: day(0) }, { from: "2026-02-30", to: day(0) }]) {
      expect((await call(owner.context, { kind: "calendar", ...range })).status()).toBe(400);
    }
    // 02:30 does not exist in Budapest on the morning the clocks go forward.
    const gap = await call(owner.context, { kind: "create-event", commandId: randomUUID(), draft: event({ startDate: "2026-03-29", endDate: "2026-03-29", startTime: "02:30", endTime: "04:00", timezone: "Europe/Budapest" }) });
    expect(gap.status()).toBe(400); expect((await gap.json()).code).toBe("INVALID_TIME");
    expect((await owner.context.post("/api/v1/tasks", { headers: { origin: "https://evil.example" }, data: { kind: "calendar", from: day(0), to: day(1) } })).status()).toBe(403);
  } finally { await guest.dispose(); await owner.context.dispose(); }
});

test("events stay with their owner; retries, stale edits and deletion keep the right identity", async () => {
  const a = await verifiedAccount(); const b = await verifiedAccount();
  try {
    const commandId = randomUUID();
    const first = await createEvent(a.context, {}, commandId);
    expect(first).toMatchObject({ title: "Coffee with Anna", startDate: day(1), endDate: day(1), startTime: "16:00", endTime: "17:00", timezone: "UTC", startAt: `${day(1)}T16:00:00.000Z`, endAt: `${day(1)}T17:00:00.000Z`, version: 1 });
    expect(JSON.stringify(first)).not.toContain("userId");
    // The same save sent twice makes one event; the same id with other details is refused.
    expect((await createEvent(a.context, {}, commandId)).id).toBe(first.id);
    expect((await call(a.context, { kind: "create-event", commandId, draft: event({ title: "Something else" }) })).status()).toBe(409);
    for (const command of [{ kind: "update-event", id: first.id, version: 1, draft: event({ title: "Intruder" }) }, { kind: "delete-event", id: first.id, version: 1 }]) {
      expect((await call(b.context, command)).status()).toBe(404);
    }
    expect((await calendar(b.context, day(0), day(7))).events).toEqual([]);

    const update = { kind: "update-event", id: first.id, version: 1, draft: event({ title: "Tea with Anna", allDay: true, startTime: null, endTime: null, endDate: day(3) }) };
    const saved = taskResultSchema.parse(await (await call(a.context, update)).json());
    if (saved.kind !== "event") { throw new Error("Update failed."); }
    expect(saved.event).toMatchObject({ title: "Tea with Anna", allDay: true, startTime: null, startAt: null, endDate: day(3), version: 2 });
    expect((await call(a.context, update)).status()).toBe(409);

    // A multi-day event shows on every day it covers, including from a range that starts inside it.
    expect((await calendar(a.context, day(2), day(2))).events.map((row) => row.id)).toEqual([first.id]);
    expect((await calendar(a.context, day(4), day(10))).events).toEqual([]);

    expect((await call(a.context, { kind: "delete-event", id: first.id, version: 1 })).status()).toBe(409);
    expect((await call(a.context, { kind: "delete-event", id: first.id, version: 2 })).status()).toBe(200);
    expect((await call(a.context, { kind: "delete-event", id: first.id, version: 2 })).status()).toBe(404);
    // A late retry of the original save cannot bring the deleted event back.
    expect((await call(a.context, { kind: "create-event", commandId, draft: event() })).status()).toBe(410);
    expect((await calendar(a.context, day(0), day(7))).events).toEqual([]);
    const database = await testDatabase();
    try {
      await expect(database.query('INSERT INTO "CalendarEvent" (id,"userId",title,"allDay","startDate","lastDate",timezone,"updatedAt") VALUES ($1,$2,$3,true,$4,$5,$6,NOW())', [randomUUID(), a.id, "Backwards", day(3), day(1), "UTC"])).rejects.toMatchObject({ code: "23514" });
    } finally { await database.end(); }
  } finally { await a.context.dispose(); await b.context.dispose(); }
});

test("the calendar shows tasks on their days, planned repeats ahead, and events on My Day's Coming up", async () => {
  const owner = await verifiedAccount();
  try {
    await owner.context.put("/api/v1/settings", { data: { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY" } });
    const create = async (fields: Partial<TaskDraft>) => {
      const result = taskResultSchema.parse(await (await call(owner.context, { kind: "create-task", commandId: randomUUID(), draft: { ...taskDraft, ...fields } })).json());
      if (result.kind !== "task") { throw new Error("Task fixture failed."); } return result.task;
    };
    const dentist = await create({ title: "Dentist", dueDate: day(2), dueTime: "10:15", timezone: "UTC" });
    await create({ title: "Someday" });
    const weekly = await create({ title: "Bins out", dueDate: day(0), timezone: "UTC", repeat: { frequency: "weekly", interval: 1, weekdays: [], flexible: false, until: null, missed: "keep", times: [] } });
    await create({ title: "Any day this week", dueDate: day(0), timezone: "UTC", repeat: { frequency: "weekly", interval: 1, weekdays: [], flexible: true, until: null, missed: "keep", times: [] } });
    const archived = await create({ title: "Archived", dueDate: day(2), timezone: "UTC" });
    await call(owner.context, { kind: "archive-task", id: archived.id, version: archived.version, archived: true });

    const view = await calendar(owner.context, day(0), day(27));
    expect(view.tasks.map((task) => task.title)).toEqual(["Bins out", "Dentist", "Bins out"]);
    expect(view.tasks.find((task) => task.id === dentist.id)?.occurrence.dueDate).toBe(day(2));
    // The first two repeats exist already; the rest of the range is planned.
    expect(view.planned.map((repeat) => repeat.date)).toEqual([day(14), day(21)]);
    expect(view.planned.every((repeat) => repeat.taskId === weekly.id)).toBe(true);

    await createEvent(owner.context, { title: "Later today", startDate: day(0), endDate: day(0), startTime: "23:58", endTime: "23:59" });
    await createEvent(owner.context, { title: "Long gone", startDate: day(-3), endDate: day(-3), allDay: true, startTime: null, endTime: null });
    await createEvent(owner.context, { title: "Fri trip", startDate: day(3), endDate: day(4), allDay: true, startTime: null, endTime: null });
    const myDay = taskResultSchema.parse(await (await call(owner.context, { kind: "my-day" })).json());
    if (myDay.kind !== "my-day") { throw new Error("My Day failed."); }
    expect(myDay.upcomingEvents.map((row) => row.title)).toEqual(new Date().getUTCHours() === 23 && new Date().getUTCMinutes() >= 58 ? ["Fri trip"] : ["Later today", "Fri trip"]);
  } finally { await owner.context.dispose(); }
});

test("the Calendar screen adds, edits and deletes an event and ticks off a task", async ({ page }) => {
  const owner = await verifiedAccount();
  await owner.context.put("/api/v1/settings", { data: { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY" } });
  await call(owner.context, { kind: "create-task", commandId: randomUUID(), draft: { ...taskDraft, title: "Water the basil", dueDate: day(0), timezone: "UTC" } });
  await page.context().addCookies((await owner.context.storageState()).cookies);
  const errors: string[] = [];
  page.on("pageerror", (error) => { errors.push(error.message); });
  try {
    await page.goto("/");
    await page.getByRole("button", { name: "Calendar", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Calendar" })).toBeVisible();
    const panel = page.getByRole("complementary");
    await expect(panel).toContainText("Water the basil");
    const check = panel.getByRole("checkbox", { name: "Done: Water the basil", exact: true });
    await check.click();
    await expect(check).toBeChecked();
    await expect(page.getByRole("main").getByRole("status")).toContainText("Yay! “Water the basil” is done.");

    await page.getByRole("button", { name: "Add event", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Add an event" });
    await dialog.getByLabel("What’s happening?").fill("Coffee with Anna");
    await dialog.getByLabel("Start time").fill("16:00");
    await dialog.getByLabel("End time").fill("15:00");
    await dialog.getByRole("button", { name: "Add event", exact: true }).click();
    await expect(dialog.getByRole("alert")).toHaveText("The event must end after it starts.");
    await dialog.getByLabel("End time").fill("17:30");
    await dialog.getByRole("button", { name: "Add event", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("main").getByRole("status")).toContainText("“Coffee with Anna” is on your calendar.");
    await expect(panel).toContainText("16:00–17:30");
    await expect(page.getByRole("button", { name: /, 1 event, 1 task$/ })).toHaveAttribute("aria-pressed", "true");
    await page.screenshot({ path: test.info().outputPath("calendar.png"), fullPage: true });

    await panel.getByRole("button", { name: "Edit event Coffee with Anna", exact: true }).click();
    const edit = page.getByRole("dialog", { name: "Edit event" });
    await edit.getByLabel("All day").check();
    await edit.getByLabel("What’s happening?").fill("Coffee and cake");
    await edit.getByRole("button", { name: "Save", exact: true }).click();
    await expect(edit).toHaveCount(0);
    await expect(panel).toContainText("Coffee and cake");
    await expect(panel).toContainText("All day");

    await page.getByRole("button", { name: "Next month", exact: true }).click();
    await page.getByRole("button", { name: "Previous month", exact: true }).click();
    await page.getByRole("button", { name: "Today", exact: true }).click();
    await panel.getByRole("button", { name: "Edit event Coffee and cake", exact: true }).click();
    await page.getByRole("dialog", { name: "Edit event" }).getByRole("button", { name: "Delete…", exact: true }).click();
    const confirm = page.getByRole("dialog", { name: "Delete this event?" });
    await expect(confirm.getByRole("button", { name: "Keep event", exact: true })).toBeFocused();
    await confirm.getByRole("button", { name: "Delete event", exact: true }).click();
    await expect(confirm).toHaveCount(0);
    await expect(page.getByRole("main").getByRole("status")).toContainText("Event deleted.");
    await expect(panel).not.toContainText("Coffee and cake");
    await expect(page.getByRole("button", { name: "Add event", exact: true })).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  } finally { await owner.context.dispose(); }
});

test("calendar load failure is visible and recovers", async ({ page }) => {
  const owner = await verifiedAccount();
  await owner.context.put("/api/v1/settings", { data: { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY" } });
  await page.context().addCookies((await owner.context.storageState()).cookies);
  try {
    await page.goto("/");
    await page.getByRole("button", { name: "Calendar", exact: true }).click();
    await expect(page.getByText("Nothing on this day. Lovely and open.")).toBeVisible();
    await page.route("**/api/v1/tasks", (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ message: "unavailable", code: "UNAVAILABLE" }) }));
    await page.getByRole("button", { name: "Next month", exact: true }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("We couldn’t open your calendar.");
    await page.unroute("**/api/v1/tasks");
    await page.getByRole("button", { name: "Try again", exact: true }).click();
    await expect(page.getByRole("button", { name: "Next month", exact: true })).toBeVisible();
    await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
  } finally { await owner.context.dispose(); }
});

test("the week view lists seven days in full and steps a week at a time", async ({ page }) => {
  const owner = await verifiedAccount();
  await owner.context.put("/api/v1/settings", { data: { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY" } });
  await call(owner.context, { kind: "create-task", commandId: randomUUID(), draft: { ...taskDraft, title: "Water the basil", dueDate: day(0), timezone: "UTC" } });
  await createEvent(owner.context, { title: "Next week’s picnic", startDate: day(7), endDate: day(7), allDay: true, startTime: null, endTime: null });
  await page.context().addCookies((await owner.context.storageState()).cookies);
  const errors: string[] = [];
  page.on("pageerror", (error) => { errors.push(error.message); });
  try {
    await page.goto("/");
    await page.getByRole("button", { name: "Calendar", exact: true }).click();
    await page.getByRole("button", { name: "Week", exact: true }).click();
    await expect(page.getByRole("button", { name: "Week", exact: true })).toHaveAttribute("aria-pressed", "true");
    const days = page.locator(".calendar-week-day");
    await expect(days).toHaveCount(7);
    await expect(page.locator(".calendar-week-day.is-today")).toContainText("Water the basil");
    await expect(page.getByRole("main")).not.toContainText("Next week’s picnic");
    await page.screenshot({ path: test.info().outputPath("calendar-week.png"), fullPage: true });

    await page.getByRole("button", { name: "Next week", exact: true }).click();
    await expect(page.getByRole("main")).toContainText("Next week’s picnic");
    await expect(page.locator(".calendar-week-day.is-today")).toHaveCount(0);
    await page.getByRole("button", { name: "Edit event Next week’s picnic", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Edit event" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.getByRole("button", { name: "Previous week", exact: true }).click();
    await expect(page.locator(".calendar-week-day.is-today")).toContainText("Water the basil");
    await page.getByRole("button", { name: "Month", exact: true }).click();
    await expect(page.getByRole("complementary")).toContainText("Water the basil");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  } finally { await owner.context.dispose(); }
});

test("repeating events show every repeat in range, and one repeat can be removed by its owner only", async () => {
  const a = await verifiedAccount(); const b = await verifiedAccount();
  try {
    await a.context.put("/api/v1/settings", { data: { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY" } });
    const weekly = { frequency: "weekly" as const, interval: 1, weekdays: [], until: null, times: [], on: "date" as const };
    const yoga = await createEvent(a.context, { title: "Yoga", startDate: day(0), endDate: day(0), startTime: "18:00", endTime: "19:00", repeat: weekly });
    expect(yoga.repeat).toMatchObject({ frequency: "weekly", startDate: day(0), startTime: "18:00" }); expect(yoga.occurrence).toBeNull();
    const pills = await createEvent(a.context, { title: "Pills", startDate: day(0), endDate: day(0), startTime: "08:00", endTime: "08:05", repeat: { ...weekly, frequency: "daily", until: day(2), times: ["08:00", "20:00"] } });
    const view = await calendar(a.context, day(0), day(27));
    expect(view.events.filter((event) => event.id === yoga.id).map((event) => event.startDate)).toEqual([day(0), day(7), day(14), day(21)]);
    expect(view.events.filter((event) => event.id === pills.id).map((event) => event.occurrence)).toEqual([0, 0, 1, 1, 2, 2].map((offset, index) => `${day(offset)}@${index % 2 ? "20:00" : "08:00"}`));
    // A range that starts after the first repeat still finds the later ones.
    expect((await calendar(a.context, day(13), day(15))).events.map((event) => event.title)).toEqual(["Yoga"]);

    const skip = { kind: "skip-event", id: yoga.id, version: 1, occurrence: day(7) };
    expect((await call(b.context, skip)).status()).toBe(404);
    for (const occurrence of [day(8), `${day(7)}@18:00`, "tomorrow"]) { expect((await call(a.context, { ...skip, occurrence })).status()).toBe(400); }
    expect((await call(a.context, skip)).status()).toBe(200);
    // Sending the same removal again is fine; the event is now on version 2.
    expect((await call(a.context, skip)).status()).toBe(200);
    expect((await calendar(a.context, day(0), day(27))).events.filter((event) => event.id === yoga.id).map((event) => event.startDate)).toEqual([day(0), day(14), day(21)]);
    // A new title keeps the removed repeat; a new day of the week brings repeats back to the new rule.
    const renamed = taskResultSchema.parse(await (await call(a.context, { kind: "update-event", id: yoga.id, version: 2, draft: event({ title: "Evening yoga", startDate: day(0), endDate: day(0), startTime: "18:00", endTime: "19:00", repeat: weekly }) })).json());
    if (renamed.kind !== "event") { throw new Error("Update failed."); }
    expect((await calendar(a.context, day(0), day(27))).events.filter((event) => event.id === yoga.id)).toHaveLength(3);
    await call(a.context, { kind: "update-event", id: yoga.id, version: 3, draft: event({ title: "Evening yoga", startDate: day(0), endDate: day(0), startTime: "18:30", endTime: "19:30", repeat: weekly }) });
    expect((await calendar(a.context, day(0), day(27))).events.filter((event) => event.id === yoga.id)).toHaveLength(4);
    expect((await calendar(b.context, day(0), day(27))).events).toEqual([]);

    // One repeat can be changed on its own: moved, renamed, by its owner only.
    const single = { kind: "update-event-occurrence", id: yoga.id, version: 4, occurrence: day(7), draft: event({ title: "Yoga in the park", startDate: day(8), endDate: day(8), startTime: "10:00", endTime: "11:00" }) };
    expect((await call(b.context, single)).status()).toBe(404);
    expect((await call(a.context, { ...single, draft: { ...single.draft, repeat: weekly } })).status()).toBe(400);
    expect((await call(a.context, { ...single, occurrence: day(9) })).status()).toBe(400);
    expect((await call(a.context, single)).status()).toBe(200);
    expect((await call(a.context, single)).status()).toBe(409);
    const changedView = (await calendar(a.context, day(0), day(27))).events.filter((row) => row.id === yoga.id);
    expect(changedView.map((row) => [row.startDate, row.title, row.changed])).toEqual([[day(0), "Evening yoga", false], [day(8), "Yoga in the park", true], [day(14), "Evening yoga", false], [day(21), "Evening yoga", false]]);
    expect(changedView[1]!.occurrence).toBe(day(7));
    // A new day of the week for the whole series starts afresh.
    await call(a.context, { kind: "update-event", id: yoga.id, version: 5, draft: event({ title: "Evening yoga", startDate: day(1), endDate: day(1), startTime: "18:30", endTime: "19:30", repeat: weekly }) });
    expect((await calendar(a.context, day(0), day(27))).events.filter((row) => row.id === yoga.id).every((row) => !row.changed)).toBe(true);

    // Repeats coming up appear on My Day.
    const myDay = taskResultSchema.parse(await (await call(a.context, { kind: "my-day" })).json());
    if (myDay.kind !== "my-day") { throw new Error("My Day failed."); }
    expect(myDay.upcomingEvents.some((row) => row.title === "Pills" && row.startDate === day(1))).toBe(true);
    const database = await testDatabase();
    try {
      await expect(database.query('UPDATE "CalendarEvent" SET "repeatTimes" = ARRAY[\'07:00\',\'20:00\'] WHERE id = $1', [pills.id])).rejects.toMatchObject({ code: "23514" });
      await expect(database.query('UPDATE "CalendarEvent" SET "repeatFrequency" = \'hourly\' WHERE id = $1', [yoga.id])).rejects.toMatchObject({ code: "23514" });
    } finally { await database.end(); }
  } finally { await a.context.dispose(); await b.context.dispose(); }
});

test("the event editor repeats an event several times a day and removes just one repeat", async ({ page }) => {
  const owner = await verifiedAccount();
  await owner.context.put("/api/v1/settings", { data: { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY" } });
  await page.context().addCookies((await owner.context.storageState()).cookies);
  const errors: string[] = [];
  page.on("pageerror", (error) => { errors.push(error.message); });
  try {
    await page.goto("/");
    await page.getByRole("button", { name: "Calendar", exact: true }).click();
    await page.getByRole("button", { name: "Add event", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Add an event" });
    await dialog.getByLabel("What’s happening?").fill("Feed the cat");
    await dialog.getByLabel("Start time").fill("08:00");
    await dialog.getByLabel("End time").fill("08:15");
    await dialog.getByRole("combobox", { name: "Repeat" }).click();
    await page.getByRole("option", { name: "Daily" }).click();
    await dialog.getByRole("button", { name: "+ Add a time" }).click();
    await dialog.getByLabel("Time 2").fill("18:00");
    await expect(dialog.getByText("Every day at 08:00 and 18:00.")).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("event-repeat-editor.png"), fullPage: true });
    await dialog.getByRole("button", { name: "Add event", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    const panel = page.getByRole("complementary");
    await expect(panel.getByRole("button", { name: "Edit event Feed the cat", exact: true })).toHaveCount(2);
    await expect(panel).toContainText("every day at 08:00 and 18:00");

    await page.getByRole("button", { name: "Week", exact: true }).click();
    await page.getByRole("button", { name: "Next week", exact: true }).click();
    await expect(page.getByRole("button", { name: "Edit event Feed the cat", exact: true })).toHaveCount(14);
    await page.screenshot({ path: test.info().outputPath("event-repeat-week.png"), fullPage: true });
    await page.getByRole("button", { name: "Month", exact: true }).click();
    await page.getByRole("button", { name: "Today", exact: true }).click();

    await panel.getByRole("button", { name: "Edit event Feed the cat", exact: true }).first().click();
    const one = page.getByRole("dialog", { name: "Edit repeating event" });
    await expect(one.getByRole("button", { name: "Just this one", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(one.getByRole("combobox", { name: "Repeat" })).toHaveCount(0);
    await one.getByLabel("What’s happening?").fill("Feed the cat a treat");
    await one.getByRole("button", { name: "Save", exact: true }).click();
    await expect(one).toHaveCount(0);
    await expect(page.getByRole("main").getByRole("status")).toContainText("Saved, just for this one.");
    await expect(panel.getByRole("button", { name: "Edit event Feed the cat a treat", exact: true })).toHaveCount(1);
    await expect(panel.getByRole("button", { name: "Edit event Feed the cat", exact: true })).toHaveCount(1);

    await panel.getByRole("button", { name: "Edit event Feed the cat", exact: true }).click();
    const edit = page.getByRole("dialog", { name: "Edit repeating event" });
    await edit.getByRole("button", { name: "Every repeat", exact: true }).click();
    await expect(edit.getByLabel("Time 2")).toHaveValue("18:00");
    await edit.getByRole("button", { name: "Delete…", exact: true }).click();
    const confirm = page.getByRole("dialog", { name: "Delete this repeating event?" });
    await confirm.getByRole("button", { name: "Just this one", exact: true }).click();
    await expect(confirm).toHaveCount(0);
    await expect(page.getByRole("main").getByRole("status")).toContainText("That one is gone; the rest still repeat.");
    await expect(panel.getByRole("button", { name: /^Edit event Feed the cat/ })).toHaveCount(1);
    expect(errors).toEqual([]);
  } finally { await owner.context.dispose(); }
});

test("the event editor repeats an event on the first Monday of the month", async ({ page }) => {
  const owner = await verifiedAccount();
  await owner.context.put("/api/v1/settings", { data: { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY" } });
  await page.context().addCookies((await owner.context.storageState()).cookies);
  try {
    await page.goto("/");
    await page.getByRole("button", { name: "Calendar", exact: true }).click();
    await page.getByRole("button", { name: "Add event", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Add an event" });
    await dialog.getByLabel("What’s happening?").fill("Book club");
    await dialog.getByLabel("Start date").fill("2027-01-04");
    await dialog.getByLabel("Start time").fill("19:00");
    await dialog.getByLabel("End time").fill("21:00");
    await dialog.getByRole("combobox", { name: "Repeat" }).click();
    await page.getByRole("option", { name: "Monthly" }).click();
    await dialog.getByRole("combobox", { name: "On" }).click();
    await expect(page.getByRole("option")).toHaveText(["The 4th", "The first Monday"]);
    await page.getByRole("option", { name: "The first Monday" }).click();
    await expect(dialog.getByText("Every month on the first Monday.")).toBeVisible();
    await dialog.getByRole("button", { name: "Add event", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect((await calendar(owner.context, "2027-02-01", "2027-03-10")).events.map((row) => row.startDate)).toEqual(["2027-02-01", "2027-03-01"]);
    const database = await testDatabase();
    try {
      await expect(database.query('UPDATE "CalendarEvent" SET "repeatFrequency" = \'weekly\'')).rejects.toMatchObject({ code: "23514" });
    } finally { await database.end(); }
  } finally { await owner.context.dispose(); }
});
