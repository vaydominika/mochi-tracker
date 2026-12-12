import { expect, test, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { taskResultSchema, type TaskDraft, type TaskRecord, type TaskResult } from "@mochi/api-contracts";
import { testDatabase, verifiedAccount } from "./account-fixtures";

const dates = { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY" };
const draft: TaskDraft = { title: "Groceries", notes: "", priority: "normal", categoryId: null, dueDate: null, dueTime: null, timezone: null, repeat: null };
const call = (context: APIRequestContext, data: unknown) => context.post("/api/v1/tasks", { data });
async function run<K extends TaskResult["kind"]>(context: APIRequestContext, data: unknown, kind: K): Promise<Extract<TaskResult, { kind: K }>> {
  const response = await call(context, data);
  expect(response.status(), JSON.stringify(data)).toBe(200);
  const result = taskResultSchema.parse(await response.json());
  if (result.kind !== kind) { throw new Error(`Expected ${kind}, got ${result.kind}.`); }
  return result as Extract<TaskResult, { kind: K }>;
}
const createTask = async (context: APIRequestContext, fields: Partial<TaskDraft> = {}): Promise<TaskRecord> => (await run(context, { kind: "create-task", commandId: randomUUID(), draft: { ...draft, ...fields } }, "task")).task;
const today = () => new Date().toISOString().slice(0, 10);

test.beforeEach(async () => {
  const database = await testDatabase();
  try { await database.query('DELETE FROM "RateLimit"'); } finally { await database.end(); }
});

test("a task keeps a little checklist that can be ticked step by step, only by its owner", async () => {
  const a = await verifiedAccount(); const b = await verifiedAccount();
  try {
    const task = await createTask(a.context, { steps: [{ title: "Oat milk", done: false }, { title: "Bread", done: false }] });
    expect(task.steps.map((step) => [step.title, step.done])).toEqual([["Oat milk", false], ["Bread", false]]);
    const [milk, bread] = task.steps;
    const ticked = await run(a.context, { kind: "tick-step", id: task.id, stepId: milk!.id, done: true }, "task");
    expect(ticked.task.steps[0]!.done).toBe(true);
    // Ticking is idempotent, leaves the task itself to do and keeps its version.
    const again = await run(a.context, { kind: "tick-step", id: task.id, stepId: milk!.id, done: true }, "task");
    expect(again.task.occurrence.status).toBe("pending");
    expect(again.task.version).toBe(task.version);
    // Someone else can neither tick nor see the steps.
    expect((await call(b.context, { kind: "tick-step", id: task.id, stepId: bread!.id, done: true })).status()).toBe(404);
    expect((await call(b.context, { kind: "tick-step", id: randomUUID(), stepId: bread!.id, done: true })).status()).toBe(404);
    // A save from an older client (no steps) keeps them; a save with steps replaces them, keeping ids.
    const kept = (await run(a.context, { kind: "update-task", id: task.id, version: task.version, draft: { ...draft, title: "Groceries!" } }, "task")).task;
    expect(kept.steps).toHaveLength(2);
    const replaced = (await run(a.context, { kind: "update-task", id: kept.id, version: kept.version, draft: { ...draft, steps: [{ id: bread!.id, title: "Rye bread", done: true }, { title: "Apples", done: false }] } }, "task")).task;
    expect(replaced.steps.map((step) => step.title)).toEqual(["Rye bread", "Apples"]);
    expect(replaced.steps[0]!.id).toBe(bread!.id);
    // Another account's step id cannot be smuggled in: it becomes a new step.
    const other = await createTask(b.context, { steps: [{ title: "Secret", done: false }] });
    const smuggled = (await run(a.context, { kind: "update-task", id: replaced.id, version: replaced.version, draft: { ...draft, steps: [{ id: other.steps[0]!.id, title: "Mine", done: false }] } }, "task")).task;
    expect(smuggled.steps[0]!.id).not.toBe(other.steps[0]!.id);
    expect((await run(b.context, { kind: "get-task", id: other.id }, "task")).task.steps.map((step) => step.title)).toEqual(["Secret"]);
  } finally { await a.context.dispose(); await b.context.dispose(); }
});

test("stickies are private, retry-safe and versioned", async () => {
  const a = await verifiedAccount(); const b = await verifiedAccount();
  try {
    const commandId = randomUUID();
    const first = (await run(a.context, { kind: "create-sticky", commandId, draft: { text: "Film: Totoro", color: "lemon" } }, "sticky")).sticky;
    // A retried save returns the same sticky instead of a second one.
    expect((await run(a.context, { kind: "create-sticky", commandId, draft: { text: "Film: Totoro", color: "lemon" } }, "sticky")).sticky.id).toBe(first.id);
    expect((await call(a.context, { kind: "create-sticky", commandId, draft: { text: "Something else", color: "lemon" } })).status()).toBe(409);
    const updated = (await run(a.context, { kind: "update-sticky", id: first.id, version: first.version, draft: { text: "Film: Totoro, with tea", color: "sakura" } }, "sticky")).sticky;
    expect(updated).toMatchObject({ text: "Film: Totoro, with tea", color: "sakura", version: first.version + 1 });
    expect((await call(a.context, { kind: "update-sticky", id: first.id, version: first.version, draft: { text: "Old", color: "lemon" } })).status()).toBe(409);
    expect((await run(b.context, { kind: "list-stickies" }, "stickies")).stickies).toEqual([]);
    expect((await call(b.context, { kind: "update-sticky", id: first.id, version: updated.version, draft: { text: "Mine now", color: "lemon" } })).status()).toBe(404);
    expect((await call(b.context, { kind: "delete-sticky", id: first.id, version: updated.version })).status()).toBe(404);
    expect((await run(a.context, { kind: "list-stickies" }, "stickies")).stickies.map((sticky) => sticky.text)).toEqual(["Film: Totoro, with tea"]);
    await run(a.context, { kind: "delete-sticky", id: first.id, version: updated.version }, "deleted");
    // A late retry of the first save cannot bring it back.
    expect((await call(a.context, { kind: "create-sticky", commandId, draft: { text: "Film: Totoro", color: "lemon" } })).status()).toBe(404);
    expect((await run(a.context, { kind: "list-stickies" }, "stickies")).stickies).toEqual([]);
  } finally { await a.context.dispose(); await b.context.dispose(); }
});

test("the week counts what each account finished and the points it earned", async () => {
  const a = await verifiedAccount(); const b = await verifiedAccount();
  try {
    await a.context.put("/api/v1/settings", { data: dates });
    await b.context.put("/api/v1/settings", { data: dates });
    const plain = await createTask(a.context, { title: "Water the plants" });
    const important = await createTask(a.context, { title: "Pay the rent", priority: "high" });
    await createTask(a.context, { title: "Not yet" });
    await run(a.context, { kind: "complete-task", id: plain.id, completed: true }, "task");
    await run(a.context, { kind: "complete-task", id: important.id, completed: true }, "task");
    const week = (await run(a.context, { kind: "my-week", weeksAgo: 0 }, "week")).week;
    expect(week).toMatchObject({ total: 2, points: 25, weeksAgo: 0 });
    expect(week.days).toHaveLength(7);
    expect(week.from <= today() && today() <= week.to).toBe(true);
    expect(week.days.find((day) => day.date === today())).toEqual({ date: today(), done: 2, points: 25 });
    expect(week.finished.map((row) => row.title).sort()).toEqual(["Pay the rent", "Water the plants"]);
    // Undoing takes it out of the week again.
    await run(a.context, { kind: "complete-task", id: plain.id, completed: false }, "task");
    expect((await run(a.context, { kind: "my-week", weeksAgo: 0 }, "week")).week).toMatchObject({ total: 1, points: 15 });
    expect((await run(a.context, { kind: "my-week", weeksAgo: 1 }, "week")).week).toMatchObject({ total: 0, points: 0 });
    expect((await run(b.context, { kind: "my-week", weeksAgo: 0 }, "week")).week).toMatchObject({ total: 0, points: 0, finished: [] });
  } finally { await a.context.dispose(); await b.context.dispose(); }
});

test("reminders come due once per device, never for someone else, and stop once the task is done", async () => {
  const a = await verifiedAccount(); const b = await verifiedAccount();
  try {
    await a.context.put("/api/v1/settings", { data: dates });
    // Due ten minutes from now (to the minute), with a reminder ten minutes before: due now.
    const due = new Date(Math.floor(Date.now() / 60000) * 60000 + 10 * 60000);
    const dueDate = due.toISOString().slice(0, 10);
    const dueTime = due.toISOString().slice(11, 16);
    const task = await createTask(a.context, { title: "Call Grandma", dueDate, dueTime, timezone: "UTC", reminders: [10] });
    expect(task.reminders).toEqual([10]);
    const later = await createTask(a.context, { title: "Later on", dueDate, dueTime, timezone: "UTC", reminders: [0] });
    const laptop = randomUUID(); const desktop = randomUUID();
    const first = (await run(a.context, { kind: "desktop-reminders", deviceId: laptop }, "reminders")).reminders;
    expect(first).toEqual([{ id: expect.any(String), title: "Call Grandma", body: `In 10 minutes · ${dueTime}` }]);
    expect((await run(a.context, { kind: "desktop-reminders", deviceId: laptop }, "reminders")).reminders).toEqual([]);
    expect((await run(a.context, { kind: "desktop-reminders", deviceId: desktop }, "reminders")).reminders.map((row) => row.title)).toEqual(["Call Grandma"]);
    expect((await run(b.context, { kind: "desktop-reminders", deviceId: laptop }, "reminders")).reminders).toEqual([]);
    // Finished tasks are not reminded; neither are archived ones.
    await run(a.context, { kind: "complete-task", id: task.id, completed: true }, "task");
    expect((await run(a.context, { kind: "desktop-reminders", deviceId: randomUUID() }, "reminders")).reminders).toEqual([]);
    // Reminders need a day, and losing its date takes a task's reminders with it.
    expect((await call(a.context, { kind: "update-task", id: later.id, version: later.version, draft: { ...draft, title: later.title, reminders: [0] } })).status()).toBe(400);
    const undated = (await run(a.context, { kind: "update-task", id: later.id, version: later.version, draft: { ...draft, title: later.title } }, "task")).task;
    expect(undated.reminders).toEqual([]);
  } finally { await a.context.dispose(); await b.context.dispose(); }
});

test("push devices belong to whoever turned reminders on, and only they can test or remove them", async () => {
  const a = await verifiedAccount(); const b = await verifiedAccount();
  try {
    const status = await run(a.context, { kind: "push-status", endpoint: null }, "push");
    expect(status.publicKey).toMatch(/^[A-Za-z0-9_-]{80,}$/);
    expect(status).toMatchObject({ subscribed: false, devices: 0 });
    const endpoint = `https://push.invalid/mochi-test/${randomUUID()}`;
    const subscription = { endpoint, keys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" } };
    expect(await run(a.context, { kind: "subscribe-push", subscription, label: "iPhone" }, "push")).toMatchObject({ subscribed: true, devices: 1 });
    expect((await call(a.context, { kind: "subscribe-push", subscription: { ...subscription, endpoint: "http://push.invalid/x" }, label: "" })).status()).toBe(400);
    // Someone else cannot see, test or remove it.
    expect(await run(b.context, { kind: "push-status", endpoint }, "push")).toMatchObject({ subscribed: false, devices: 0 });
    expect((await call(b.context, { kind: "test-push", endpoint })).status()).toBe(404);
    await run(b.context, { kind: "unsubscribe-push", endpoint }, "push");
    expect(await run(a.context, { kind: "push-status", endpoint }, "push")).toMatchObject({ subscribed: true, devices: 1 });
    // An unreachable push service is reported honestly, never as delivered.
    const failed = await call(a.context, { kind: "test-push", endpoint });
    expect(failed.status()).toBe(502);
    expect((await failed.json()).code).toBe("PUSH_FAILED");
    expect(await run(a.context, { kind: "unsubscribe-push", endpoint }, "push")).toMatchObject({ subscribed: false, devices: 0 });
  } finally { await a.context.dispose(); await b.context.dispose(); }
});

test("steps, quick search, stickies, the week and the reminders tab work on this screen size", async ({ page }) => {
  const owner = await verifiedAccount();
  await owner.context.put("/api/v1/settings", { data: dates });
  await createTask(owner.context, { title: "Groceries", dueDate: today(), timezone: "UTC", steps: [{ title: "Oat milk", done: false }, { title: "Bread", done: false }] });
  const watered = await createTask(owner.context, { title: "Water the plants" });
  await run(owner.context, { kind: "complete-task", id: watered.id, completed: true }, "task");
  await page.context().addCookies((await owner.context.storageState()).cookies);
  const errors: string[] = [];
  page.on("pageerror", (error) => { errors.push(error.message); });
  const phone = (page.viewportSize()?.width ?? 1000) < 760;
  try {
    await page.goto("/");
    // A step is ticked right from My Day; the task itself stays to do.
    await page.getByRole("button", { name: "0 of 2 steps done for Groceries" }).click();
    await page.getByRole("checkbox", { name: "Oat milk" }).click();
    await expect(page.getByRole("button", { name: "1 of 2 steps done for Groceries" })).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "Done: Groceries" })).toHaveAttribute("aria-checked", "false");

    // Quick search finds a task by name and opens it.
    if (phone) { await page.getByRole("button", { name: "Search tasks" }).click(); } else { await page.keyboard.press("Control+k"); }
    const search = page.getByRole("dialog", { name: "Find a task" });
    await search.getByRole("searchbox", { name: "Task name" }).fill("groc");
    await search.getByRole("button", { name: /Groceries/u }).click();
    const editor = page.getByRole("dialog", { name: "Edit task" });
    await expect(editor.getByLabel("What needs doing?")).toHaveValue("Groceries");
    await expect(editor.getByRole("textbox", { name: "Step 1" })).toHaveValue("Oat milk");
    await editor.getByRole("button", { name: "On the day, at 9:00" }).click();
    await editor.getByRole("textbox", { name: "New step" }).fill("Apples");
    await editor.getByRole("button", { name: "Save" }).click();
    await expect(editor.getByLabel("What needs doing?")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "1 of 3 steps done for Groceries" })).toBeVisible();
    const saved = (await run(owner.context, { kind: "list-tasks", query: { search: "Groceries", archived: false, category: "all", priority: "all", schedule: "all", status: "all", sort: "soonest", page: 0 } }, "tasks")).tasks[0]!;
    expect(saved.reminders).toEqual([0]);

    // The week, from My Day.
    await page.getByRole("button", { name: "Your week" }).click();
    await expect(page.getByRole("heading", { name: "Your week", level: 1 })).toBeVisible();
    await expect(page.getByRole("region", { name: "Week in numbers" })).toContainText("1thing finished");
    await expect(page.getByText("Water the plants")).toBeVisible();

    // A sticky, then turned into a task.
    await page.getByRole("button", { name: "Stickies", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Stickies", level: 1 })).toBeVisible();
    await page.getByRole("textbox", { name: "New sticky" }).fill("Book the vet\nAsk about Miso's teeth");
    await page.getByRole("button", { name: "Stick it" }).click();
    await expect(page.getByRole("textbox", { name: "Sticky note" })).toHaveValue("Book the vet\nAsk about Miso's teeth");
    await page.getByRole("button", { name: "Make a task" }).click();
    await expect(page.getByRole("status")).toHaveText("“Book the vet” is now a task for today.");
    await expect(page.getByRole("textbox", { name: "Sticky note" })).toHaveCount(0);

    // Reminders for this device live in Settings; the browser asks only when the button is pressed.
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("tab", { name: "Reminders" }).click();
    await expect(page.getByRole("button", { name: "Turn on reminders here" })).toBeVisible();
    expect(errors).toEqual([]);
  } finally { await owner.context.dispose(); }
});
