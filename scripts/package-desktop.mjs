// Builds Mochi's desktop installers (DESK packaging).
// npm run package:desktop             → installer for this computer's system
// npm run package:desktop -- --win    → pass any electron-builder target flags
// Set MOCHI_SERVER_URL=https://your.server to build the address into the app.
import { build } from "esbuild";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const desktop = fileURLToPath(new URL("../apps/desktop/", import.meta.url));
const stage = `${desktop}stage/`;
const manifest = JSON.parse(await readFile(`${desktop}package.json`, "utf8"));

function serverAddress(value) {
  if (!value) {
    console.warn("MOCHI_SERVER_URL is not set: the app will ask for its server address on first start.");
    return undefined;
  }
  const url = new URL(value.trim());
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("MOCHI_SERVER_URL must be an HTTPS origin such as https://mochi.example.com");
  }
  return url.origin;
}
const server = serverAddress(process.env.MOCHI_SERVER_URL);

await rm(stage, { recursive: true, force: true });
await mkdir(`${stage}main`, { recursive: true });
// One file per process, with every dependency inside, so the installer needs
// no node_modules from this workspace.
await build({
  entryPoints: { main: `${desktop}electron/main.cts`, preload: `${desktop}electron/preload.cts` },
  outdir: `${stage}main`, outExtension: { ".js": ".cjs" },
  bundle: true, platform: "node", format: "cjs", target: "node22", external: ["electron"],
  minify: true, legalComments: "none", logLevel: "warning",
});
await cp(`${desktop}dist/renderer`, `${stage}renderer`, { recursive: true });
if (server) { await writeFile(`${stage}main/server.json`, `${JSON.stringify({ serverUrl: server }, null, 2)}\n`); }
await writeFile(`${stage}package.json`, `${JSON.stringify({
  name: "mochi", productName: "Mochi", version: manifest.version,
  description: "A soft little planner for tasks, days and routines.",
  author: "Vay Dominika", main: "main/main.cjs", desktopName: "mochi.desktop",
  repository: "github:vaydominika/mochi-tracker",
}, null, 2)}\n`);

const require = createRequire(import.meta.url);
const builder = require.resolve("electron-builder/cli.js", { paths: [desktop] });
const result = spawnSync(process.execPath, [builder, "--config", "electron-builder.yml", "--publish", "never", ...process.argv.slice(2)], { cwd: desktop, stdio: "inherit" });
process.exit(result.status ?? 1);
