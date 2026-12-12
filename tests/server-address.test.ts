import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { resolveServerAddress, writeServerTemplate } from "../apps/desktop/electron/server-address.cts";

async function folders() {
  const root = await mkdtemp(join(tmpdir(), "mochi-server-"));
  const userData = join(root, "user"); const bundled = join(root, "app");
  await mkdir(userData); await mkdir(bundled);
  return { userData, bundled };
}

test("a packaged app uses the address built into it", async () => {
  const { userData, bundled } = await folders();
  await writeFile(join(bundled, "server.json"), JSON.stringify({ serverUrl: "https://mochi.example.com" }));
  assert.deepEqual(resolveServerAddress({ environment: undefined, packaged: true, userData, bundled }), { ok: true, origin: "https://mochi.example.com" });
});

test("server.json in the user's folder wins over the built-in address, and the environment wins over both", async () => {
  const { userData, bundled } = await folders();
  await writeFile(join(bundled, "server.json"), JSON.stringify({ serverUrl: "https://built.example.com" }));
  await writeFile(join(userData, "server.json"), JSON.stringify({ serverUrl: " https://mine.example.com/ " }));
  assert.deepEqual(resolveServerAddress({ environment: undefined, packaged: true, userData, bundled }), { ok: true, origin: "https://mine.example.com" });
  assert.deepEqual(resolveServerAddress({ environment: "https://env.example.com", packaged: true, userData, bundled }), { ok: true, origin: "https://env.example.com" });
});

test("a packaged app with no address, or an unsafe one, asks instead of guessing", async () => {
  const { userData, bundled } = await folders();
  const missing = resolveServerAddress({ environment: undefined, packaged: true, userData, bundled });
  assert.equal(missing.ok, false);
  assert.ok(!missing.ok && missing.settingsFile === join(userData, "server.json"));
  for (const serverUrl of ["http://mochi.example.com", "http://127.0.0.1:3000", "https://mochi.example.com/app", "https://user:pass@mochi.example.com", "not a url"]) {
    await writeFile(join(userData, "server.json"), JSON.stringify({ serverUrl }));
    assert.equal(resolveServerAddress({ environment: undefined, packaged: true, userData, bundled }).ok, false, serverUrl);
  }
  await writeFile(join(userData, "server.json"), "{ broken");
  assert.equal(resolveServerAddress({ environment: undefined, packaged: true, userData, bundled }).ok, false);
});

test("development falls back to the local server", async () => {
  const { userData, bundled } = await folders();
  assert.deepEqual(resolveServerAddress({ environment: undefined, packaged: false, userData, bundled }), { ok: true, origin: "http://127.0.0.1:3000" });
});

test("the template never replaces a file the person wrote, and an empty template means no address", async () => {
  const { userData, bundled } = await folders();
  const file = join(userData, "server.json");
  writeServerTemplate(file, userData);
  assert.equal(resolveServerAddress({ environment: undefined, packaged: true, userData, bundled }).ok, false);
  await writeFile(file, JSON.stringify({ serverUrl: "https://mine.example.com" }));
  writeServerTemplate(file, userData);
  assert.match(await readFile(file, "utf8"), /mine\.example\.com/u);
});
