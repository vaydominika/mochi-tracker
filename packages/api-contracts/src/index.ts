import { z } from "zod";
import type { AccountSettings, Preferences } from "./preferences";
export * from "./preferences";
export * from "./tasks";
export * from "./calendar";
export * from "./progress";
export * from "./helpers";
import type { TaskCommand, TaskResult } from "./tasks";

export const healthResponseSchema = z.object({
  service: z.literal("mochi"),
  status: z.literal("ok"),
  apiVersion: z.literal("v1"),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

export type { DesktopRuntime, DesktopBridge } from "./desktop";

export const accountUserSchema = z.object({ id: z.string(), name: z.string(), email: z.email(), emailVerified: z.boolean() });
export const profileUpdateSchema = z.object({ name: z.string().trim().min(1).max(80) }).strict();
export const emailVerificationSchema = z.object({ token: z.string().min(1).max(4096) }).strict();
export const signInProvidersSchema = z.object({ google: z.boolean(), authOrigin: z.url() }).strict();
export const desktopOAuthQuerySchema = z.object({
  client_id: z.literal("mochi-desktop"),
  state: z.string().min(16).max(256).regex(/^[A-Za-z0-9_-]+$/),
  code_challenge: z.string().length(43).regex(/^[A-Za-z0-9_-]+$/),
});
export type AccountUser = z.infer<typeof accountUserSchema>;
export interface AccountClient {
  tasks: (command: TaskCommand) => Promise<TaskResult>;
  getSettings: () => Promise<AccountSettings | null>;
  saveSettings: (preferences: Preferences) => Promise<AccountSettings>;
  getAccount: () => Promise<AccountUser | null>;
  signIn: (input: { email: string; password: string }) => Promise<void>;
  signUp: (input: { name: string; email: string; password: string }) => Promise<void>;
  signOut: () => Promise<void>;
  resendVerification: (email: string) => Promise<void>;
  requestReset: (email: string) => Promise<void>;
  resetPassword: (token: string, newPassword: string) => Promise<void>;
  verifyEmail: (token: string) => Promise<void>;
  updateProfile: (name: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  changeEmail: (newEmail: string) => Promise<void>;
  startGoogleSignIn?: () => Promise<void>;
  submitCode?: (code: string) => Promise<void>;
  onAccountChange?: (callback: () => void) => () => void;
  // The desktop app shows reminders itself while it runs; this shows a sample one.
  testDesktopNotification?: () => Promise<void>;
}

export async function checkServer(apiBaseUrl: string, signal?: AbortSignal): Promise<HealthResponse> {
  const response = await fetch(`${apiBaseUrl}/api/v1/health`, {
    cache: "no-store",
    signal: signal ?? AbortSignal.timeout(5000),
  });
  if (!response.ok) {
    throw new Error("The server is unavailable.");
  }
  return healthResponseSchema.parse(await response.json());
}
