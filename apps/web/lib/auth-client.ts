"use client";

import { createAuthClient } from "better-auth/react";
import { taskResultSchema, TaskActionError } from "@mochi/api-contracts";
import { electronProxyClient } from "@better-auth/electron/proxy";
import { accountUserSchema, settingsResponseSchema, signInProvidersSchema, type AccountClient } from "@mochi/api-contracts";

const sdk = createAuthClient({
  plugins: [electronProxyClient({ protocol: "com.mochitracker.app", clientID: "mochi-desktop", cookiePrefix: "mochi" })],
});

function problem(code?: string, status?: number): Error {
  if (status === 429) { return new Error("Too many attempts. Please wait a minute and try again."); }
  if (code === "EMAIL_NOT_VERIFIED") { return new Error("Verify your email before signing in. You can resend the verification email below."); }
  if (code === "SESSION_NOT_FRESH") { return new Error("Please sign out and sign in again before changing this setting."); }
  if (code?.includes("PASSWORD_TOO")) { return new Error("Use a password between 12 and 128 characters."); }
  if (code?.includes("TOKEN")) { return new Error("This link is invalid, expired or already used. Request a new one."); }
  if (status && status >= 500) { return new Error("Mochi’s account service is unavailable. Please try again."); }
  return new Error("Check your details and try again.");
}

function query() {
  const values = new URLSearchParams(window.location.search);
  const result: Record<string, string> = {};
  for (const key of ["client_id", "state", "code_challenge"]) {
    const value = values.get(key);
    if (value && value.length <= 256) { result[key] = value; }
  }
  return result;
}

export function createWebAccountClient(onTransfer: (code: string) => void): AccountClient {
  async function transferIfRequested() {
    const params = query();
    if (params.client_id !== "mochi-desktop" || !params.state || !params.code_challenge) { return; }
    const result = await sdk.electron.transferUser({ fetchOptions: { query: params } });
    if (result.error) { throw problem(result.error.code, result.error.status); }
    const code = result.data?.electron_authorization_code;
    if (code) {
      // Match the SDK callback envelope; the identifier alone is not redeemable.
      const callback = btoa(JSON.stringify({ identifier: code, state: params.state })).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      onTransfer(callback);
      sdk.ensureElectronRedirect();
    }
  }
  return {
    async tasks(command) {
      let response: Response;
      try { response = await fetch("/api/v1/tasks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(command), cache: "no-store", signal: AbortSignal.timeout(15000) }); }
      catch { throw new TaskActionError("Your tasks are unavailable. Check your connection and try again.", "UNAVAILABLE"); }
      if (!response.ok) {
        const error = await response.json().catch(() => ({})) as { message?: string; code?: string };
        throw new TaskActionError(error.message ?? "Your task action could not be completed.", error.code ?? "UNAVAILABLE");
      }
      try { return taskResultSchema.parse(await response.json()); }
      catch { throw new TaskActionError("Your tasks are unavailable. Please try again.", "UNAVAILABLE"); }
    },
    async getSettings() {
      const response = await fetch("/api/v1/settings", { cache: "no-store" });
      if (!response.ok) { throw new Error("Your preferences are unavailable. Please try again."); }
      return settingsResponseSchema.parse(await response.json()).settings;
    },
    async saveSettings(preferences) {
      const response = await fetch("/api/v1/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(preferences) });
      if (!response.ok) { throw new Error("Your preferences could not be saved. Please try again."); }
      const { settings } = settingsResponseSchema.parse(await response.json());
      if (!settings) { throw new Error("Your preferences could not be saved. Please try again."); }
      return settings;
    },
    async startGoogleSignIn() {
      const response = await fetch("/api/v1/auth/providers", { cache: "no-store" });
      if (!response.ok) { throw problem(undefined, response.status); }
      const providers = signInProvidersSchema.parse(await response.json());
      if (!providers.google) { throw new Error("Google sign-in is temporarily unavailable. Please use email and password."); }
      const params = query();
      // Start on the canonical origin so Google's callback has the state cookie,
      // including when local users opened the website through localhost instead.
      if (window.location.origin !== providers.authOrigin) {
        const canonical = new URL("/account", providers.authOrigin);
        canonical.search = new URLSearchParams({ ...params, provider: "google" }).toString();
        window.location.assign(canonical.href);
        return;
      }
      const result = await sdk.signIn.social({ provider: "google", fetchOptions: { query: params } });
      if (result.error) { throw problem(result.error.code, result.error.status); }
    },
    onAccountChange(callback) {
      let previous: string | null | undefined;
      // Mount the library's session observer: it handles cross-tab logout and
      // visibility refresh. Notify the shared UI only when identity changes.
      return sdk.$store.atoms.session?.subscribe((session) => {
        if (session.isPending || session.isRefetching || session.error) { return; }
        const current = session.data?.user.id ?? null;
        const changed = previous !== undefined && previous !== current;
        previous = current;
        if (changed) { callback(); }
      }) ?? (() => {});
    },
    async getAccount() {
      const response = await fetch("/api/v1/account", { cache: "no-store" });
      if (response.status === 401) { return null; }
      if (!response.ok) { throw problem(undefined, response.status); }
      const data: { user: unknown } = await response.json();
      const user = accountUserSchema.parse(data.user);
      await transferIfRequested();
      return user;
    },
    async signIn(input) {
      const result = await sdk.signIn.email({ ...input, fetchOptions: { query: query() } });
      if (result.error) {
        if (result.error.code === "INVALID_EMAIL_OR_PASSWORD") { throw new Error("Email or password is incorrect."); }
        throw problem(result.error.code, result.error.status);
      }
    },
    async signUp(input) {
      const result = await sdk.signUp.email(input);
      if (result.error) { throw problem(result.error.code, result.error.status); }
    },
    async signOut() {
      const result = await sdk.signOut();
      if (result.error) { throw problem(result.error.code, result.error.status); }
    },
    async resendVerification(email) {
      const result = await sdk.sendVerificationEmail({ email });
      if (result.error) { throw problem(result.error.code, result.error.status); }
    },
    async requestReset(email) {
      const result = await sdk.requestPasswordReset({ email, redirectTo: "/account" });
      if (result.error) { throw problem(result.error.code, result.error.status); }
    },
    async resetPassword(token, newPassword) {
      const result = await sdk.resetPassword({ token, newPassword });
      if (result.error) { throw problem(result.error.code, result.error.status); }
    },
    async verifyEmail(token) {
      const response = await fetch("/api/v1/account/verify-email", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
      if (!response.ok) { throw problem("INVALID_TOKEN", response.status); }
    },
    async updateProfile(name) {
      const response = await fetch("/api/v1/account", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
      if (!response.ok) { throw problem(undefined, response.status); }
    },
    async changePassword(currentPassword, newPassword) {
      const result = await sdk.changePassword({ currentPassword, newPassword, revokeOtherSessions: true });
      if (result.error) { throw problem(result.error.code, result.error.status); }
    },
    async changeEmail(newEmail) {
      const result = await sdk.changeEmail({ newEmail });
      if (result.error) { throw problem(result.error.code, result.error.status); }
    },
  };
}
