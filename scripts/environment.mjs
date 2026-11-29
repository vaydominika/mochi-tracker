import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const workspaceRoot = fileURLToPath(new URL("../", import.meta.url));

export function loadLocalEnvironment() {
  const path = fileURLToPath(new URL("../.env", import.meta.url));
  if (existsSync(path)) {
    process.loadEnvFile(path);
  }
}

export function assertLocalDevelopmentDatabase(connectionString) {
  if (!connectionString) {
    throw new Error("Run npm run setup before migrating the local database.");
  }
  const url = new URL(connectionString);
  const allowedHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !allowedHosts.has(url.hostname) || url.pathname !== "/mochi_dev") {
    throw new Error("This foundation migration command only accepts a loopback PostgreSQL database named mochi_dev.");
  }
}
