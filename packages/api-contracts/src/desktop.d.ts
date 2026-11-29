export interface DesktopRuntime {
  platform: "win32" | "darwin" | "linux";
  appVersion: string;
  apiBaseUrl: string;
}

export interface DesktopBridge {
  getRuntime: () => Promise<DesktopRuntime>;
}
