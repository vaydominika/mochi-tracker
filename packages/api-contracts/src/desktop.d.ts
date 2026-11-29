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
export type DesktopAccountCommand =
  | { action: "get" | "start-google-sign-in" | "sign-out" }
  | { action: "sign-up"; name: string; email: string; password: string }
  | { action: "sign-in"; email: string; password: string }
  | { action: "resend-verification" | "request-reset"; email: string }
  | { action: "exchange"; code: string }
  | { action: "profile"; name: string }
  | { action: "change-email"; email: string }
  | { action: "change-password"; currentPassword: string; newPassword: string };
export type DesktopAccountResult = { ok: true; user?: DesktopAccountUser | null } | { ok: false; message: string };
