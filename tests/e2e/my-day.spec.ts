import { expect, test, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { taskResultSchema, type MyDay, type TaskDraft, type TaskRecord } from "@mochi/api-contracts";
import { testDatabase, verifiedAccount } from "./account-fixtures";
import { showDayPart } from "./preference-controls";

const draft: TaskDraft = { title: "Plan dinner", notes: "", priority: "normal", categoryId: null, dueDate: null, dueTime: null, timezone: null, repeat: null };
const call = (context: APIRequestContext, data: unknown) => context.post("/api/v1/tasks", { data });
function dayInZone(timezone: string, offsetDays = 0) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00Z`) + offsetDays * 86400000).toISOString().slice(0, 10);
}
async function createTask(context: APIRequestContext, fields: Partial<TaskDraft> = {}): Promise<TaskRecord> {
  const response = await call(context, { kind: "create-task", commandId: randomUUID(), draft: { ...draft, ...fields } });
  expect(response.status()).toBe(200);
  const result = taskResultSchema.parse(await response.json());
  if (result.kind !== "task") { throw new Error("Task fixture failed."); } return result.task;
}
async function myDay(context: APIRequestContext): Promise<MyDay> {
  const response = await call(context, { kind: "my-day" });
  expect(response.status()).toBe(200); expect(response.headers()["cache-control"]).toBe("no-store");
  const result = taskResultSchema.parse(await response.json());
  if (result.kind !== "my-day") { throw new Error("My Day failed."); } return result;
}
test.beforeEach(async () => {
  const database = await testDatabase();
  try { await database.query('DELETE FROM "RateLimit"'); } finally { await database.end(); }
});

test("My Day uses the saved timezone and separates today from tasks still waiting", async () => {
  const a = await verifiedAccount(); const b = await verifiedAccount();
  // Kiritimati is UTC+14, so its "today" is often a different date from the server's.
  const zone = "Pacific/Kiritimati";
  try {
    await a.context.put("/api/v1/settings", { data: { timezone: zone, weekStart: 1, dateFormat: "DD/MM/YYYY" } });
    const today = dayInZone(zone); const yesterday = dayInZone(zone, -1); const lastWeek = dayInZone(zone, -8); const tomorrow = dayInZone(zone, 1);
    const evening = await createTask(a.context, { title: "Evening walk", dueDate: today, dueTime: "19:00", timezone: zone });
    const morning = await createTask(a.context, { title: "Feed Kitty", dueDate: today, dueTime: "08:00", timezone: zone });
    const anyTime = await createTask(a.context, { title: "Post the card", dueDate: today, timezone: zone });
    const late = await createTask(a.context, { title: "Return library books", dueDate: yesterday, dueTime: "10:30", timezone: zone });
    const older = await createTask(a.context, { title: "Fix the shelf", dueDate: lastWeek, timezone: zone });
    const finished = await createTask(a.context, { title: "Already done", dueDate: yesterday, timezone: zone });
    await call(a.context, { kind: "complete-task", id: finished.id, completed: true });
    const archived = await createTask(a.context, { title: "Archived today", dueDate: today, timezone: zone });
    await call(a.context, { kind: "archive-task", id: archived.id, version: archived.version, archived: true });
    await createTask(a.context, { title: "Tomorrow", dueDate: tomorrow, timezone: zone });
    await createTask(a.context, { title: "Someday" });
    await createTask(b.context, { title: "Someone else's", dueDate: dayInZone("UTC"), timezone: "UTC" });

    const day = await myDay(a.context);
    expect(day.date).toBe(today); expect(day.timezone).toBe(zone);
    expect(day.today.map((task) => task.id)).toEqual([morning.id, evening.id, anyTime.id]);
    expect(day.overdue.map((task) => task.id)).toEqual([older.id, late.id]);
    expect(day.overdueTotal).toBe(2);

    // A completed task stays on today's list, ticked.
    await call(a.context, { kind: "complete-task", id: morning.id, completed: true });
    expect((await myDay(a.context)).today.find((task) => task.id === morning.id)?.occurrence.status).toBe("completed");

    // Moving a waiting task keeps its local time and timezone and needs the current version.
    expect((await call(a.context, { kind: "reschedule-task", id: late.id, version: late.version + 1, dueDate: today })).status()).toBe(409);
    expect((await call(b.context, { kind: "reschedule-task", id: late.id, version: late.version, dueDate: today })).status()).toBe(404);
    expect((await call(a.context, { kind: "reschedule-task", id: late.id, version: late.version, dueDate: today, userId: b.id })).status()).toBe(400);
    const moved = taskResultSchema.parse(await (await call(a.context, { kind: "reschedule-task", id: late.id, version: late.version, dueDate: today })).json());
    if (moved.kind !== "task") { throw new Error("Reschedule failed."); }
    expect(moved.task.occurrence).toMatchObject({ dueDate: today, dueTime: "10:30", timezone: zone, status: "pending" });
    expect(moved.task.version).toBe(late.version + 1); expect(moved.task.title).toBe(late.title);
    const after = await myDay(a.context);
    expect(after.overdue.map((task) => task.id)).toEqual([older.id]);
    expect(after.today.map((task) => task.id)).toContain(late.id);

    const other = await myDay(b.context);
    expect(other.timezone).toBe("UTC");
    expect(other.today.map((task) => task.title)).toEqual(["Someone else's"]); expect(other.overdue).toEqual([]);
    expect(JSON.stringify(other)).not.toContain(a.id);
  } finally { await a.context.dispose(); await b.context.dispose(); }
});

test("My Day shows an empty day, quick-adds, cheers on completion and brings waiting tasks to today", async ({ page }) => {
  const owner = await verifiedAccount();
  await owner.context.put("/api/v1/settings", { data: { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY" } });
  await page.context().addCookies((await owner.context.storageState()).cookies);
  const errors: string[] = [];
  page.on("pageerror", (error) => { errors.push(error.message); });
  try {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: /^Good (morning|afternoon|evening), Mochi$/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Nothing planned for today.", exact: true })).toBeVisible();
    await expect(page.getByText("Nothing planned yet.").filter({ visible: true })).toBeVisible();

    const quick = page.getByLabel("Add a task for today", { exact: true });
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByRole("main").getByRole("alert")).toHaveText("Write a few words first.");
    await quick.fill("Water the basil"); await quick.press("Enter");
    await expect(page.getByRole("main").getByRole("status").first()).toContainText("“Water the basil” is on today’s list.");
    await expect(quick).toHaveValue("");
    const check = page.getByRole("checkbox", { name: "Done: Water the basil", exact: true });
    await expect(check).not.toBeChecked();
    await expect(page.getByRole("region", { name: /^Any time today/ })).toContainText("Water the basil");

    await check.focus(); await page.keyboard.press("Space");
    await expect(check).toBeChecked(); await expect(check).toBeFocused();
    await expect(page.getByRole("main").getByRole("status").first()).toContainText("Yay! “Water the basil” is done.");
    // The summary card on wide screens; the progress bar on a phone.
    await expect(page.locator(".day-summary p, .day-progress span").filter({ visible: true })).toHaveText(/^(All 1 done\. Lovely work\.|1 of 1 done)$/);
    await expect(page.getByText("All done for today. Splendid!")).toBeAttached();
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(check).not.toBeChecked();

    await createTask(owner.context, { title: "Feed Kitty", dueDate: dayInZone("UTC"), dueTime: "08:00", timezone: "UTC", priority: "high" });
    await createTask(owner.context, { title: "Return library books", dueDate: dayInZone("UTC", -2), timezone: "UTC" });
    await page.reload();
    await expect(page.getByRole("region", { name: /^Morning/ })).toContainText("08:00 · Important");
    await showDayPart(page, /^Waiting ·/);
    const waiting = page.getByRole("region", { name: "Still waiting for you", exact: true });
    await expect(waiting).toContainText("Return library books");
    await page.screenshot({ path: test.info().outputPath("my-day.png"), fullPage: true });
    await waiting.getByRole("button", { name: "Do today: Return library books", exact: true }).click();
    await expect(page.getByRole("main").getByRole("status").first()).toContainText("“Return library books” is now on today’s list.");
    await expect(waiting).toHaveCount(0);
    await expect(page.getByRole("region", { name: /^Any time today/ })).toContainText("Return library books");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  } finally { await owner.context.dispose(); }
});

test("Coming up peeks at the next six days, one row per task, without daily repeats or other people's tasks", async ({ page }) => {
  const owner = await verifiedAccount(); const other = await verifiedAccount();
  const zone = "Pacific/Kiritimati";
  await owner.context.put("/api/v1/settings", { data: { timezone: zone, weekStart: 1, dateFormat: "DD/MM/YYYY" } });
  await page.context().addCookies((await owner.context.storageState()).cookies);
  try {
    const day = (offset: number) => dayInZone(zone, offset);
    const dentist = await createTask(owner.context, { title: "Dentist", dueDate: day(2), dueTime: "10:15", timezone: zone });
    const tyres = await createTask(owner.context, { title: "Winter tyres", dueDate: day(1), timezone: zone });
    const bins = await createTask(owner.context, { title: "Put the bins out", dueDate: day(3), timezone: zone, repeat: { frequency: "weekly", interval: 1, weekdays: [], flexible: false, until: null, missed: "keep", times: [] } });
    await createTask(owner.context, { title: "Feed the fish", dueDate: day(0), timezone: zone, repeat: { frequency: "daily", interval: 1, weekdays: [], flexible: false, until: null, missed: "keep", times: [] } });
    await createTask(owner.context, { title: "Today's errand", dueDate: day(0), timezone: zone });
    await createTask(owner.context, { title: "Too far away", dueDate: day(7), timezone: zone });
    const done = await createTask(owner.context, { title: "Done early", dueDate: day(2), timezone: zone });
    await call(owner.context, { kind: "complete-task", id: done.id, completed: true });
    const archived = await createTask(owner.context, { title: "Archived soon", dueDate: day(2), timezone: zone });
    await call(owner.context, { kind: "archive-task", id: archived.id, version: archived.version, archived: true });
    await createTask(other.context, { title: "Someone else's", dueDate: dayInZone("UTC", 2), timezone: "UTC" });

    const result = await myDay(owner.context);
    expect(result.upcoming.map((task) => task.id)).toEqual([tyres.id, dentist.id, bins.id]);
    expect(result.upcomingTotal).toBe(3);
    for (let index = 0; index < 4; index++) { await createTask(owner.context, { title: `Extra ${index}`, dueDate: day(6), timezone: zone }); }
    const more = await myDay(owner.context);
    expect(more.upcoming).toHaveLength(5); expect(more.upcomingTotal).toBe(7);
    expect((await myDay(other.context)).upcoming.map((task) => task.title)).toEqual(["Someone else's"]);

    await page.goto("/");
    await showDayPart(page, "This week");
    const card = page.getByRole("region", { name: "Coming up", exact: true });
    await expect(card.getByRole("listitem")).toHaveCount(5);
    await expect(card.getByRole("listitem").first()).toContainText("Winter tyres");
    await expect(card.getByRole("listitem").first()).toContainText("Tmrw");
    await expect(card.getByRole("listitem").nth(1)).toContainText("Dentist, 10:15");
    await expect(card).toContainText("And 2 more.");
    await page.screenshot({ path: test.info().outputPath("coming-up.png"), fullPage: true });
    await card.getByRole("button", { name: "See them all", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Tasks", exact: true })).toBeVisible();
  } finally { await owner.context.dispose(); await other.context.dispose(); }
});

test("My Day load failure is visible and recovers", async ({ page }) => {
  const owner = await verifiedAccount();
  await owner.context.put("/api/v1/settings", { data: { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY" } });
  await page.context().addCookies((await owner.context.storageState()).cookies);
  try {
    await page.route("**/api/v1/tasks", (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ message: "unavailable", code: "UNAVAILABLE" }) }));
    await page.goto("/");
    await expect(page.getByRole("main").getByRole("alert")).toContainText("We couldn’t open your day.");
    await page.unroute("**/api/v1/tasks");
    await page.getByRole("button", { name: "Try again", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Nothing planned for today.", exact: true })).toBeVisible();
  } finally { await owner.context.dispose(); }
});
