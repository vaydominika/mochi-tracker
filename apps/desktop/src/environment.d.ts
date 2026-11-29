import type { DesktopBridge } from "@mochi/api-contracts";

declare global {
  interface Window { mochi: DesktopBridge; }
}
