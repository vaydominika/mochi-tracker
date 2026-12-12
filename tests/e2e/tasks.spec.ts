import { expect, test, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { defaultTaskQuery, taskResultSchema, type TaskDraft, type TaskRecord } from "@mochi/api-contracts";
import { accountRequest, fixtureEmail, signUp, testDatabase, verifiedAccount } from "./account-fixtures";
import { choosePreference } from "./preference-controls";

const draft: TaskDraft = { title: "Plan dinner", notes: "Private dinner notes", priority: "normal", categoryId: null, dueDate: null, dueTime: null, timezone: null, repeat: null };
const call = (context: APIRequestContext, data: unknown) => context.post("/api/v1/tasks", { data });
async function createTask(context: APIRequestContext, fields: Partial<TaskDraft> = {}) {
  const response = await call(context, { kind: "create-task", commandId: randomUUID(), draft: { ...draft, ...fields } });
  expect(response.status()).toBe(200);
  const result = taskResultSchema.parse(await response.json());
  if (result.kind !== "task") { throw new Error("Task fixture failed."); } return result.task;
}
test.beforeEach(async () => {
  const database = await testDatabase();
  try { await database.query('DELETE FROM "RateLimit"'); } finally { await database.end(); }
});

test("task API requires verified ownership, trusted JSON and bounded validated details", async () => {
  const guest = await accountRequest(); const owner = await verifiedAccount();
  try {
    expect((await call(guest, { kind: "list-tasks", query: defaultTaskQuery })).status()).toBe(401);
    await signUp(guest, fixtureEmail());
    expect((await call(guest, { kind: "create-task", commandId: randomUUID(), draft })).status()).toBe(401);
    for (const details of [{ ...draft, userId: "forged" }, { ...draft, title: "  " }, { ...draft, dueDate: "2026-02-30", timezone: "UTC" }, { ...draft, dueTime: "12:00" }, { ...draft, dueDate: "2026-01-01", timezone: "Mars/Test" }, { ...draft, notes: "x".repeat(4001) }]) {
      expect((await call(owner.context, { kind: "create-task", commandId: randomUUID(), draft: details })).status()).toBe(400);
    }
    expect((await call(owner.context, { kind: "list-tasks", query: { ...defaultTaskQuery, userId: owner.id } })).status()).toBe(400);
    expect((await call(owner.context, { kind: "create-task", commandId: randomUUID(), draft: { ...draft, notes: "x".repeat(25000) } })).status()).toBe(413);
    expect((await owner.context.post("/api/v1/tasks", { headers: { origin: "https://evil.example" }, data: { kind: "list-categories" } })).status()).toBe(403);
    expect((await owner.context.post("/api/v1/tasks", { headers: { "content-type": "text/plain" }, data: "{}" })).status()).toBe(415);
    expect((await owner.context.post("/api/v1/tasks", { headers: { "content-type": "application/json" }, data: "{" })).status()).toBe(400);
    for (const dueDate of ["2026-03-29", "2026-10-25"]) {
      const response = await call(owner.context, { kind: "create-task", commandId: randomUUID(), draft: { ...draft, dueDate, dueTime: "02:30", timezone: "Europe/Budapest" } });
      expect(response.status()).toBe(400); expect((await response.json()).code).toBe("INVALID_TIME");
    }
  } finally { await guest.dispose(); await owner.context.dispose(); }
});

test("two users cannot read, update, archive, delete or attach another user's tasks/categories", async () => {
  const a = await verifiedAccount(); const b = await verifiedAccount();
  try {
    const category = (await (await call(a.context, { kind: "create-category", commandId: randomUUID(), draft: { name: "Private home", color: "sakura", icon: "home" } })).json()).category;
    const task = await createTask(a.context, { categoryId: category.id });
    for (const command of [{ kind: "get-task", id: task.id }, { kind: "update-task", id: task.id, version: task.version, draft }, { kind: "archive-task", id: task.id, version: task.version, archived: true }, { kind: "delete-task", id: task.id, version: task.version }, { kind: "update-category", id: category.id, version: 1, draft: { name: "Intruder", color: "taro", icon: "work" } }, { kind: "create-task", commandId: randomUUID(), draft: { ...draft, categoryId: category.id } }]) {
      expect((await call(b.context, command)).status()).toBe(404);
    }
    const list = await call(b.context, { kind: "list-tasks", query: defaultTaskQuery });
    expect(list.headers()["cache-control"]).toBe("no-store"); expect((await list.json()).tasks).toEqual([]);
    const original = (await (await call(a.context, { kind: "get-task", id: task.id })).json()).task;
    expect(original.title).toBe(draft.title); expect(JSON.stringify(original)).not.toContain("userId");
    const database = await testDatabase();
    try {
      await expect(database.query('INSERT INTO "Task" (id,"userId",title,"categoryId","updatedAt") VALUES ($1,$2,$3,$4,NOW())', [randomUUID(), b.id, "Forged", category.id])).rejects.toMatchObject({ code: "23503" });
      await expect(database.query('INSERT INTO "TaskOccurrence" (id,"userId","taskId","nominalKey") VALUES ($1,$2,$3,$4)', [randomUUID(), b.id, task.id, "forged-test-slot"])).rejects.toMatchObject({ code: "23503" });
    } finally { await database.end(); }
    await b.context.post("/api/auth/sign-out", { data: {} });
    expect((await call(b.context, { kind: "list-tasks", query: defaultTaskQuery })).status()).toBe(401);
  } finally { await a.context.dispose(); await b.context.dispose(); }
});

test("creation retries, stale edits, archive/restore and physical deletion preserve the right identity", async () => {
  const owner = await verifiedAccount();
  try {
    const command = { kind: "create-task", commandId: randomUUID(), draft: { ...draft, dueDate: "2026-12-10", dueTime: "08:30", timezone: "Europe/Budapest" } };
    const responses = await Promise.all([call(owner.context, command), call(owner.context, command)]);
    expect(responses.map((response) => response.status())).toEqual([200, 200]);
    const task: TaskRecord = (await responses[0]!.json()).task;
    expect((await responses[1]!.json()).task.id).toBe(task.id);
    expect(task.occurrence.dueAt).toBe("2026-12-10T07:30:00.000Z");
    expect((await call(owner.context, { ...command, draft: { ...draft, title: "Different retry" } })).status()).toBe(409);
    const changed: TaskRecord = (await (await call(owner.context, { kind: "update-task", id: task.id, version: 1, draft: { ...draft, title: "Changed", dueDate: "2026-12-10", timezone: "Europe/Budapest" } })).json()).task;
    expect(changed.occurrence.id).toBe(task.occurrence.id); expect(changed.occurrence.dueAt).toBeNull(); expect(changed.occurrence.dueTime).toBeNull();
    expect((await call(owner.context, { kind: "update-task", id: task.id, version: 1, draft })).status()).toBe(409);
    const archived: TaskRecord = (await (await call(owner.context, { kind: "archive-task", id: task.id, version: changed.version, archived: true })).json()).task;
    expect((await (await call(owner.context, { kind: "list-tasks", query: defaultTaskQuery })).json()).total).toBe(0);
    expect((await (await call(owner.context, { kind: "list-tasks", query: { ...defaultTaskQuery, archived: true } })).json()).tasks[0].id).toBe(task.id);
    const replay = await (await call(owner.context, { kind: "archive-task", id: task.id, version: changed.version, archived: true })).json();
    expect(replay.task.version).toBe(archived.version);
    const restored: TaskRecord = (await (await call(owner.context, { kind: "archive-task", id: task.id, version: archived.version, archived: false })).json()).task;
    expect(restored.occurrence.id).toBe(task.occurrence.id);
    expect((await call(owner.context, { kind: "delete-task", id: task.id, version: 1 })).status()).toBe(409);
    expect((await call(owner.context, { kind: "delete-task", id: task.id, version: restored.version })).status()).toBe(200);
    expect((await call(owner.context, { kind: "get-task", id: task.id })).status()).toBe(404);
    expect((await call(owner.context, command)).status()).toBe(410);
    const database = await testDatabase();
    try {
      expect((await database.query('SELECT COUNT(*)::int AS count FROM "TaskOccurrence" WHERE "taskId"=$1', [task.id])).rows[0].count).toBe(0);
      expect((await database.query('SELECT "resourceId",digest FROM "TaskCommandReceipt" WHERE "userId"=$1 AND "commandId"=$2', [owner.id, command.commandId])).rows[0]).toEqual({ resourceId: null, digest: "deleted" });
    } finally { await database.end(); }
  } finally { await owner.context.dispose(); }
});

test("completing a task is owner scoped, idempotent, undoable and keeps the task definition", async () => {
  const a = await verifiedAccount(); const b = await verifiedAccount();
  try {
    const task = await createTask(a.context, { dueDate: "2026-12-10", dueTime: "08:30", timezone: "Europe/Budapest" });
    expect(task.occurrence.status).toBe("pending"); expect(task.occurrence.completedAt).toBeNull();
    expect((await call(b.context, { kind: "complete-task", id: task.id, completed: true })).status()).toBe(404);
    const command = { kind: "complete-task", id: task.id, completed: true };
    const responses = await Promise.all([call(a.context, command), call(a.context, command)]);
    expect(responses.map((response) => response.status())).toEqual([200, 200]);
    const done: TaskRecord[] = await Promise.all(responses.map(async (response) => (await response.json()).task));
    expect(done[0]!.occurrence.status).toBe("completed"); expect(done[0]!.occurrence.id).toBe(task.occurrence.id);
    expect(done[0]!.occurrence.completedAt).not.toBeNull(); expect(done[1]!.occurrence.completedAt).toBe(done[0]!.occurrence.completedAt);
    expect(done[0]!.version).toBe(task.version);
    const replay: TaskRecord = (await (await call(a.context, command)).json()).task;
    expect(replay.occurrence.completedAt).toBe(done[0]!.occurrence.completedAt);
    const list = async (status: "all" | "pending" | "completed") => (await (await call(a.context, { kind: "list-tasks", query: { ...defaultTaskQuery, status } })).json()).tasks.map((row: TaskRecord) => row.id);
    expect(await list("completed")).toEqual([task.id]); expect(await list("pending")).toEqual([]); expect(await list("all")).toEqual([task.id]);
    expect((await (await call(b.context, { kind: "list-tasks", query: { ...defaultTaskQuery, status: "completed" } })).json()).tasks).toEqual([]);
    // An edit with the unchanged version still succeeds, and editing does not undo completion.
    const edited: TaskRecord = (await (await call(a.context, { kind: "update-task", id: task.id, version: task.version, draft: { ...draft, title: "Plan a quiet dinner" } })).json()).task;
    expect(edited.occurrence.status).toBe("completed");
    const undone: TaskRecord = (await (await call(a.context, { kind: "complete-task", id: task.id, completed: false })).json()).task;
    expect(undone.occurrence.status).toBe("pending"); expect(undone.occurrence.completedAt).toBeNull(); expect(undone.occurrence.id).toBe(task.occurrence.id);
    expect(await list("pending")).toEqual([task.id]);
    const database = await testDatabase();
    try {
      await expect(database.query('UPDATE "TaskOccurrence" SET status=$1 WHERE id=$2', ["completed", task.occurrence.id])).rejects.toMatchObject({ code: "23514" });
      await expect(database.query('UPDATE "TaskOccurrence" SET status=$1, "completedAt"=NOW() WHERE id=$2', ["skipped", task.occurrence.id])).rejects.toMatchObject({ code: "23514" });
    } finally { await database.end(); }
  } finally { await a.context.dispose(); await b.context.dispose(); }
});

test("ticking a task off in the UI cheers, keeps focus and can be undone", async ({ page }) => {
  const owner = await verifiedAccount();
  await owner.context.put("/api/v1/settings", { data: { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY" } });
  await createTask(owner.context);
  await page.context().addCookies((await owner.context.storageState()).cookies);
  try {
    await page.goto("/"); await page.getByRole("button", { name: "Tasks", exact: true }).click();
    const check = page.getByRole("checkbox", { name: "Done: Plan dinner", exact: true });
    await expect(check).not.toBeChecked();
    await check.focus(); await page.keyboard.press("Space");
    await expect(check).toBeChecked(); await expect(check).toBeFocused();
    const status = page.getByRole("main").getByRole("status");
    await expect(status).toContainText("Nicely done! “Plan dinner” is ticked off.");
    await expect(page.getByRole("listitem").filter({ hasText: "Plan dinner" })).toContainText("Done");
    await page.screenshot({ path: test.info().outputPath("task-done.png") });
    await page.reload(); await page.getByRole("button", { name: "Tasks", exact: true }).click();
    await expect(page.getByRole("checkbox", { name: "Done: Plan dinner", exact: true })).toBeChecked();
    await page.getByRole("checkbox", { name: "Done: Plan dinner", exact: true }).click();
    await expect(page.getByRole("main").getByRole("status")).toContainText("“Plan dinner” is back on your list.");
    await page.getByRole("checkbox", { name: "Done: Plan dinner", exact: true }).click();
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(page.getByRole("checkbox", { name: "Done: Plan dinner", exact: true })).not.toBeChecked();
    await page.getByRole("checkbox", { name: "Done: Plan dinner", exact: true }).click();
    await page.getByRole("button", { name: "Hide done", exact: true }).click();
    await expect(page.getByRole("heading", { name: "No tasks match these filters.", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Hide done", exact: true }).click();
    await expect(page.getByRole("checkbox", { name: "Done: Plan dinner", exact: true })).toBeChecked();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  } finally { await owner.context.dispose(); }
});

test("search/filter/sort/pagination and category changes remain owner scoped", async () => {
  const owner = await verifiedAccount();
  try {
    const category = (await (await call(owner.context, { kind: "create-category", commandId: randomUUID(), draft: { name: "Home", color: "matcha", icon: "home" } })).json()).category;
    for (let index = 0; index < 31; index++) { await createTask(owner.context, { title: `Task ${String(index).padStart(2, "0")}`, notes: index === 30 ? "Find this private needle" : "", priority: index === 30 ? "high" : "normal", categoryId: index === 30 ? category.id : null }); }
    const first = await (await call(owner.context, { kind: "list-tasks", query: { ...defaultTaskQuery, sort: "title" } })).json();
    expect(first.tasks).toHaveLength(30); expect(first.total).toBe(31); expect(first.tasks[0].title).toBe("Task 00");
    expect((await (await call(owner.context, { kind: "list-tasks", query: { ...defaultTaskQuery, page: 1 } })).json()).tasks).toHaveLength(1);
    expect((await (await call(owner.context, { kind: "list-tasks", query: { ...defaultTaskQuery, search: "NEEDLE", category: category.id, priority: "high", schedule: "undated" } })).json()).total).toBe(1);
    expect((await (await call(owner.context, { kind: "list-tasks", query: { ...defaultTaskQuery, schedule: "dated" } })).json()).total).toBe(0);
    expect((await (await call(owner.context, { kind: "list-tasks", query: { ...defaultTaskQuery, sort: "priority" } })).json()).tasks[0].title).toBe("Task 30");
    const sorted = async (sort: string) => (await (await call(owner.context, { kind: "list-tasks", query: { ...defaultTaskQuery, sort } })).json()).tasks.map((task: { title: string }) => task.title);
    expect((await sorted("oldest"))[0]).toBe("Task 00");
    expect((await sorted("newest"))[0]).toBe("Task 30");
    // Categorised tasks first, then the rest by title.
    expect((await sorted("category")).slice(0, 3)).toEqual(["Task 30", "Task 00", "Task 01"]);
    expect((await call(owner.context, { kind: "update-task", id: first.tasks[5].id, version: first.tasks[5].version, draft: { title: "Task 05 again", notes: "", priority: "normal", categoryId: null, dueDate: null, dueTime: null, timezone: null, repeat: null } })).status()).toBe(200);
    expect((await sorted("changed"))[0]).toBe("Task 05 again");
    expect((await call(owner.context, { kind: "list-tasks", query: { ...defaultTaskQuery, sort: "updatedAt" } })).status()).toBe(400);
    const command = { kind: "update-category", id: category.id, version: 1, draft: { name: "Household", color: "taro", icon: "heart" } };
    expect((await call(owner.context, command)).status()).toBe(200); expect((await call(owner.context, command)).status()).toBe(409);
    expect((await (await call(owner.context, { kind: "list-tasks", query: { ...defaultTaskQuery, category: category.id } })).json()).tasks[0].category.name).toBe("Household");
  } finally { await owner.context.dispose(); }
});

test("soonest first lists what is waiting, then today and later, then undated and done tasks, across pages", async () => {
  const owner = await verifiedAccount();
  try {
    await owner.context.put("/api/v1/settings", { data: { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY" } });
    const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
    const done = await createTask(owner.context, { title: "Already done", dueDate: day(-3), timezone: "UTC" });
    expect((await call(owner.context, { kind: "complete-task", id: done.id, completed: true })).status()).toBe(200);
    await createTask(owner.context, { title: "No date yet" });
    await createTask(owner.context, { title: "Next week", dueDate: day(7), timezone: "UTC" });
    await createTask(owner.context, { title: "Today any time", dueDate: day(0), timezone: "UTC" });
    await createTask(owner.context, { title: "Today at noon", dueDate: day(0), dueTime: "12:00", timezone: "UTC" });
    await createTask(owner.context, { title: "Still waiting", dueDate: day(-2), timezone: "UTC" });
    const list = taskResultSchema.parse(await (await call(owner.context, { kind: "list-tasks", query: defaultTaskQuery })).json());
    if (list.kind !== "tasks") { throw new Error("List failed."); }
    expect(list.tasks.map((task) => task.title)).toEqual(["Still waiting", "Today at noon", "Today any time", "Next week", "No date yet", "Already done"]);
    expect(list.total).toBe(6);
    for (let index = 0; index < 30; index++) { await createTask(owner.context, { title: `Later ${String(index).padStart(2, "0")}`, dueDate: day(30), timezone: "UTC" }); }
    const second = taskResultSchema.parse(await (await call(owner.context, { kind: "list-tasks", query: { ...defaultTaskQuery, page: 1 } })).json());
    if (second.kind !== "tasks") { throw new Error("List failed."); }
    expect(second.total).toBe(36); expect(second.tasks.map((task) => task.title)).toEqual(["Later 26", "Later 27", "Later 28", "Later 29", "No date yet", "Already done"]);
  } finally { await owner.context.dispose(); }
});

test("tasks UI creates categories/tasks, edits, restores and confirms permanent deletion", async ({ page }) => {
  const owner = await verifiedAccount();
  await owner.context.put("/api/v1/settings", { data: { timezone: "Europe/Budapest", weekStart: 1, dateFormat: "DD/MM/YYYY" } });
  await page.context().addCookies((await owner.context.storageState()).cookies);
  try {
    await page.goto("/"); await page.getByRole("button", { name: "Tasks", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Tasks", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Categories", exact: true }).click();
    await page.getByLabel("Category name", { exact: true }).fill("Household");
    await choosePreference(page, "Colour", "Taro"); await choosePreference(page, "Icon", "Home");
    await page.getByRole("button", { name: "Add category", exact: true }).click();
    await expect(page.getByRole("dialog").getByRole("status")).toHaveText("Category saved.");
    await page.getByRole("button", { name: "Close dialog", exact: true }).click();
    await expect(page.getByRole("button", { name: "Categories", exact: true })).toBeFocused();
    await page.getByRole("button", { name: "Add task", exact: true }).click();
    await page.getByLabel("What needs doing?", { exact: true }).fill("Plan dinner");
    await page.getByLabel("Notes", { exact: true }).fill("Remember candles <img src=x onerror=alert(1)>");
    await page.getByRole("button", { name: "Pick a date…", exact: true }).click();
    await page.getByLabel("Due date", { exact: true }).fill("2026-12-25"); await page.getByLabel("Due time", { exact: true }).fill("08:30");
    await choosePreference(page, "Task timezone", "Europe/Budapest");
    await page.getByRole("button", { name: "Important", exact: true }).click(); await page.getByRole("dialog").getByRole("button", { name: "Household", exact: true }).click();
    await expect(page.getByRole("button", { name: "Important", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("dialog").getByRole("button", { name: "Household", exact: true })).toHaveAttribute("aria-pressed", "true");
    await page.screenshot({ path: test.info().outputPath("task-editor.png") });
    await page.getByRole("dialog").getByRole("button", { name: "Add task", exact: true }).click();
    const row = page.getByRole("listitem").filter({ hasText: "Plan dinner" });
    await expect(row).toContainText("25/12/2026"); await expect(row).toContainText("08:30"); await expect(row).toContainText("Household");
    expect(await row.locator("img").count()).toBe(0);
    await page.screenshot({ path: test.info().outputPath("tasks.png") });
    await page.getByRole("button", { name: "Edit task Plan dinner", exact: true }).click();
    await page.getByLabel("What needs doing?", { exact: true }).fill("Plan a quiet dinner");
    await page.getByLabel("Due date", { exact: true }).fill("");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("listitem")).toContainText("No due date");
    await page.getByRole("button", { name: "More for Plan a quiet dinner", exact: true }).click();
    await page.getByRole("menuitem", { name: "Archive", exact: true }).click();
    await expect(page.getByRole("listitem")).toHaveCount(0);
    await page.getByRole("tab", { name: "Archived", exact: true }).click();
    await page.getByRole("button", { name: "More for Plan a quiet dinner", exact: true }).click();
    await page.getByRole("menuitem", { name: "Restore", exact: true }).click();
    await page.getByRole("tab", { name: /^Active/ }).click();
    const more = page.getByRole("button", { name: "More for Plan a quiet dinner", exact: true });
    await more.click(); await page.getByRole("menuitem", { name: "Delete…", exact: true }).click();
    await expect(page.getByRole("button", { name: "Keep task", exact: true })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(more).toBeFocused();
    await more.click(); await page.getByRole("menuitem", { name: "Delete…", exact: true }).click();
    await page.getByRole("button", { name: "Delete permanently", exact: true }).click();
    await expect(page.getByRole("listitem")).toHaveCount(0);
    await page.reload(); await page.getByRole("button", { name: "Tasks", exact: true }).click();
    await expect(page.getByRole("heading", { name: "What’s on your mind?", exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  } finally { await owner.context.dispose(); }
});

test("task failures preserve drafts and stale saves require an explicit reload", async ({ page }) => {
  const owner = await verifiedAccount();
  await owner.context.put("/api/v1/settings", { data: { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY" } });
  const task = await createTask(owner.context);
  await page.context().addCookies((await owner.context.storageState()).cookies);
  try {
    await page.route("**/api/v1/tasks", (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ message: "Service unavailable", code: "UNAVAILABLE" }) }));
    await page.goto("/"); await page.getByRole("button", { name: "Tasks", exact: true }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("couldn’t load");
    await page.unroute("**/api/v1/tasks"); await page.getByRole("button", { name: "Try again", exact: true }).click();
    await page.getByRole("button", { name: "Edit task Plan dinner", exact: true }).click();
    await page.getByLabel("What needs doing?", { exact: true }).fill("Unsaved draft");
    await call(owner.context, { kind: "update-task", id: task.id, version: task.version, draft: { ...draft, title: "Other device" } });
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Another change");
    await expect(page.getByLabel("What needs doing?", { exact: true })).toHaveValue("Unsaved draft");
    await page.getByRole("button", { name: "Discard changes and reload", exact: true }).click();
    await expect(page.getByLabel("What needs doing?", { exact: true })).toHaveValue("Other device");
    await page.route("**/api/v1/tasks", (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ message: "Service unavailable", code: "UNAVAILABLE" }) }));
    await page.getByLabel("What needs doing?", { exact: true }).fill("Keep this draft"); await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Service unavailable");
    await expect(page.getByLabel("What needs doing?", { exact: true })).toHaveValue("Keep this draft");
    await page.unroute("**/api/v1/tasks"); await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("button", { name: "Edit task Keep this draft", exact: true })).toBeVisible();
  } finally { await owner.context.dispose(); }
});

test("the sort menu offers every order and keeps the choice", async ({ page }) => {
  const owner = await verifiedAccount();
  await owner.context.put("/api/v1/settings", { data: { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY" } });
  await createTask(owner.context, { title: "Banana bread", priority: "normal" });
  await createTask(owner.context, { title: "Apple pie", priority: "high" });
  await page.context().addCookies((await owner.context.storageState()).cookies);
  try {
    await page.goto("/");
    await page.getByRole("button", { name: "Tasks", exact: true }).click();
    const sort = page.getByRole("button", { name: "Sort: soonest first", exact: true });
    await sort.click();
    const menu = page.getByRole("menu");
    await expect(menu.getByRole("menuitemradio")).toHaveText(["Soonest first", "Important first", "A to Z", "By category", "Newest first", "Oldest first", "Recently changed"]);
    await expect(menu.getByRole("menuitemradio", { name: "Soonest first" })).toHaveAttribute("aria-checked", "true");
    await page.screenshot({ path: test.info().outputPath("sort-menu.png") });
    await menu.getByRole("menuitemradio", { name: "Oldest first" }).click();
    await expect(menu).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Sort: oldest first", exact: true })).toBeFocused();
    await expect(page.locator(".task-row .task-title")).toHaveText(["Banana bread", "Apple pie"]);
    await page.getByRole("button", { name: "Sort: oldest first", exact: true }).click();
    await page.getByRole("menuitemradio", { name: "A to Z" }).click();
    await expect(page.locator(".task-row .task-title")).toHaveText(["Apple pie", "Banana bread"]);
  } finally { await owner.context.dispose(); }
});
