import assert from "node:assert/strict";
import { test } from "node:test";
import { resolve } from "node:path";
import { apiBaseUrl, isTrustedRenderer, parseAccountCommand, rendererCsp, rendererFile } from "../apps/desktop/electron/security.cts";
import { assertLocalDevelopmentDatabase } from "../scripts/environment.mjs";
import { desktopOAuthQuerySchema, healthResponseSchema } from "@mochi/api-contracts";
import { googleProviderConfiguration } from "../apps/web/lib/auth-config";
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

test("desktop account commands cannot choose an owner, endpoint or oversized payload", () => {
  assert.deepEqual(parseAccountCommand({ action: "profile", name: "Mochi" }), { action: "profile", name: "Mochi" });
  const registration = { action: "sign-up", name: "Mochi", email: "test@example.test", password: "test-only-passphrase" };
  assert.deepEqual(parseAccountCommand(registration), registration);
  for (const payload of [null, [], {}, { action: "delete-user" }, { action: "get", userId: "another-user" }, { action: "profile", name: "Name", userId: "another-user" }, { action: "exchange", code: "a".repeat(2049) }, { action: "change-email", email: "test@example.test", url: "https://evil.example" }, { action: "change-password", currentPassword: "old" }, { ...registration, userId: "another-user" }, { ...registration, emailVerified: true }, { ...registration, password: "a".repeat(129) }, { action: "sign-in", email: "test@example.test" }, { action: "request-reset", email: "a".repeat(255) }]) {
    assert.throws(() => parseAccountCommand(payload));
  }
});

test("Google configuration requires both server credentials and disables direct ID-token sign-in", () => {
  assert.equal(googleProviderConfiguration({}), undefined);
  assert.equal(googleProviderConfiguration({ GOOGLE_CLIENT_ID: "test-only-client" }), undefined);
  assert.equal(googleProviderConfiguration({ GOOGLE_CLIENT_ID: "test-only-client", GOOGLE_CLIENT_SECRET: " " }), undefined);
  const google = googleProviderConfiguration({ GOOGLE_CLIENT_ID: "test-only-client", GOOGLE_CLIENT_SECRET: "test-only-secret" });
  assert.equal(google?.disableIdTokenSignIn, true);
  assert.equal(google?.accessType, "online");
  assert.equal(google?.includeGrantedScopes, false);
});

test("desktop OAuth return parameters reject foreign clients and malformed PKCE values", () => {
  const valid = { client_id: "mochi-desktop", state: "fixtureState12345", code_challenge: "a".repeat(43) };
  assert.equal(desktopOAuthQuerySchema.safeParse(valid).success, true);
  for (const value of [{}, { ...valid, client_id: "foreign-app" }, { ...valid, state: "bad/state" }, { ...valid, code_challenge: "short" }]) {
    assert.equal(desktopOAuthQuerySchema.safeParse(value).success, false);
  }
  assert.throws(() => parseAccountCommand({ action: "start-google-sign-in", provider: "github", url: "https://evil.example" }));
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
