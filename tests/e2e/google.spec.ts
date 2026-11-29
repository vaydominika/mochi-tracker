import { expect, test } from "@playwright/test";
import { accountRequest, baseURL, testDatabase } from "./account-fixtures";

test.beforeEach(async () => {
  const database = await testDatabase();
  try { await database.query('DELETE FROM "RateLimit"'); } finally { await database.end(); }
});

test("Google discovery exposes no credentials and authorization stays restricted", async () => {
  const context = await accountRequest();
  try {
    const providers = await context.get("/api/v1/auth/providers");
    expect(providers.headers()["cache-control"]).toBe("no-store");
    expect(await providers.json()).toEqual({ google: true, authOrigin: baseURL });
    for (const data of [{ provider: "github" }, { provider: "google", idToken: { token: "untrusted" } }, { provider: "google", scopes: ["https://www.googleapis.com/auth/calendar"] }]) {
      expect((await context.post("/api/auth/sign-in/social", { data })).status()).toBe(400);
    }
    expect((await context.post("/api/auth/sign-in/social", { headers: { origin: "https://evil.example" }, data: { provider: "google" } })).status()).toBe(403);
    expect((await context.post("/api/auth/sign-in/social?client_id=foreign-app", { data: { provider: "google" } })).status()).toBe(400);
    const response = await context.post("/api/auth/sign-in/social", { data: { provider: "google", callbackURL: "https://evil.example", errorCallbackURL: "https://evil.example", disableRedirect: true } });
    expect(response.status()).toBe(200);
    const destination = new URL((await response.json()).url);
    expect(destination.origin).toBe("https://accounts.google.com");
    expect(destination.searchParams.get("redirect_uri")).toBe(`${baseURL}/api/auth/callback/google`);
    expect(destination.searchParams.get("scope")?.split(" ").sort()).toEqual(["email", "openid", "profile"]);
    expect(destination.searchParams.get("code_challenge_method")).toBe("S256");
    expect(destination.searchParams.get("access_type")).toBe("online");
    const cancelled = await context.get(`/api/auth/callback/google?${new URLSearchParams({ state: destination.searchParams.get("state") || "", error: "access_denied" })}`, { maxRedirects: 0 });
    expect(cancelled.status()).toBe(302);
    expect(new URL(cancelled.headers().location || "").origin).toBe(baseURL);
    expect(new URL(cancelled.headers().location || "").pathname).toBe("/account");
    expect((await context.get("/api/v1/account")).status()).toBe(401);
  } finally { await context.dispose(); }
});

test("forged Google callbacks cannot establish a session", async () => {
  const context = await accountRequest();
  try {
    const result = await context.get("/api/auth/callback/google?state=forged&code=invalid", { maxRedirects: 0 });
    expect(result.status()).toBe(302);
    expect(new URL(result.headers().location || "").pathname).toBe("/account");
    expect((await context.get("/api/v1/account")).status()).toBe(401);
    expect((await context.post("/api/auth/callback/google", { data: {} })).status()).toBe(405);
    expect((await context.get("/api/auth/callback/github")).status()).toBe(404);
  } finally { await context.dispose(); }
});

test("Google button starts browser OAuth and safely handles cancellation", async ({ page }) => {
  await page.route("https://accounts.google.com/**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "Google authorization intercepted by local test." }));
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Continue with Google", exact: true })).toBeVisible();
  await expect(page.getByText("Sign in through your browser instead", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Continue with Google", exact: true }).click();
  await expect(page).toHaveURL(/^https:\/\/accounts\.google\.com\//);
  await page.goto("/account?error=access_denied");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("cancelled or could not be completed");
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
});

test("desktop Google landing initiates OAuth before transferring any browser account", async ({ page }) => {
  await page.route("https://accounts.google.com/**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "Google authorization intercepted by local test." }));
  const desktop = new URLSearchParams({ provider: "google", client_id: "mochi-desktop", state: "fixtureState12345", code_challenge: "a".repeat(43) });
  await page.goto(`/account?${desktop}`);
  await expect(page).toHaveURL(/^https:\/\/accounts\.google\.com\//);
});

test("missing Google configuration leaves email sign-in usable", async ({ page }) => {
  await page.route("**/api/v1/auth/providers", (route) => route.fulfill({ contentType: "application/json", body: JSON.stringify({ google: false, authOrigin: baseURL }) }));
  await page.goto("/");
  await page.getByRole("button", { name: "Continue with Google", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("temporarily unavailable");
  await expect(page.getByLabel("Email address", { exact: true })).toBeVisible();
});
