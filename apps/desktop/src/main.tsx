import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { AccountApplication } from "@mochi/ui";
import { desktopAccountClient } from "./account-client";
import type { DesktopRuntime } from "@mochi/api-contracts";
import "@fontsource-variable/nunito";
import "@fontsource-variable/fredoka";
import "@mochi/ui/styles.css";

function DesktopApp() {
  const [runtime, setRuntime] = useState<DesktopRuntime | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    void window.mochi.getRuntime().then(setRuntime).catch(() => { setFailed(true); });
  }, []);
  if (failed) {
    return <main className="day-view"><h1>Mochi couldn’t open.</h1><p>Close the app and try opening it again.</p></main>;
  }
  if (!runtime) {
    return <main className="day-view"><p role="status">Opening your space…</p></main>;
  }
  return <AccountApplication client={desktopAccountClient} apiBaseUrl={runtime.apiBaseUrl} />;
}

const root = document.getElementById("root");
if (!root) {
  throw new Error("The application root is missing.");
}
createRoot(root).render(<StrictMode><DesktopApp /></StrictMode>);
