import { app } from "electron";
import { readFileSync, writeFileSync, renameSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createAuthClient } from "better-auth/client";
import type { BetterAuthClientPlugin } from "better-auth";
import { electronClient } from "@better-auth/electron/client";
import type { DesktopAccountCommand, DesktopAccountUser, DesktopAccountResult, DesktopSettings } from "@mochi/api-contracts/desktop";
import { apiBaseUrl } from "./security.cjs";
import { showReminder } from "./reminders.cjs";

export const AUTH_CHANNEL = "mochi-auth";

function accountFailure(error: { code?: string; status?: number }): DesktopAccountResult {
  if (error.status === 429) { return { ok: false, message: "Too many attempts. Please wait a minute and try again." }; }
  if (error.code === "EMAIL_NOT_VERIFIED") { return { ok: false, message: "Verify your email before signing in. You can resend the verification email below." }; }
  if (error.code === "INVALID_EMAIL_OR_PASSWORD") { return { ok: false, message: "Email or password is incorrect." }; }
  if (error.code?.includes("PASSWORD_TOO")) { return { ok: false, message: "Use a password between 12 and 128 characters." }; }
  return { ok: false, message: "Check your details and connection, then try again." };
}

export function createDesktopAccounts() {
  const origin = apiBaseUrl(process.env.MOCHI_API_URL, app.isPackaged);
  const directory = app.getPath("userData");
  const file = join(directory, "account-session.json");
  let stored: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) { stored = parsed as Record<string, unknown>; }
  } catch { /* First launch or an unreadable local session: start signed out. */ }
  const plugin = electronClient({
    clientID: "mochi-desktop", protocol: "com.mochitracker.app", signInURL: `${origin}/account?provider=google`,
    cookiePrefix: "mochi", channelPrefix: AUTH_CHANNEL, disableCache: true,
    userImageProxy: { enabled: false },
    // The SDK encrypts session strings with Electron safeStorage before persisting.
    storage: {
      getItem: (key) => stored[key] ?? null,
      setItem: (key, value) => {
        stored[key] = value;
        mkdirSync(directory, { recursive: true });
        writeFileSync(`${file}.tmp`, JSON.stringify(stored), { mode: 0o600 });
        renameSync(`${file}.tmp`, file);
      },
    },
  });
  // Vendor optional request fields include explicit undefined, unlike its fetch
  // peer under exactOptionalPropertyTypes. Preserve inferred actions at this boundary.
  const sdk = createAuthClient({ baseURL: origin, plugins: [plugin as typeof plugin & BetterAuthClientPlugin] });

  async function profile(): Promise<DesktopAccountUser | null> {
    const response = await fetch(`${origin}/api/v1/account`, { headers: { cookie: sdk.getCookie() }, signal: AbortSignal.timeout(10000) });
    if (response.status === 401) { return null; }
    if (!response.ok) { throw new Error("Account service unavailable."); }
    const data: { user: DesktopAccountUser } = await response.json();
    return { id: data.user.id, name: data.user.name, email: data.user.email, emailVerified: data.user.emailVerified };
  }

  async function execute(command: DesktopAccountCommand): Promise<DesktopAccountResult> {
    try {
      switch (command.action) {
        case "tasks": {
          const response = await fetch(`${origin}/api/v1/tasks`, { method: "POST", headers: { cookie: sdk.getCookie(), origin: "com.mochitracker.app:/", "Content-Type": "application/json" }, body: JSON.stringify(command.command), signal: AbortSignal.timeout(15000) });
          if (!response.ok) {
            const error = await response.json().catch(() => ({})) as { message?: string; code?: string };
            return { ok: false, message: error.message?.slice(0, 240) ?? "Your task action could not be completed.", code: error.code?.slice(0, 40) ?? "UNAVAILABLE" };
          }
          const data = await response.json() as NonNullable<Extract<DesktopAccountResult, { ok: true }>["taskResult"]>;
          // The dedicated versioned endpoint returns only public task/category DTOs,
          // never auth SDK responses, cookies or session metadata.
          return { ok: true, taskResult: data };
        }
        case "get": return { ok: true, user: await profile() };
        case "test-notification": return showReminder({ title: "Mochi says hello", body: "Reminders are working on this computer." }, () => null) ? { ok: true } : { ok: false, message: "This computer can’t show notifications." };
        case "get-settings": case "save-settings": {
          const response = await fetch(`${origin}/api/v1/settings`, {
            method: command.action === "save-settings" ? "PUT" : "GET",
            headers: { cookie: sdk.getCookie(), origin: "com.mochitracker.app:/", "Content-Type": "application/json" },
            ...(command.action === "save-settings" ? { body: JSON.stringify(command.preferences) } : {}),
            signal: AbortSignal.timeout(10000),
          });
          if (!response.ok) { return { ok: false, message: "Your preferences are unavailable or could not be saved. Check your connection and try again." }; }
          const data: { settings: DesktopSettings | null } = await response.json();
          // No owner identifiers, session data or arbitrary server fields cross IPC.
          const settings = data.settings;
          return { ok: true, settings: settings ? { timezone: settings.timezone, weekStart: settings.weekStart, dateFormat: settings.dateFormat, showMascot: settings.showMascot, appearance: settings.appearance, showLevel: settings.showLevel, onboardingCompletedAt: settings.onboardingCompletedAt } : null };
        }
        case "sign-up": {
          const result = await sdk.signUp.email({ name: command.name, email: command.email, password: command.password });
          return result.error ? accountFailure(result.error) : { ok: true };
        }
        case "sign-in": {
          const result = await sdk.signIn.email({ email: command.email, password: command.password });
          // Return no library response: session tokens stay in the main process.
          return result.error ? accountFailure(result.error) : { ok: true };
        }
        case "resend-verification": {
          const result = await sdk.sendVerificationEmail({ email: command.email });
          return result.error ? accountFailure(result.error) : { ok: true };
        }
        case "request-reset": {
          const result = await sdk.requestPasswordReset({ email: command.email, redirectTo: `${origin}/account` });
          return result.error ? accountFailure(result.error) : { ok: true };
        }
        case "start-google-sign-in": {
          const response = await fetch(`${origin}/api/v1/auth/providers`, { signal: AbortSignal.timeout(10000) });
          const providers: unknown = response.ok ? await response.json() : null;
          if (!providers || typeof providers !== "object" || !("google" in providers) || providers.google !== true) {
            return { ok: false, message: "Google sign-in is temporarily unavailable. Please use email and password." };
          }
          await sdk.requestAuth(); return { ok: true };
        }
        case "exchange": {
          const result = await sdk.authenticate({ token: command.code });
          if (result.error) { return { ok: false, message: "The sign-in code is invalid or expired. Start again in your browser." }; }
          return { ok: true, user: await profile() };
        }
        case "sign-out": {
          const result = await sdk.signOut();
          if (result.error) { throw new Error("Sign out failed."); }
          return { ok: true, user: null };
        }
        case "profile": {
          const response = await fetch(`${origin}/api/v1/account`, { method: "PATCH", headers: { cookie: sdk.getCookie(), origin: "com.mochitracker.app:/", "Content-Type": "application/json" }, body: JSON.stringify({ name: command.name }), signal: AbortSignal.timeout(10000) });
          if (!response.ok) { throw new Error("Profile update failed."); }
          return { ok: true, user: await profile() };
        }
        case "change-email": {
          const result = await sdk.changeEmail({ newEmail: command.email });
          if (result.error) { throw new Error("Email change failed."); }
          return { ok: true };
        }
        case "change-password": {
          const result = await sdk.changePassword({ currentPassword: command.currentPassword, newPassword: command.newPassword, revokeOtherSessions: true });
          if (result.error) { throw new Error("Password change failed."); }
          return { ok: true };
        }
      }
    } catch { return { ok: false, message: "We couldn’t complete this account action. Check your details and connection; try signing in again if needed." }; }
  }
  // Reminders due for this computer, or null while signed out or offline.
  async function dueReminders(deviceId: string) {
    const cookie = sdk.getCookie();
    if (!cookie) { return null; }
    const response = await fetch(`${origin}/api/v1/tasks`, { method: "POST", headers: { cookie, origin: "com.mochitracker.app:/", "Content-Type": "application/json" }, body: JSON.stringify({ kind: "desktop-reminders", deviceId }), signal: AbortSignal.timeout(15000) });
    if (!response.ok) { return null; }
    const data = await response.json() as { kind?: string; reminders?: Array<{ id: string; title: string; body: string }> };
    return data.kind === "reminders" && Array.isArray(data.reminders) ? data.reminders.filter((row) => typeof row.title === "string" && typeof row.body === "string") : null;
  }
  return { sdk, execute, dueReminders };
}
