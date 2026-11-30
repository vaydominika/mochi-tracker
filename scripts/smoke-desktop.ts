import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { _electron, type ElectronApplication } from "playwright";
import { expect } from "@playwright/test";
import { loadLocalEnvironment, workspaceRoot } from "./environment.mjs";
import { accountTestEnvironment, prepareAccountTestDatabase } from "./testing.mjs";
import { accountRequest, emailLink, fixtureEmail, fixturePassword, verifiedAccount, verify, testDatabase } from "../tests/e2e/account-fixtures";
import type { DesktopBridge } from "@mochi/api-contracts/desktop";
import { choosePreference, openPreferences } from "../tests/e2e/preference-controls";
import { defaultTaskQuery } from "@mochi/api-contracts";

declare global { interface Window { mochi: DesktopBridge } }

loadLocalEnvironment();
const fullAccountCheck = !!process.env.DATABASE_URL;
if (fullAccountCheck) { await prepareAccountTestDatabase(); }
const environment = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined));
delete environment.ELECTRON_RUN_AS_NODE;
delete environment.MOCHI_DESKTOP_DEV;
environment.MOCHI_SMOKE_TEST = "1";
environment.MOCHI_API_URL = "http://127.0.0.1:3101";
if (fullAccountCheck) { Object.assign(environment, accountTestEnvironment(3101)); }
const results = new URL("../test-results/desktop/", import.meta.url);
await mkdir(results, { recursive: true });
environment.MOCHI_SMOKE_USER_DATA = await mkdtemp(fileURLToPath(new URL("session-", results)));
const nextCli = fileURLToPath(new URL("../node_modules/next/dist/bin/next", import.meta.url));
const server = spawn(process.execPath, [nextCli, "start", "--hostname", "127.0.0.1", "--port", "3101"], {
  cwd: fileURLToPath(new URL("../apps/web/", import.meta.url)), env: environment, stdio: "pipe", windowsHide: true,
});
let application: ElectronApplication | undefined;

