import { app, BrowserWindow, dialog, ipcMain, net, protocol, session } from "electron";
import { stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { DesktopRuntime } from "@mochi/api-contracts/desktop";
import { apiBaseUrl, DEVELOPMENT_RENDERER, isTrustedRenderer, parseAccountCommand, rendererCsp, rendererFile } from "./security.cjs";
import { AUTH_CHANNEL, createDesktopAccounts } from "./accounts.cjs";
import { startDesktopReminders } from "./reminders.cjs";

app.setName("Mochi");
// Windows shows notifications only for an app with its own id.
if (process.platform === "win32") { app.setAppUserModelId("com.mochitracker.app"); }
if (process.env.MOCHI_SMOKE_TEST === "1" && process.env.MOCHI_SMOKE_USER_DATA) { app.setPath("userData", process.env.MOCHI_SMOKE_USER_DATA); }

// Protocol callbacks launch a second process on Windows. Claim the instance
// before any SDK/window setup so that process can only notify the first and exit.
const primaryInstance = app.requestSingleInstanceLock();
const development = process.env.MOCHI_DESKTOP_DEV === "1" && !app.isPackaged;
let mainWindow: BrowserWindow | null = null;
const accounts = primaryInstance ? createDesktopAccounts() : null;
if (accounts) {
  protocol.registerSchemesAsPrivileged([{ scheme: "mochi", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);
  // Keep our own CSP and sender-validated IPC; use the vendor PKCE/deep-link flow.
  accounts.sdk.setupMain({ scheme: process.env.MOCHI_SMOKE_TEST !== "1", csp: false, bridges: false, getWindow: () => mainWindow });
}

async function openWindow(): Promise<void> {
  const desktopAccounts = accounts;
  if (!desktopAccounts) { return; }
  const serverOrigin = apiBaseUrl(process.env.MOCHI_API_URL, app.isPackaged);
  const policy = rendererCsp(serverOrigin, development);
  const rendererRoot = resolve(__dirname, "../renderer");

  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => { callback(false); });
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({ responseHeaders: { ...details.responseHeaders, "Content-Security-Policy": [policy], "X-Content-Type-Options": ["nosniff"] } });
  });

  protocol.handle("mochi", async (request) => {
    const url = new URL(request.url);
    if (!isTrustedRenderer(request.url, false) || request.method !== "GET") {
      return new Response(null, { status: 403 });
    }
    const file = rendererFile(rendererRoot, url.pathname);
    if (!file) {
      return new Response(null, { status: 403 });
    }
    try {
      if (!(await stat(file)).isFile()) {
        return new Response(null, { status: 404 });
      }
      return await net.fetch(pathToFileURL(file).toString());
    } catch {
      return new Response(null, { status: 404 });
    }
  });

  const runtime: DesktopRuntime = {
    platform: process.platform === "win32" ? "win32" : process.platform === "darwin" ? "darwin" : "linux",
    appVersion: app.getVersion(),
    apiBaseUrl: serverOrigin,
  };
  ipcMain.handle("mochi:get-runtime", (event, ...args: unknown[]) => {
    if (args.length !== 0 || !event.senderFrame || event.senderFrame !== event.sender.mainFrame || !isTrustedRenderer(event.senderFrame.url, development)) {
      throw new Error("Unauthorized desktop request.");
    }
    return runtime;
  });
  ipcMain.handle("mochi:account", async (event, ...args: unknown[]) => {
    if (args.length !== 1 || !event.senderFrame || event.senderFrame !== event.sender.mainFrame || !isTrustedRenderer(event.senderFrame.url, development)) {
      return { ok: false, message: "Unauthorized account request." };
    }
    try {
      const command = parseAccountCommand(args[0]);
      const result = await desktopAccounts.execute(command);
      if (command.action === "sign-out") { mainWindow?.webContents.send(`${AUTH_CHANNEL}:account-changed`); }
      return result;
    } catch { return { ok: false, message: "Invalid account request." }; }
  });

  mainWindow = new BrowserWindow({
    title: "Mochi",
    width: 1120,
    height: 820,
    minWidth: 360,
    minHeight: 540,
    backgroundColor: "#f8f5ef",
    show: process.env.MOCHI_SMOKE_TEST !== "1",
    webPreferences: {
      preload: join(__dirname, "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.webContents.on("will-navigate", (event, destination) => {
    if (!isTrustedRenderer(destination, development)) {
      event.preventDefault();
    }
  });
  mainWindow.webContents.on("will-attach-webview", (event) => { event.preventDefault(); });
  mainWindow.on("closed", () => { mainWindow = null; });
  await mainWindow.loadURL(development ? DEVELOPMENT_RENDERER : "mochi://app/");
  if (process.env.MOCHI_SMOKE_TEST !== "1") { startDesktopReminders((id) => desktopAccounts.dueReminders(id), () => mainWindow); }
}

if (primaryInstance) {
  app.whenReady().then(openWindow).catch(() => {
    dialog.showErrorBox("Mochi couldn’t open", "Check the app configuration and try again.");
    app.quit();
  });
  app.on("window-all-closed", () => { app.quit(); });
} else {
  app.quit();
}
// Tray lifecycle is implemented in DESK-01; CORE-01 is the secure application shell.
