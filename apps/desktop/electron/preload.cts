import { contextBridge, ipcRenderer } from "electron";
import type { DesktopBridge, DesktopRuntime } from "@mochi/api-contracts/desktop";

const bridge: DesktopBridge = {
  getRuntime: (): Promise<DesktopRuntime> => ipcRenderer.invoke("mochi:get-runtime"),
  account: (command) => ipcRenderer.invoke("mochi:account", command),
  onAccountChange: (callback) => {
    const listener = () => { callback(); };
    ipcRenderer.on("mochi-auth:authenticated", listener);
    ipcRenderer.on("mochi-auth:account-changed", listener);
    return () => { ipcRenderer.removeListener("mochi-auth:authenticated", listener); ipcRenderer.removeListener("mochi-auth:account-changed", listener); };
  },
};

contextBridge.exposeInMainWorld("mochi", Object.freeze(bridge));