try {
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (server.exitCode !== null) { throw new Error("The desktop smoke-test API could not start."); }
    try {
      const response = await fetch(`${environment.MOCHI_API_URL}/api/v1/health`, { signal: AbortSignal.timeout(1000) });
      if (response.ok) { ready = true; break; }
    } catch { /* Wait for the isolated test server. */ }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  assert.ok(ready, "The isolated test API did not become ready.");
  application = await _electron.launch({
    args: [fileURLToPath(new URL("../apps/desktop/dist/main/main.cjs", import.meta.url))],
    cwd: workspaceRoot,
    env: environment,
    timeout: 30000,
  });
  let page = await application.firstWindow();
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  const lock = await application.evaluate(({ app }) => {
    (globalThis as typeof globalThis & { smokeSecondInstance?: boolean }).smokeSecondInstance = false;
    app.once("second-instance", () => { (globalThis as typeof globalThis & { smokeSecondInstance?: boolean }).smokeSecondInstance = true; });
    return { owned: app.hasSingleInstanceLock(), repeated: app.requestSingleInstanceLock() };
  });
  assert.deepEqual(lock, { owned: true, repeated: true });
  // Use the real Electron executable, not Playwright's Windows launch wrapper.
  const electronExecutable = await application.evaluate(() => process.execPath);
  const secondary = spawn(electronExecutable, [fileURLToPath(new URL("../apps/desktop/dist/main/main.cjs", import.meta.url)), "com.mochitracker.app://auth/callback#token=disposable-test-only"], {
    cwd: workspaceRoot, env: environment, stdio: ["ignore", "ignore", "pipe"], windowsHide: true,
  });
  let secondaryError = "";
  secondary.stderr.on("data", (chunk: Buffer) => { secondaryError += chunk.toString(); });
  const secondaryExit = await new Promise<number | null>((resolve, reject) => {
    const timer = setTimeout(() => { secondary.kill(); reject(new Error("The secondary instance did not exit; it may be trying to open another window or dialog.")); }, 15000);
    secondary.once("error", (error) => { clearTimeout(timer); reject(error); });
    secondary.once("exit", (code) => { clearTimeout(timer); resolve(code); });
  });
  const safeSecondaryError = secondaryError.replace(/([?#&](?:token|code|state)=)[^\s&]+/g, "$1[redacted]").slice(-2000);
  assert.equal(secondaryExit, 0, `A protocol callback process must exit cleanly. ${safeSecondaryError}`);
  await expect.poll(() => application!.evaluate(() => (globalThis as typeof globalThis & { smokeSecondInstance?: boolean }).smokeSecondInstance)).toBe(true);
  assert.equal(application.windows().length, 1, "The callback must reuse the existing app window.");
  const exposed = await page.evaluate(() => ({
    node: typeof (globalThis as typeof globalThis & { process?: unknown }).process,
    require: typeof (globalThis as typeof globalThis & { require?: unknown }).require,
    bridgeKeys: Object.keys(window.mochi),
  }));
  assert.deepEqual(exposed, { node: "undefined", require: "undefined", bridgeKeys: ["getRuntime", "account", "onAccountChange"] });
  const security = await application.evaluate(({ BrowserWindow, app }) => {
    const rendererPid = BrowserWindow.getAllWindows()[0]?.webContents.getOSProcessId();
    return app.getAppMetrics().find((process) => process.pid === rendererPid)?.sandboxed;
  });
  assert.equal(security, true, "The renderer must run inside the OS sandbox.");
  await page.evaluate(() => { window.open("https://example.com/"); });
  assert.equal(application.windows().length, 1, "Untrusted popups must be denied.");
  assert.equal((await page.evaluate(() => window.mochi.account({ action: "get", userId: "forged" } as never))).ok, false);
  if (fullAccountCheck) {
    const database = await testDatabase();
    try { await database.query('DELETE FROM "RateLimit"'); } finally { await database.end(); }
    await application.evaluate(({ shell }) => {
      shell.openExternal = async (url: string) => { (globalThis as typeof globalThis & { smokeAuthURL?: string }).smokeAuthURL = url; };
    });
    const directEmail = fixtureEmail();
    const verification = await accountRequest(environment.MOCHI_API_URL);
    try {
      await page.getByRole("button", { name: "Create an account", exact: true }).click();
      await page.getByLabel("Your name", { exact: true }).fill("In-app tester");
      await page.getByLabel("Email address", { exact: true }).fill(directEmail);
      await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
      await page.getByRole("button", { name: "Create account", exact: true }).click();
      await expect(page.getByRole("status")).toContainText("Check your email");
      const unverified = await page.evaluate(() => window.mochi.account({ action: "get" }));
      assert.ok(unverified.ok && unverified.user === null, "In-app registration must not bypass verification.");
      await page.getByLabel("Email address", { exact: true }).fill(directEmail);
      await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(page.getByRole("alert")).toContainText("Verify your email");
      await page.getByText("Need a verification email?", { exact: true }).click();
      await page.getByLabel("Email to verify", { exact: true }).fill(directEmail);
      await page.getByRole("button", { name: "Resend", exact: true }).click();
      await expect(page.getByRole("status")).toContainText("an email is on its way");
      await verify(verification, directEmail);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Make this space yours", exact: true })).toBeVisible();
      await choosePreference(page, "Timezone", "Europe/Budapest");
      await choosePreference(page, "Week starts on", "0");
      await choosePreference(page, "Date format", "YYYY-MM-DD");
      await page.getByRole("button", { name: "Save and continue", exact: true }).click();
      await expect(page.getByRole("heading", { name: "My Day", exact: true })).toBeVisible();
      const directSettings = await page.evaluate(() => window.mochi.account({ action: "get-settings" }));
      assert.ok(directSettings.ok && directSettings.settings?.timezone === "Europe/Budapest" && directSettings.settings.weekStart === 0, "Desktop onboarding must persist owned preferences.");
      await page.getByRole("button", { name: "Tasks", exact: true }).click();
      await page.getByRole("button", { name: "Add task", exact: true }).click();
      await page.getByLabel("Task title", { exact: true }).fill("Desktop task");
      await page.getByLabel("Due date", { exact: true }).fill("2026-12-15");
      await page.getByLabel("Due time", { exact: true }).fill("09:00");
      await choosePreference(page, "Priority", "High");
      await page.getByRole("dialog").getByRole("button", { name: "Add task", exact: true }).click();
      await expect(page.getByRole("button", { name: "Edit task Desktop task", exact: true })).toBeVisible();
      const taskList = await page.evaluate((query) => window.mochi.account({ action: "tasks", command: { kind: "list-tasks", query } }), defaultTaskQuery);
      assert.ok(taskList.ok && taskList.taskResult?.kind === "tasks" && taskList.taskResult.tasks.length === 1, "Tasks must be available through bounded native IPC.");
      await page.screenshot({ path: fileURLToPath(new URL("tasks.png", results)) });
      assert.equal((await page.evaluate(() => window.mochi.account({ action: "save-settings", preferences: { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY", userId: "forged" } } as never))).ok, false);
      await openPreferences(page);
      await expect(page.getByLabel("Date format", { exact: true })).toHaveText("YYYY-MM-DD");
      await page.getByLabel("Date format", { exact: true }).click();
      await expect(page.getByRole("option", { name: "YYYY-MM-DD", exact: true })).toBeVisible();
      await page.screenshot({ path: fileURLToPath(new URL("dropdown.png", results)), animations: "disabled" });
      await page.keyboard.press("Escape");
      await page.screenshot({ path: fileURLToPath(new URL("preferences.png", results)) });
      const layout = await page.evaluate(() => ({ height: window.innerHeight, width: window.innerWidth, contentHeight: document.documentElement.scrollHeight, contentWidth: document.documentElement.scrollWidth }));
      assert.ok(layout.contentHeight <= layout.height && layout.contentWidth <= layout.width, `Preferences must fit the ordinary desktop window: ${JSON.stringify(layout)}`);
      const direct = await page.evaluate(() => window.mochi.account({ action: "get" }));
      assert.ok(direct.ok && direct.user?.email === directEmail, "Direct desktop login must belong to the verified account.");
      assert.deepEqual(Object.keys(direct).sort(), ["ok", "user"]);
      const opened = await application.evaluate(() => (globalThis as typeof globalThis & { smokeAuthURL?: string }).smokeAuthURL);
      assert.equal(opened, undefined, "Registration and email/password login must not open a browser.");
      await page.getByRole("button", { name: "Sign out", exact: true }).click();
      await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Forgot your password?", exact: true }).click();
      await page.getByLabel("Email address", { exact: true }).fill(directEmail);
      await page.getByRole("button", { name: "Send reset link", exact: true }).click();
      await expect(page.getByRole("status")).toContainText("a reset email is on its way");
      await emailLink(directEmail, "Reset your Mochi password");
      await page.getByRole("button", { name: "Back to sign in", exact: true }).click();
    } finally { await verification.dispose(); }
    const account = await verifiedAccount(environment.MOCHI_API_URL);
    try {
      // Capture the fixed browser handoff without opening an actual browser.
      await application.evaluate(({ shell }) => {
        shell.openExternal = async (url: string) => { (globalThis as typeof globalThis & { smokeAuthURL?: string }).smokeAuthURL = url; };
      });
      await page.getByRole("button", { name: "Continue with Google", exact: true }).click();
      await expect(page.getByRole("status")).toContainText("Finish Google sign-in in your browser");
      const handoff = await application.evaluate(() => (globalThis as typeof globalThis & { smokeAuthURL?: string }).smokeAuthURL);
      assert.ok(handoff, "Desktop sign-in must open the browser flow.");
      const url = new URL(handoff);
      assert.equal(url.origin, environment.MOCHI_API_URL);
      assert.equal(url.pathname, "/account");
      assert.equal(url.searchParams.get("provider"), "google");
      url.searchParams.delete("provider");
      const transfer = await account.context.post(`/api/auth/electron/transfer-user?${url.searchParams}`, { data: {} });
      assert.equal(transfer.status(), 200, "The browser session should issue a PKCE-bound code.");
      const data = await transfer.json() as { electron_authorization_code: string };
      const code = Buffer.from(JSON.stringify({ identifier: data.electron_authorization_code, state: url.searchParams.get("state") })).toString("base64url");
      const result = await page.evaluate((code) => window.mochi.account({ action: "exchange", code }), code);
      assert.equal(result.ok, true, "The main process should redeem the code.");
      assert.ok(result.ok && result.user?.id === account.id, "Desktop profile must belong to the verified browser user.");
      assert.deepEqual(Object.keys(result).sort(), ["ok", "user"]);
      await expect(page.getByRole("heading", { name: "Make this space yours", exact: true })).toBeVisible();
      const freshSettings = await page.evaluate(() => window.mochi.account({ action: "get-settings" }));
      assert.ok(freshSettings.ok && freshSettings.settings === null, "Switching account must not reuse the previous user's preferences.");
      const otherTasks = await page.evaluate((query) => window.mochi.account({ action: "tasks", command: { kind: "list-tasks", query } }), defaultTaskQuery);
      assert.ok(otherTasks.ok && otherTasks.taskResult?.kind === "tasks" && otherTasks.taskResult.tasks.length === 0, "Switching accounts must clear the previous owner's task view.");
      await page.getByRole("button", { name: "Skip setup", exact: true }).click();
      await expect(page.getByRole("heading", { name: "My Day", exact: true })).toBeVisible();
      await expect(page.getByRole("status")).toHaveText("Connected");
      assert.equal((await page.evaluate((code) => window.mochi.account({ action: "exchange", code }), code)).ok, false, "Codes cannot be replayed.");
      const persisted = await readFile(`${environment.MOCHI_SMOKE_USER_DATA}/account-session.json`, "utf8");
      assert.ok(!persisted.includes(account.email) && !persisted.includes("session_token"), "Stored sessions must be OS-encrypted.");
      await application.close();
      application = await _electron.launch({
        args: [fileURLToPath(new URL("../apps/desktop/dist/main/main.cjs", import.meta.url))],
        cwd: workspaceRoot, env: environment, timeout: 30000,
      });
      page = await application.firstWindow();
      await expect(page.getByRole("heading", { name: "My Day", exact: true })).toBeVisible();
      const restored = await page.evaluate(() => window.mochi.account({ action: "get" }));
      assert.ok(restored.ok && restored.user?.id === account.id, "A restart must restore only the encrypted owning session.");
      const browserSettings = await (await account.context.get("/api/v1/settings")).json() as { settings: { timezone: string; weekStart: number; dateFormat: string } };
      const restoredSettings = await page.evaluate(() => window.mochi.account({ action: "get-settings" }));
      assert.ok(restoredSettings.ok && restoredSettings.settings?.timezone === browserSettings.settings.timezone, "Desktop restart and browser must share account preferences.");
      await page.getByRole("banner").getByRole("button", { name: /^Settings/ }).click();
      await page.getByLabel("Your name", { exact: true }).fill("Desktop tester");
      await page.getByRole("button", { name: "Save name", exact: true }).click();
      await expect(page.getByRole("status")).toHaveText("Your name has been saved.");
      await page.screenshot({ path: fileURLToPath(new URL("account.png", results)) });
      await page.getByRole("button", { name: "Sign out", exact: true }).click();
      await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
      const signedOut = await page.evaluate(() => window.mochi.account({ action: "get" }));
      assert.ok(signedOut.ok && signedOut.user === null, "Logout must clear desktop private state.");
      assert.equal((await page.evaluate(() => window.mochi.account({ action: "get-settings" }))).ok, false, "Signed-out settings access must fail.");
    } finally { await account.context.dispose(); }
  }
  await page.screenshot({ path: fileURLToPath(new URL("sign-in.png", results)) });
  console.log(`Electron smoke passed: secondary-instance handoff/clean exit, isolated bridge, sandbox, popup denial${fullAccountCheck ? ", in-app registration/login, verification gate/resend, recovery, onboarding/preferences, window fit, account switching, Google browser launch/PKCE handoff (Google consent not exercised), encrypted restart, own profile and logout" : " (guest shell only; account services unavailable)"}.`);
} finally {
  await application?.close();
  server.kill();
}
