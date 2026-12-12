import { expect, test, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { taskResultSchema, type TaskDraft, type TaskRecord } from "@mochi/api-contracts";
import { testDatabase, verifiedAccount } from "./account-fixtures";

const dates = { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY" };
const draft: TaskDraft = { title: "Water the plants", notes: "", priority: "normal", categoryId: null, dueDate: null, dueTime: null, timezone: null, repeat: null };
const call = (context: APIRequestContext, data: unknown) => context.post("/api/v1/tasks", { data });
const today = () => new Date().toISOString().slice(0, 10);
async function createTask(context: APIRequestContext, fields: Partial<TaskDraft> = {}): Promise<TaskRecord> {
  const result = taskResultSchema.parse(await (await call(context, { kind: "create-task", commandId: randomUUID(), draft: { ...draft, ...fields } })).json());
  if (result.kind !== "task") { throw new Error("Task fixture failed."); } return result.task;
}
async function complete(context: APIRequestContext, task: TaskRecord, completed: boolean, occurrenceId?: string) {
  const response = await call(context, { kind: "complete-task", id: task.id, completed, ...(occurrenceId ? { occurrenceId } : {}) });
  expect(response.status()).toBe(200);
  const result = taskResultSchema.parse(await response.json());
  if (result.kind !== "task") { throw new Error("Completion failed."); } return result;
}
async function points(context: APIRequestContext) {
  const result = taskResultSchema.parse(await (await call(context, { kind: "my-day" })).json());
  if (result.kind !== "my-day") { throw new Error("My Day failed."); } return result.progress;
}
test.beforeEach(async () => {
  const database = await testDatabase();
  try { await database.query('DELETE FROM "RateLimit"'); } finally { await database.end(); }
});

test("finishing tasks earns points, retries earn nothing more, undo takes them back and each account keeps its own", async () => {
  const a = await verifiedAccount(); const b = await verifiedAccount();
  try {
    await a.context.put("/api/v1/settings", { data: dates });
    await b.context.put("/api/v1/settings", { data: dates });
    expect(await points(a.context)).toEqual({ points: 0, showLevel: true });
    const plain = await createTask(a.context);
    const important = await createTask(a.context, { title: "Pay the rent", priority: "high" });
    expect((await complete(a.context, plain, true)).progress).toEqual({ points: 10, showLevel: true });
    // A repeated request is idempotent and earns nothing extra.
    expect((await complete(a.context, plain, true)).progress?.points).toBe(10);
    expect((await complete(a.context, important, true)).progress?.points).toBe(25);
    // Changing the priority later does not change what undo takes back.
    const saved = taskResultSchema.parse(await (await call(a.context, { kind: "update-task", id: important.id, version: important.version, draft: { ...draft, title: important.title, priority: "low" } })).json());
    expect(saved.kind).toBe("task");
    expect((await complete(a.context, important, false)).progress?.points).toBe(10);
    expect((await complete(a.context, important, false)).progress?.points).toBe(10);
    // Someone else cannot tick off this task, and their points stay their own.
    expect((await call(b.context, { kind: "complete-task", id: plain.id, completed: false })).status()).toBe(404);
    expect(await points(b.context)).toEqual({ points: 0, showLevel: true });
    // Deleting a finished task keeps the points it earned.
    const current = taskResultSchema.parse(await (await call(a.context, { kind: "get-task", id: plain.id })).json());
    if (current.kind !== "task") { throw new Error("Get failed."); }
    expect((await call(a.context, { kind: "delete-task", id: plain.id, version: current.task.version })).status()).toBe(200);
    expect((await points(a.context)).points).toBe(10);
    // Skipping a repeat earns nothing.
    const daily = await createTask(a.context, { title: "Stretch", dueDate: today(), timezone: "UTC", repeat: { frequency: "daily", interval: 1, weekdays: [], flexible: false, until: null, missed: "keep", times: [] } });
    await call(a.context, { kind: "skip-task", id: daily.id, occurrenceId: daily.occurrence.id });
    expect((await points(a.context)).points).toBe(10);
    expect((await complete(a.context, daily, true, daily.occurrence.id)).progress?.points).toBe(20);
  } finally { await a.context.dispose(); await b.context.dispose(); }
});

test("the level shows quietly on My Day, cheers on a level up, and can be hidden in Settings", async ({ page }) => {
  const owner = await verifiedAccount();
  await owner.context.put("/api/v1/settings", { data: dates });
  // Four finished tasks: 40 of the 50 points level 1 needs.
  for (let index = 0; index < 4; index += 1) { await complete(owner.context, await createTask(owner.context, { title: `Warm up ${index}` }), true); }
  await createTask(owner.context, { title: "Fold the laundry", dueDate: today(), timezone: "UTC" });
  await page.context().addCookies((await owner.context.storageState()).cookies);
  const errors: string[] = [];
  page.on("pageerror", (error) => { errors.push(error.message); });
  try {
    await page.goto("/");
    await expect(page.getByText("Level 1", { exact: true })).toBeVisible();
    const bar = page.getByRole("progressbar", { name: "Points towards level 2" });
    await expect(bar).toHaveAttribute("aria-valuetext", "40 of 50 points");

    await page.getByRole("checkbox", { name: "Done: Fold the laundry" }).click();
    await expect(page.getByRole("status")).toContainText("“Fold the laundry” is done. You reached level 2!");
    await expect(page.getByText("Level 2", { exact: true })).toBeVisible();
    await expect(page.getByRole("progressbar", { name: "Points towards level 3" })).toHaveAttribute("aria-valuetext", "0 of 75 points");
    // Undo takes the points back, and the level with them.
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(page.getByText("Level 1", { exact: true })).toBeVisible();
    await expect(page.getByRole("progressbar", { name: "Points towards level 2" })).toHaveAttribute("aria-valuetext", "40 of 50 points");

    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("tab", { name: "Appearance", exact: true }).click();
    const levelSwitch = page.getByRole("switch", { name: "Show my level", exact: true });
    await expect(levelSwitch).toBeChecked();
    await levelSwitch.click();
    await expect(page.getByRole("status")).toHaveText("Your level is hidden. Your points still count.");
    await expect.poll(async () => (await points(owner.context)).showLevel).toBe(false);
    // Mochi's own switch is untouched.
    expect((await (await owner.context.get("/api/v1/settings")).json()).settings).toMatchObject({ showLevel: false, showMascot: true });

    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("progressbar")).toHaveCount(0);
    await page.getByRole("checkbox", { name: "Done: Fold the laundry" }).click();
    await expect(page.getByRole("status")).toHaveText(/^Yay! “Fold the laundry” is done\. Undo$/);
    expect((await points(owner.context)).points).toBe(50);
    expect(errors).toEqual([]);
  } finally { await owner.context.dispose(); }
});
