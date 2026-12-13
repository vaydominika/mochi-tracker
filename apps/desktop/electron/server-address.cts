import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { apiBaseUrl } from "./security.cjs";

// Where the desktop app finds the Mochi server, first match wins:
// 1. the MOCHI_API_URL environment variable (development and testing);
// 2. server.json in the user's Mochi data folder, so one computer can be
//    pointed at another server without a new build;
// 3. server.json next to the app's code, written when the installer is built
//    from MOCHI_SERVER_URL;
// 4. in development only, the local server at http://127.0.0.1:3000.
// A distributed build only ever talks to an HTTPS address.
export const SERVER_FILE = "server.json";

export type ServerAddress = { ok: true; origin: string } | { ok: false; settingsFile: string; reason: string };

function fileAddress(path: string): string | undefined {
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    if (parsed && typeof parsed === "object" && "serverUrl" in parsed && typeof parsed.serverUrl === "string" && parsed.serverUrl.trim()) {
      return parsed.serverUrl.trim();
    }
  } catch { /* Missing or unreadable: try the next place. */ }
  return undefined;
}

export function resolveServerAddress(options: { environment: string | undefined; packaged: boolean; userData: string; bundled: string }): ServerAddress {
  const settingsFile = join(options.userData, SERVER_FILE);
  const configured = options.environment?.trim() || fileAddress(settingsFile) || fileAddress(join(options.bundled, SERVER_FILE));
  if (!configured && options.packaged) {
    return { ok: false, settingsFile, reason: "This copy of Mochi doesn’t know which server to use yet." };
  }
  try {
    return { ok: true, origin: apiBaseUrl(configured, options.packaged) };
  } catch {
    return { ok: false, settingsFile, reason: `“${configured ?? ""}” isn’t a server address Mochi can use. It must start with https:// and have nothing after the name, like https://mochi.example.com.` };
  }
}

// Leave an example file for the person to fill in, without touching one they wrote.
export function writeServerTemplate(settingsFile: string, directory: string): void {
  try {
    mkdirSync(directory, { recursive: true });
    writeFileSync(settingsFile, `${JSON.stringify({ serverUrl: "" }, null, 2)}\n`, { flag: "wx" });
  } catch { /* It already exists, or the folder is read-only. */ }
}
