import { contextBridge, ipcRenderer } from "electron";
import type { DesktopBridge, DesktopRuntime } from "@mochi/api-contracts/desktop";

const bridge: DesktopBridge = {
  getRuntime: (): Promise<DesktopRuntime> => ipcRenderer.invoke("mochi:get-runtime"),
};

contextBridge.exposeInMainWorld("mochi", Object.freeze(bridge));
