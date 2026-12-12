export interface DesktopRuntime {
  platform: "win32" | "darwin" | "linux";
  appVersion: string;
  apiBaseUrl: string;
}

export interface DesktopBridge {
  getRuntime: () => Promise<DesktopRuntime>;
  account: (command: DesktopAccountCommand) => Promise<DesktopAccountResult>;
  onAccountChange: (callback: () => void) => () => void;
}

export interface DesktopAccountUser { id: string; name: string; email: string; emailVerified: boolean; }
export interface DesktopPreferences { timezone: string; weekStart: 0 | 1; dateFormat: "DD/MM/YYYY" | "MM/DD/YYYY" | "YYYY-MM-DD"; showMascot?: boolean | undefined; appearance?: "system" | "light" | "dark" | undefined; showLevel?: boolean | undefined; }
export interface DesktopSettings extends DesktopPreferences { showMascot: boolean; appearance: "system" | "light" | "dark"; showLevel: boolean; onboardingCompletedAt: string; }
export type DesktopAccountCommand =
  | { action: "tasks"; command: import("./tasks").TaskCommand }
  | { action: "get" | "get-settings" | "start-google-sign-in" | "sign-out" | "test-notification" }
  | { action: "save-settings"; preferences: DesktopPreferences }
  | { action: "sign-up"; name: string; email: string; password: string }
  | { action: "sign-in"; email: string; password: string }
  | { action: "resend-verification" | "request-reset"; email: string }
  | { action: "exchange"; code: string }
  | { action: "profile"; name: string }
  | { action: "change-email"; email: string }
  | { action: "change-password"; currentPassword: string; newPassword: string };
export type DesktopAccountResult = { ok: true; user?: DesktopAccountUser | null; settings?: DesktopSettings | null; taskResult?: import("./tasks").TaskResult } | { ok: false; message: string; code?: string };
