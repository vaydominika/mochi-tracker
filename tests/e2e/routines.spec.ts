import { expect, test, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { taskResultSchema, type RepeatRule, type TaskDraft } from "@mochi/api-contracts";
import { testDatabase, verifiedAccount } from "./account-fixtures";

const call = (context: APIRequestContext, data: unknown) => context.post("/api/v1/tasks", { data });
const draft: TaskDraft = { title: "Plan dinner", notes: "", priority: "normal", categoryId: null, dueDate: null, dueTime: null, timezone: null, repeat: null };
const daily: RepeatRule = { frequency: "daily", interval: 1, weekdays: [], flexible: false, until: null, missed: "keep", times: [] };
function day(offset = 0) { return new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10); }
async function createTask(context: APIRequestContext, fields: Partial<TaskDraft>) {
  const result = taskResultSchema.parse(await (await call(context, { kind: "create-task", commandId: randomUUID(), draft: { ...draft, ...fields } })).json());
  if (result.kind !== "task") { throw new Error("Task fixture failed."); } return result.task;
}
async function routines(context: APIRequestContext) {
  const response = await call(context, { kind: "list-routines" });
  expect(response.status()).toBe(200); expect(response.headers()["cache-control"]).toBe("no-store");
  const result = taskResultSchema.parse(await response.json());
  if (result.kind !== "routines") { throw new Error("Routines failed."); } return result;
}
test.beforeEach(async () => {
  const database = await testDatabase();
  try { await database.query('DELETE FROM "RateLimit"'); } finally { await database.end(); }
});

test("routines list each owner's repeating tasks with next dates and recent history", async () => {
  const a = await verifiedAccount(); const b = await verifiedAccount();
  try {
    for (const owner of [a, b]) { await owner.context.put("/api/v1/settings", { data: { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY" } }); }
    const feed = await createTask(a.context, { title: "Feed the fish", dueDate: day(0), timezone: "UTC", repeat: daily });
    await createTask(a.context, { title: "One-off errand", dueDate: day(0), timezone: "UTC" });
    const archived = await createTask(a.context, { title: "Archived routine", dueDate: day(0), timezone: "UTC", repeat: daily });
    await call(a.context, { kind: "archive-task", id: archived.id, version: archived.version, archived: true });
    await createTask(a.context, { title: "Any day bedding", dueDate: day(0), timezone: "UTC", repeat: { ...daily, frequency: "weekly", flexible: true } });
    await createTask(b.context, { title: "Someone else's", dueDate: day(0), timezone: "UTC", repeat: daily });

    // Pretend the fish routine began four days ago: one done, one skipped, one forgotten.
    const database = await testDatabase();
    try {
      const rows: [number, string, string | null][] = [[-3, "completed", new Date(Date.now() - 3 * 86400000).toISOString()], [-2, "skipped", null], [-1, "pending", null]];
      for (const [offset, status, completedAt] of rows) {
        await database.query('INSERT INTO "TaskOccurrence" (id,"userId","taskId","nominalKey","windowStart","dueDate",timezone,status,"completedAt") VALUES ($1,$2,$3,$4,$5,$5,$6,$7,$8)', [randomUUID(), a.id, feed.id, `d:${day(offset)}`, day(offset), "UTC", status, completedAt]);
      }
    } finally { await database.end(); }

    const result = await routines(a.context);
    expect(result.date).toBe(day(0));
    expect(result.routines.map((routine) => routine.task.title)).toEqual(["Any day bedding", "Feed the fish"]);
    const fish = result.routines.find((routine) => routine.task.id === feed.id)!;
    expect(fish.next).toEqual([day(1), day(2), day(3)]);
    expect(fish.history).toEqual([{ date: day(-1), status: "waiting" }, { date: day(-2), status: "skipped" }, { date: day(-3), status: "completed" }]);
    expect(fish.doneLast30).toBe(1); expect(fish.lastDone).not.toBeNull();
    // The oldest one still waiting is what the routine shows to tick off.
    expect(fish.task.occurrence.dueDate).toBe(day(-1));
    expect(result.routines.find((routine) => routine.task.title === "Any day bedding")!.next).toHaveLength(3);

    expect((await routines(b.context)).routines.map((routine) => routine.task.title)).toEqual(["Someone else's"]);
    expect(JSON.stringify(await routines(b.context))).not.toContain(a.id);
    expect((await call(a.context, { kind: "list-routines", userId: b.id })).status()).toBe(400);
  } finally { await a.context.dispose(); await b.context.dispose(); }
});

test("the Routines screen shows a routine, ticks it off and edits it", async ({ page }) => {
  const owner = await verifiedAccount();
  await owner.context.put("/api/v1/settings", { data: { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY" } });
  await page.context().addCookies((await owner.context.storageState()).cookies);
  const errors: string[] = [];
  page.on("pageerror", (error) => { errors.push(error.message); });
  try {
    await page.goto("/");
    await page.getByRole("button", { name: "Routines", exact: true }).click();
    await expect(page.getByRole("heading", { name: "No routines yet.", exact: true })).toBeVisible();
    await createTask(owner.context, { title: "Water the basil", dueDate: day(0), dueTime: "08:00", timezone: "UTC", repeat: { ...daily, frequency: "weekly", weekdays: [] } });
    await page.reload();
    await page.getByRole("button", { name: "Routines", exact: true }).click();
    const card = page.getByRole("listitem").filter({ hasText: "Water the basil" });
    await expect(card).toContainText(/Every week on \w{3} · 08:00/);
    await expect(card).toContainText("Not done yet");
    const check = card.getByRole("checkbox", { name: "Done: Water the basil", exact: true });
    await check.click();
    await expect(check).toBeChecked();
    await expect(page.getByRole("main").getByRole("status").first()).toContainText("Yay! “Water the basil” is done.");
    await expect(card).toContainText("Last done today · 1 time in 30 days");
    await expect(check).toBeFocused();
    await page.screenshot({ path: test.info().outputPath("routines.png"), fullPage: true });

    await card.getByRole("button", { name: "Edit routine Water the basil", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Edit routine" });
    await dialog.getByLabel("What needs doing?").fill("Water the basil and mint");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("main").getByRole("status").first()).toContainText("Routine saved.");
    await expect(page.getByRole("button", { name: "Edit routine Water the basil and mint", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Edit routine Water the basil and mint", exact: true })).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  } finally { await owner.context.dispose(); }
});
