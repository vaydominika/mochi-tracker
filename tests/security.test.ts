import assert from "node:assert/strict";
import { test } from "node:test";
import { resolve } from "node:path";
import { apiBaseUrl, isTrustedRenderer, rendererCsp, rendererFile } from "../apps/desktop/electron/security.cts";
import { assertLocalDevelopmentDatabase } from "../scripts/environment.mjs";
import { healthResponseSchema } from "@mochi/api-contracts";
import { apiHeaders } from "../apps/web/lib/api-response";

test("desktop IPC trusts only the exact renderer origin", () => {
  assert.equal(isTrustedRenderer("mochi://app/", false), true);
  assert.equal(isTrustedRenderer("http://127.0.0.1:5173/", true), true);
  for (const url of ["https://evil.example", "mochi://app.evil/", "mochi://app:99/", "mochi://user@app/", "file:///index.html", "about:blank", "javascript:alert(1)", "invalid"]) {
    assert.equal(isTrustedRenderer(url, false), false, url);
  }
  assert.equal(isTrustedRenderer("http://127.0.0.1:5173.evil.example/", true), false);
  assert.equal(isTrustedRenderer("http://localhost:5173/", true), false);
  assert.equal(isTrustedRenderer("http://127.0.0.1:5173/", false), false);
});

test("renderer assets cannot traverse outside their bundle", () => {
  const root = resolve("fixture-renderer");
  assert.equal(rendererFile(root, "/"), resolve(root, "index.html"));
  assert.equal(rendererFile(root, "/assets/app.js"), resolve(root, "assets/app.js"));
  for (const path of ["/../secret", "/%2e%2e/secret", "/%2e%2e%2fsecret", "/%5c..%5csecret", "/%00", "/%zz"]) {
    assert.equal(rendererFile(root, path), null, path);
  }
});

test("distributed desktop API origins must be credential-free HTTPS", () => {
  assert.equal(apiBaseUrl("https://mochi.example/", true), "https://mochi.example");
  assert.equal(apiBaseUrl(undefined, false), "http://127.0.0.1:3000");
  for (const url of [undefined, "http://127.0.0.1:3000", "http://mochi.example", "https://user:password@mochi.example", "https://mochi.example/api", "https://mochi.example/?token=secret", "file:///secret"]) {
    assert.throws(() => apiBaseUrl(url, true));
  }
  assert.throws(() => apiBaseUrl("http://192.168.1.1:3000", false));
});

test("production renderer policy restricts executable content and connections", () => {
  const csp = rendererCsp("https://mochi.example", false);
  assert.ok(csp.includes("script-src 'self'"));
  assert.ok(csp.includes("connect-src 'self' https://mochi.example"));
  assert.ok(csp.includes("frame-src 'none'"));
  assert.ok(!csp.includes("unsafe-inline"));
  assert.ok(!csp.includes("unsafe-eval"));
});

test("foundation migration command refuses remote or unrelated databases", () => {
  assert.doesNotThrow(() => assertLocalDevelopmentDatabase("postgresql://user:test@127.0.0.1:54329/mochi_dev"));
  for (const url of [undefined, "postgresql://user:test@db.example/mochi_dev", "postgresql://user:test@localhost/production", "https://localhost/mochi_dev"]) {
    assert.throws(() => assertLocalDevelopmentDatabase(url));
  }
});

test("health response rejects incompatible or malformed server data", () => {
  assert.equal(healthResponseSchema.safeParse({ service: "mochi", status: "ok", apiVersion: "v1" }).success, true);
  for (const value of [null, {}, { service: "other", status: "ok", apiVersion: "v1" }, { service: "mochi", status: "ok", apiVersion: "v2" }]) {
    assert.equal(healthResponseSchema.safeParse(value).success, false);
  }
});

test("public health CORS never reflects an untrusted origin", () => {
  const untrusted = apiHeaders(new Request("http://localhost/api/v1/health", { headers: { origin: "https://evil.example" } }));
  assert.equal(untrusted.get("Access-Control-Allow-Origin"), null);
  const desktop = apiHeaders(new Request("http://localhost/api/v1/health", { headers: { origin: "mochi://app" } }));
  assert.equal(desktop.get("Access-Control-Allow-Origin"), "mochi://app");
  assert.equal(desktop.get("Access-Control-Allow-Credentials"), null);
  assert.equal(desktop.get("Cache-Control"), "no-store");
});
