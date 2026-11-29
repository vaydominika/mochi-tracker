import { spawn } from "node:child_process";
import electron from "electron";
import { fileURLToPath } from "node:url";
import { loadLocalEnvironment } from "./environment.mjs";

loadLocalEnvironment();
const development = process.argv.includes("--dev");
if (development) {
  const deadline = Date.now() + 45_000;
  let ready = false;
  while (Date.now() < deadline) {
    try {
      const response = await fetch("http://127.0.0.1:5173", { signal: AbortSignal.timeout(1500) });
      if (response.ok) { ready = true; break; }
    } catch { /* The renderer server is still starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  if (!ready) { throw new Error("The desktop renderer did not start within 45 seconds."); }
}
const environment = { ...process.env };
delete environment.ELECTRON_RUN_AS_NODE;
if (development) { environment.MOCHI_DESKTOP_DEV = "1"; } else { delete environment.MOCHI_DESKTOP_DEV; }
const child = spawn(electron, ["."], {
  cwd: fileURLToPath(new URL("../apps/desktop/", import.meta.url)),
  env: environment,
  stdio: "inherit",
  // Electron is the user-facing GUI; Windows' hide flag also hides its window.
  windowsHide: false,
});
child.on("error", () => { console.error("Electron could not start."); process.exitCode = 1; });
child.on("exit", (code) => { process.exit(code ?? 1); });
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => { child.kill(signal); });
}
