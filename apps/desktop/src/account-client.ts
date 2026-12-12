import { settingsResponseSchema, taskResultSchema, TaskActionError, type AccountClient } from "@mochi/api-contracts";
import type { DesktopAccountCommand } from "@mochi/api-contracts/desktop";

async function command(input: DesktopAccountCommand) {
  const result = await window.mochi.account(input);
  if (!result.ok) { throw new Error(result.message); }
  return result;
}
const browserOnly = async () => { throw new Error("Continue in your browser to manage this sign-in step."); };

export const desktopAccountClient: AccountClient = {
  tasks: async (taskCommand) => {
    const result = await window.mochi.account({ action: "tasks", command: taskCommand });
    if (!result.ok) { throw new TaskActionError(result.message, result.code ?? "UNAVAILABLE"); }
    return taskResultSchema.parse(result.taskResult);
  },
  getSettings: async () => settingsResponseSchema.parse({ settings: (await command({ action: "get-settings" })).settings }).settings,
  saveSettings: async (preferences) => {
    const { settings } = settingsResponseSchema.parse({ settings: (await command({ action: "save-settings", preferences })).settings });
    if (!settings) { throw new Error("Your preferences could not be saved. Please try again."); }
    return settings;
  },
  getAccount: async () => (await command({ action: "get" })).user ?? null,
  startGoogleSignIn: async () => { await command({ action: "start-google-sign-in" }); },
  submitCode: async (code) => { await command({ action: "exchange", code }); },
  signOut: async () => { await command({ action: "sign-out" }); },
  updateProfile: async (name) => { await command({ action: "profile", name }); },
  changeEmail: async (email) => { await command({ action: "change-email", email }); },
  changePassword: async (currentPassword, newPassword) => { await command({ action: "change-password", currentPassword, newPassword }); },
  signIn: async ({ email, password }) => { await command({ action: "sign-in", email, password }); },
  signUp: async ({ name, email, password }) => { await command({ action: "sign-up", name, email, password }); },
  resendVerification: async (email) => { await command({ action: "resend-verification", email }); },
  requestReset: async (email) => { await command({ action: "request-reset", email }); },
  resetPassword: browserOnly, verifyEmail: browserOnly,
  onAccountChange: (callback) => window.mochi.onAccountChange(callback),
  testDesktopNotification: async () => { await command({ action: "test-notification" }); },
};
