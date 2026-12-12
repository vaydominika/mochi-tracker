import { expect, test, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { defaultTaskQuery, taskResultSchema, type MyDay, type RepeatRule, type TaskDraft, type TaskRecord } from "@mochi/api-contracts";
import { testDatabase, verifiedAccount } from "./account-fixtures";
import { choosePreference, showDayPart } from "./preference-controls";

const call = (context: APIRequestContext, data: unknown) => context.post("/api/v1/tasks", { data });
function dayInZone(timezone: string, offsetDays = 0) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00Z`) + offsetDays * 86400000).toISOString().slice(0, 10);
}
const daily: RepeatRule = { frequency: "daily", interval: 1, weekdays: [], flexible: false, until: null, missed: "keep", times: [] };
function draft(fields: Partial<TaskDraft> = {}): TaskDraft {
  return { title: "Learn German", notes: "", priority: "normal", categoryId: null, dueDate: dayInZone("UTC"), dueTime: null, timezone: "UTC", repeat: daily, ...fields };
}
async function parsed(response: Awaited<ReturnType<typeof call>>) {
  expect(response.status()).toBe(200);
  return taskResultSchema.parse(await response.json());
}
async function createTask(context: APIRequestContext, fields: Partial<TaskDraft> = {}): Promise<TaskRecord> {
  const result = await parsed(await call(context, { kind: "create-task", commandId: randomUUID(), draft: draft(fields) }));
  if (result.kind !== "task") { throw new Error("Task fixture failed."); } return result.task;
}
async function getTask(context: APIRequestContext, id: string): Promise<TaskRecord> {
  const result = await parsed(await call(context, { kind: "get-task", id }));
  if (result.kind !== "task") { throw new Error("Task read failed."); } return result.task;
}
async function myDay(context: APIRequestContext): Promise<MyDay> {
  const result = await parsed(await call(context, { kind: "my-day" }));
  if (result.kind !== "my-day") { throw new Error("My Day failed."); } return result;
}
// Pretend the rule started days ago and nothing has been generated since, as after time away.
async function rewind(taskId: string, days: number) {
  const database = await testDatabase();
  try {
    await database.query(`DELETE FROM "TaskOccurrence" WHERE "taskId"=$1`, [taskId]);
    await database.query(`UPDATE "Task" SET "repeatStart"=$2::date, "repeatThrough"=$2::date - 1 WHERE id=$1`, [taskId, dayInZone("UTC", -days)]);
  } finally { await database.end(); }
}
test.beforeEach(async () => {
  const database = await testDatabase();
  try { await database.query('DELETE FROM "RateLimit"'); } finally { await database.end(); }
});

test("a daily repeat has one occurrence a day, ticks off by occurrence and stays owner scoped", async () => {
  const a = await verifiedAccount(); const b = await verifiedAccount();
  try {
    await a.context.put("/api/v1/settings", { data: { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY" } });
    // Starting in the past makes no backlog from before the task existed.
    const task = await createTask(a.context, { dueDate: dayInZone("UTC", -5), dueTime: "08:00" });
    expect(task.repeat).toMatchObject({ frequency: "daily", start: dayInZone("UTC", -5) });
    expect(task.occurrence).toMatchObject({ dueDate: dayInZone("UTC"), windowStart: dayInZone("UTC"), dueTime: "08:00", status: "pending" });
    const day = await myDay(a.context);
    expect(day.today.map((row) => row.occurrence.id)).toEqual([task.occurrence.id]); expect(day.overdue).toEqual([]);

    // A repeating task must name its occurrence; a retry keeps the first completion.
    expect((await call(a.context, { kind: "complete-task", id: task.id, completed: true })).status()).toBe(400);
    const command = { kind: "complete-task", id: task.id, occurrenceId: task.occurrence.id, completed: true };
    expect((await call(b.context, command)).status()).toBe(404);
    const other = await createTask(b.context, { title: "Someone else's" });
    expect((await call(a.context, { ...command, occurrenceId: other.occurrence.id })).status()).toBe(404);
    const first = await parsed(await call(a.context, command)); const again = await parsed(await call(a.context, command));
    if (first.kind !== "task" || again.kind !== "task") { throw new Error("Completion failed."); }
    expect(first.task.occurrence.status).toBe("completed"); expect(again.task.occurrence.completedAt).toBe(first.task.occurrence.completedAt);
    // Today's repeat stays shown as done; tomorrow's exists but is not ticked.
    expect((await getTask(a.context, task.id)).occurrence).toMatchObject({ id: task.occurrence.id, status: "completed" });
    const database = await testDatabase();
    try {
      const rows = await database.query(`SELECT "nominalKey", status FROM "TaskOccurrence" WHERE "taskId"=$1 ORDER BY "dueDate"`, [task.id]);
      expect(rows.rows).toEqual([{ nominalKey: `d:${dayInZone("UTC")}`, status: "completed" }, { nominalKey: `d:${dayInZone("UTC", 1)}`, status: "pending" }]);
    } finally { await database.end(); }
    const done = await parsed(await call(a.context, { kind: "list-tasks", query: { ...defaultTaskQuery, status: "completed" } }));
    const pending = await parsed(await call(a.context, { kind: "list-tasks", query: { ...defaultTaskQuery, status: "pending" } }));
    if (done.kind !== "tasks" || pending.kind !== "tasks") { throw new Error("List failed."); }
    expect(done.tasks.map((row) => row.id)).toEqual([task.id]); expect(pending.tasks).toEqual([]);
    // Moving one repeat to another day is not how repeats work.
    expect((await call(a.context, { kind: "reschedule-task", id: task.id, version: task.version, dueDate: dayInZone("UTC", 1) })).status()).toBe(422);
    expect(JSON.stringify(await myDay(b.context))).not.toContain(task.id);
  } finally { await a.context.dispose(); await b.context.dispose(); }
});

test("missed repeats wait by default, or are skipped when the task lets them go", async () => {
  const owner = await verifiedAccount();
  try {
    await owner.context.put("/api/v1/settings", { data: { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY" } });
    const keep = await createTask(owner.context, { title: "Feed the fish" });
    const skip = await createTask(owner.context, { title: "Stretch", repeat: { ...daily, missed: "skip" } });
    await rewind(keep.id, 3); await rewind(skip.id, 3);
    const day = await myDay(owner.context);
    expect(day.overdue.map((row) => [row.title, row.occurrence.dueDate])).toEqual([["Feed the fish", dayInZone("UTC", -3)], ["Feed the fish", dayInZone("UTC", -2)], ["Feed the fish", dayInZone("UTC", -1)]]);
    expect(day.today.map((row) => row.title).sort()).toEqual(["Feed the fish", "Stretch"]);
    // The task shows its oldest waiting repeat until that one is dealt with.
    const shown = await getTask(owner.context, keep.id);
    expect(shown.occurrence.dueDate).toBe(dayInZone("UTC", -3));
    const skipped = await parsed(await call(owner.context, { kind: "skip-task", id: keep.id, occurrenceId: shown.occurrence.id }));
    if (skipped.kind !== "task") { throw new Error("Skip failed."); }
    expect(skipped.task.occurrence.status).toBe("skipped");
    expect((await getTask(owner.context, keep.id)).occurrence.dueDate).toBe(dayInZone("UTC", -2));
    // Undo puts the skipped one back.
    await parsed(await call(owner.context, { kind: "complete-task", id: keep.id, occurrenceId: shown.occurrence.id, completed: false }));
    expect((await myDay(owner.context)).overdueTotal).toBe(3);
    const database = await testDatabase();
    try {
      const rows = await database.query(`SELECT status, count(*)::int AS count FROM "TaskOccurrence" WHERE "taskId"=$1 AND "dueDate" < $2::date GROUP BY status`, [skip.id, dayInZone("UTC")]);
      expect(rows.rows).toEqual([{ status: "skipped", count: 3 }]);
    } finally { await database.end(); }
    // A one-off cannot be skipped.
    const once = await createTask(owner.context, { title: "Post the card", repeat: null });
    expect((await call(owner.context, { kind: "skip-task", id: once.id, occurrenceId: once.occurrence.id })).status()).toBe(422);
  } finally { await owner.context.dispose(); }
});

test("any-day weekly and monthly repeats sit in their own My Day cards", async () => {
  const owner = await verifiedAccount();
  try {
    await owner.context.put("/api/v1/settings", { data: { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY" } });
    const bedding = await createTask(owner.context, { title: "Change the bedding", repeat: { ...daily, frequency: "weekly", flexible: true } });
    const machine = await createTask(owner.context, { title: "Clean the washing machine", repeat: { ...daily, frequency: "monthly", flexible: true } });
    expect(bedding.occurrence.windowStart).toBe(dayInZone("UTC")); expect(bedding.occurrence.dueTime).toBeNull();
    const day = await myDay(owner.context);
    expect(day.today).toEqual([]);
    expect(day.flexible.map((row) => row.id).sort()).toEqual([bedding.id, machine.id].sort());
    const done = await parsed(await call(owner.context, { kind: "complete-task", id: bedding.id, occurrenceId: bedding.occurrence.id, completed: true }));
    if (done.kind !== "task") { throw new Error("Completion failed."); }
    expect((await myDay(owner.context)).flexible.find((row) => row.id === bedding.id)?.occurrence.status).toBe("completed");
    // Its next week is ready but not yet open.
    const database = await testDatabase();
    try {
      const rows = await database.query(`SELECT "nominalKey", "windowStart"::text AS opens FROM "TaskOccurrence" WHERE "taskId"=$1 ORDER BY "dueDate"`, [bedding.id]);
      expect(rows.rows).toHaveLength(2); expect(rows.rows[1].nominalKey).toMatch(/^w:/); expect(rows.rows[1].opens > dayInZone("UTC")).toBe(true);
    } finally { await database.end(); }
  } finally { await owner.context.dispose(); }
});

test("editing a schedule keeps history and replaces only untouched repeats", async () => {
  const owner = await verifiedAccount();
  try {
    await owner.context.put("/api/v1/settings", { data: { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY" } });
    const task = await createTask(owner.context, { title: "Water the plants" });
    await rewind(task.id, 2);
    const shown = await getTask(owner.context, task.id);
    await parsed(await call(owner.context, { kind: "complete-task", id: task.id, occurrenceId: shown.occurrence.id, completed: true }));
    // A title-only edit leaves the repeats alone.
    const renamed = await parsed(await call(owner.context, { kind: "update-task", id: task.id, version: shown.version, draft: draft({ title: "Water the basil", dueDate: dayInZone("UTC", -2) }) }));
    if (renamed.kind !== "task") { throw new Error("Rename failed."); }
    expect(renamed.task.repeat?.start).toBe(dayInZone("UTC", -2));
    // Moving to any day each week: history and yesterday's waiting repeat stay, today's and tomorrow's go.
    const changed = await parsed(await call(owner.context, { kind: "update-task", id: task.id, version: renamed.task.version, draft: draft({ title: "Water the basil", dueDate: dayInZone("UTC", -2), repeat: { ...daily, frequency: "weekly", flexible: true } }) }));
    if (changed.kind !== "task") { throw new Error("Edit failed."); }
    const database = await testDatabase();
    try {
      const rows = await database.query(`SELECT left("nominalKey", 2) AS kind, status FROM "TaskOccurrence" WHERE "taskId"=$1 ORDER BY "dueDate", "nominalKey"`, [task.id]);
      expect(rows.rows.filter((row) => row.kind === "d:")).toEqual([{ kind: "d:", status: "completed" }, { kind: "d:", status: "pending" }]);
      expect(rows.rows.filter((row) => row.kind === "w:").length).toBeGreaterThanOrEqual(1);
    } finally { await database.end(); }
    // Turning the repeat off drops pending repeats and makes a one-off again.
    const single = await parsed(await call(owner.context, { kind: "update-task", id: task.id, version: changed.task.version, draft: draft({ title: "Water the basil", repeat: null }) }));
    if (single.kind !== "task") { throw new Error("One-off edit failed."); }
    expect(single.task.repeat).toBeNull(); expect(single.task.occurrence).toMatchObject({ dueDate: dayInZone("UTC"), windowStart: null, status: "pending" });
    expect((await myDay(owner.context)).overdue).toEqual([]);
    // A repeat that already ended cannot be created.
    expect((await call(owner.context, { kind: "create-task", commandId: randomUUID(), draft: draft({ dueDate: dayInZone("UTC", -9), repeat: { ...daily, until: dayInZone("UTC", -8) } }) })).status()).toBe(422);
  } finally { await owner.context.dispose(); }
});

test("the task editor sets up a weekly repeat and My Day shows it", async ({ page }) => {
  const owner = await verifiedAccount();
  await owner.context.put("/api/v1/settings", { data: { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY" } });
  await page.context().addCookies((await owner.context.storageState()).cookies);
  const errors: string[] = [];
  page.on("pageerror", (error) => { errors.push(error.message); });
  try {
    await createTask(owner.context, { title: "Change the bedding", repeat: { ...daily, frequency: "weekly", flexible: true } });
    await page.goto("/"); await page.getByRole("button", { name: "Tasks", exact: true }).click();
    await page.getByRole("button", { name: "Add task", exact: true }).click();
    await page.getByLabel("What needs doing?", { exact: true }).fill("Bins out");
    await page.getByRole("button", { name: "Change", exact: true }).click();
    await choosePreference(page, "Repeat", "Weekly");
    await expect(page.getByRole("button", { name: "Today", exact: true })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Pick a date…", exact: true }).click();
    await expect(page.getByLabel("Starts on", { exact: true })).toHaveValue(dayInZone("UTC"));
    const today = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long" }).format(new Date());
    await expect(page.getByRole("button", { name: today, exact: true })).toHaveAttribute("aria-pressed", "true");
    // Pick every day so today is sure to be among them, then take one away and put it back.
    for (const name of ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]) {
      const day = page.getByRole("button", { name, exact: true });
      if (await day.getAttribute("aria-pressed") !== "true") { await day.click(); }
    }
    await page.getByRole("button", { name: "Monday", exact: true }).click();
    await expect(page.getByRole("button", { name: "Monday", exact: true })).toHaveAttribute("aria-pressed", "false");
    await page.getByRole("button", { name: "Monday", exact: true }).click();
    await page.getByLabel("Let missed ones go", { exact: true }).check();
    await page.screenshot({ path: test.info().outputPath("repeat-editor.png") });
    await page.getByRole("dialog").getByRole("button", { name: "Add task", exact: true }).click();
    const row = page.getByRole("listitem").filter({ hasText: "Bins out" });
    await expect(row).toContainText("Every day of the week");
    await expect(page.getByRole("listitem").filter({ hasText: "Change the bedding" })).toContainText("Any day, every week");
    await row.getByRole("checkbox", { name: "Done: Bins out", exact: true }).click();
    await expect(page.getByRole("main").getByRole("status").first()).toContainText("“Bins out” is ticked off.");
    await page.screenshot({ path: test.info().outputPath("repeat-list.png"), fullPage: true });

    // Editing shows the saved rule.
    await row.getByRole("button", { name: "Edit task Bins out", exact: true }).click();
    await page.getByRole("button", { name: "Change", exact: true }).click();
    await expect(page.getByLabel("Let missed ones go", { exact: true })).toBeChecked();
    await expect(page.getByRole("button", { name: "Sunday", exact: true })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Close dialog", exact: true }).click();

    await page.getByRole("button", { name: "My Day", exact: true }).first().click();
    await expect(page.getByRole("checkbox", { name: "Done: Bins out", exact: true })).toBeChecked();
    await showDayPart(page, "This week");
    const whenever = page.getByRole("region", { name: "This week, whenever", exact: true });
    await expect(whenever).toContainText("Change the bedding");
    await whenever.getByRole("checkbox", { name: "Done: Change the bedding", exact: true }).click();
    await expect(whenever.getByRole("checkbox", { name: "Done: Change the bedding", exact: true })).toBeChecked();
    await page.screenshot({ path: test.info().outputPath("repeat-my-day.png"), fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  } finally { await owner.context.dispose(); }
});

test("a repeat still waiting can be skipped from My Day and undone", async ({ page }) => {
  const owner = await verifiedAccount();
  await owner.context.put("/api/v1/settings", { data: { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY" } });
  await page.context().addCookies((await owner.context.storageState()).cookies);
  try {
    const task = await createTask(owner.context, { title: "Feed the fish" });
    await rewind(task.id, 1);
    await page.goto("/");
    await showDayPart(page, /^Waiting ·/);
    const waiting = page.getByRole("region", { name: "Still waiting for you", exact: true });
    await expect(waiting).toContainText("since yesterday");
    await expect(waiting.getByRole("button", { name: "Do today: Feed the fish", exact: true })).toHaveCount(0);
    await waiting.getByRole("button", { name: "Skip this time: Feed the fish", exact: true }).click();
    await expect(page.getByRole("main").getByRole("status").first()).toContainText("“Feed the fish” is skipped this time.");
    await expect(waiting).toContainText("Skipped");
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(waiting).toContainText("since yesterday");
  } finally { await owner.context.dispose(); }
});

test("a twice-daily repeat has its own occurrence per time; ticking the morning one leaves the evening one (AC-01)", async () => {
  const owner = await verifiedAccount(); const other = await verifiedAccount();
  try {
    await owner.context.put("/api/v1/settings", { data: { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY" } });
    const twice = { ...daily, times: ["09:00", "19:00"] };
    for (const repeat of [{ ...daily, times: ["09:00"] }, { ...daily, times: ["19:00", "09:00"] }, { ...daily, times: ["10:00", "19:00"] }, { ...daily, times: ["09:00", "09:00"] },
      { ...daily, frequency: "weekly", flexible: true, times: ["09:00", "19:00"] }, { ...daily, times: ["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00"] }]) {
      expect((await call(owner.context, { kind: "create-task", commandId: randomUUID(), draft: draft({ dueTime: "09:00", repeat: repeat as RepeatRule }) })).status()).toBe(400);
    }
    // An older client that sends no times still makes a once-a-day repeat.
    const older: Partial<RepeatRule> = { ...daily }; delete older.times;
    expect((await call(owner.context, { kind: "create-task", commandId: randomUUID(), draft: { ...draft({ title: "Older client" }), repeat: older } })).status()).toBe(200);

    const litter = await createTask(owner.context, { title: "Clean the litter box", dueTime: "09:00", repeat: twice });
    expect(litter.repeat?.times).toEqual(["09:00", "19:00"]);
    expect(litter.occurrence.dueTime).toBe("09:00");
    const day = await myDay(owner.context);
    const slots = day.today.filter((task) => task.id === litter.id);
    expect(slots.map((task) => task.occurrence.dueTime)).toEqual(["09:00", "19:00"]);
    expect(new Set(slots.map((task) => task.occurrence.id)).size).toBe(2);

    const [morning, evening] = slots as [TaskRecord, TaskRecord];
    expect((await call(other.context, { kind: "complete-task", id: litter.id, occurrenceId: morning.occurrence.id, completed: true })).status()).toBe(404);
    await parsed(await call(owner.context, { kind: "complete-task", id: litter.id, occurrenceId: morning.occurrence.id, completed: true }));
    const after = (await myDay(owner.context)).today.filter((task) => task.id === litter.id);
    expect(after.map((task) => task.occurrence.status)).toEqual(["completed", "pending"]);
    // The task now shows the evening one to tick off.
    expect((await getTask(owner.context, litter.id)).occurrence.id).toBe(evening.occurrence.id);

    // Tomorrow has two new, distinct occurrences.
    const database = await testDatabase();
    try {
      const rows = await database.query('SELECT "nominalKey", "dueTime", status FROM "TaskOccurrence" WHERE "taskId"=$1 AND "dueDate"=$2 ORDER BY "dueTime"', [litter.id, dayInZone("UTC", 1)]);
      expect(rows.rows).toEqual([{ nominalKey: `d:${dayInZone("UTC", 1)}@09:00`, dueTime: "09:00", status: "pending" }, { nominalKey: `d:${dayInZone("UTC", 1)}@19:00`, dueTime: "19:00", status: "pending" }]);
    } finally { await database.end(); }

    // Adding a third time replaces only untouched repeats from today on; the done morning one stays.
    const current = await getTask(owner.context, litter.id);
    await parsed(await call(owner.context, { kind: "update-task", id: litter.id, version: current.version, draft: draft({ title: "Clean the litter box", dueTime: "09:00", repeat: { ...daily, times: ["09:00", "13:00", "19:00"] } }) }));
    const edited = (await myDay(owner.context)).today.filter((task) => task.id === litter.id);
    expect(edited.map((task) => [task.occurrence.dueTime, task.occurrence.status])).toEqual([["09:00", "completed"], ["13:00", "pending"], ["19:00", "pending"]]);
    expect(edited[0]!.occurrence.id).toBe(morning.occurrence.id);

    const view = taskResultSchema.parse(await (await call(owner.context, { kind: "calendar", from: dayInZone("UTC", 2), to: dayInZone("UTC", 3) })).json());
    if (view.kind !== "calendar") { throw new Error("Calendar failed."); }
    expect(view.planned.filter((repeat) => repeat.taskId === litter.id).map((repeat) => `${repeat.date} ${repeat.time}`)).toEqual(
      [2, 3].flatMap((offset) => ["09:00", "13:00", "19:00"].map((time) => `${dayInZone("UTC", offset)} ${time}`)));
  } finally { await owner.context.dispose(); await other.context.dispose(); }
});

test("the task editor adds a second time of day and My Day shows 1 of 2", async ({ page }) => {
  const owner = await verifiedAccount();
  await owner.context.put("/api/v1/settings", { data: { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY" } });
  await page.context().addCookies((await owner.context.storageState()).cookies);
  try {
    await page.goto("/"); await page.getByRole("button", { name: "Tasks", exact: true }).click();
    await page.getByRole("button", { name: "Add task", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("What needs doing?", { exact: true }).fill("Clean the litter box");
    await dialog.getByRole("button", { name: "Change", exact: true }).click();
    await choosePreference(page, "Repeat", "Daily");
    await expect(dialog.getByText("Choose a time under When to add more times of day.")).toBeVisible();
    await dialog.getByLabel("At", { exact: true }).fill("09:00");
    await dialog.getByRole("button", { name: "+ Add a time", exact: true }).click();
    await expect(dialog.getByLabel("Time 2", { exact: true })).toHaveValue("13:00");
    await dialog.getByLabel("Time 2", { exact: true }).fill("19:00");
    await page.screenshot({ path: test.info().outputPath("times-editor.png") });
    await dialog.getByRole("button", { name: "Add task", exact: true }).click();
    await expect(dialog).toHaveCount(0);

    await page.getByRole("button", { name: "My Day", exact: true }).first().click();
    await expect(page.getByRole("region", { name: /^Morning/ })).toContainText("09:00 · 1 of 2 today");
    await expect(page.getByRole("region", { name: /^Evening/ })).toContainText("19:00 · 2 of 2 today");
    await page.getByRole("region", { name: /^Morning/ }).getByRole("checkbox", { name: "Done: Clean the litter box", exact: true }).click();
    await expect(page.getByRole("region", { name: /^Morning/ }).getByRole("checkbox", { name: "Done: Clean the litter box", exact: true })).toBeChecked();
    await expect(page.getByRole("region", { name: /^Evening/ }).getByRole("checkbox", { name: "Done: Clean the litter box", exact: true })).not.toBeChecked();
    await page.screenshot({ path: test.info().outputPath("times-my-day.png"), fullPage: true });
  } finally { await owner.context.dispose(); }
});
