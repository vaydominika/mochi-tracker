import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { assertLocalDevelopmentDatabase, loadLocalEnvironment, workspaceRoot } from "./environment.mjs";

export function accountTestEnvironment(port = 3300) {
  loadLocalEnvironment();
  assertLocalDevelopmentDatabase(process.env.DATABASE_URL);
  const database = new URL(process.env.DATABASE_URL);
  database.pathname = "/mochi_test";
  return {
    DATABASE_URL: database.href, BETTER_AUTH_URL: `http://127.0.0.1:${port}`, MOCHI_API_URL: `http://127.0.0.1:${port}`,
    // Disposable values only: tests inspect the authorization redirect and deny
    // callbacks. They never exchange a real Google code or use real credentials.
    GOOGLE_CLIENT_ID: "mochi-test-only.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "disposable-test-only-google-secret",
  };
}

export async function prepareAccountTestDatabase() {
  const testEnvironment = accountTestEnvironment();
  const admin = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await admin.connect();
  try {
    const existing = await admin.query("SELECT 1 FROM pg_database WHERE datname = 'mochi_test'");
    if (existing.rowCount === 0) { await admin.query('CREATE DATABASE "mochi_test"'); }
  } finally { await admin.end(); }
  const result = spawnSync(process.execPath, [fileURLToPath(new URL("../node_modules/prisma/build/index.js", import.meta.url)), "migrate", "deploy"], {
    cwd: workspaceRoot, env: { ...process.env, ...testEnvironment }, stdio: "inherit", windowsHide: true,
  });
  if (result.status !== 0) { throw new Error("Test database migration failed."); }
}
