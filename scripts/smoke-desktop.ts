import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { _electron, type ElectronApplication } from "playwright";
import { expect } from "@playwright/test";
import { loadLocalEnvironment, workspaceRoot } from "./environment.mjs";

loadLocalEnvironment();
const environment = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined));
delete environment.ELECTRON_RUN_AS_NODE;
delete environment.MOCHI_DESKTOP_DEV;
environment.MOCHI_SMOKE_TEST = "1";
environment.MOCHI_API_URL = "http://127.0.0.1:3101";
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
  const page = await application.firstWindow();
  await expect(page.getByRole("heading", { name: "My Day", exact: true })).toBeAttached();
  await expect(page.getByRole("status")).toHaveText("Connected");
  const exposed = await page.evaluate(() => ({
    node: typeof (globalThis as typeof globalThis & { process?: unknown }).process,
    require: typeof (globalThis as typeof globalThis & { require?: unknown }).require,
    bridgeKeys: Object.keys((window as unknown as { mochi: object }).mochi),
  }));
  assert.deepEqual(exposed, { node: "undefined", require: "undefined", bridgeKeys: ["getRuntime"] });
  const security = await application.evaluate(({ BrowserWindow, app }) => {
    const rendererPid = BrowserWindow.getAllWindows()[0]?.webContents.getOSProcessId();
    return app.getAppMetrics().find((process) => process.pid === rendererPid)?.sandboxed;
  });
  assert.equal(security, true, "The renderer must run inside the OS sandbox.");
  await page.evaluate(() => { window.open("https://example.com/"); });
  assert.equal(application.windows().length, 1, "Untrusted popups must be denied.");
  await mkdir(new URL("../test-results/", import.meta.url), { recursive: true });
  await page.screenshot({ path: fileURLToPath(new URL("../test-results/desktop-foundation.png", import.meta.url)) });
  console.log("Electron smoke passed: bundled renderer, real API connection, isolated bridge, sandbox and popup denial.");
} finally {
  await application?.close();
  server.kill();
}
