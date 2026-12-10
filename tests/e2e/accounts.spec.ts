import { expect, test } from "@playwright/test";
import { accountRequest, baseURL, emailLink, fixtureEmail, fixturePassword, signUp, testDatabase, verifiedAccount, verify } from "./account-fixtures";
import { createHash, randomBytes } from "node:crypto";

test.describe("CORE-02 accounts", () => {
  test.skip(({ browserName }) => browserName !== "chromium");
  test.beforeEach(async () => {
    const database = await testDatabase();
    try { await database.query('DELETE FROM "RateLimit"'); } finally { await database.end(); }
  });

  test("verification gates private access; registration is normalized and tokens cannot be replayed", async () => {
    const context = await accountRequest();
    const email = fixtureEmail();
    await signUp(context, email.toUpperCase());
    expect((await context.get("/api/v1/account")).status()).toBe(401);
    expect((await context.post("/api/auth/sign-in/email", { data: { email, password: fixturePassword } })).status()).toBe(403);
    const token = await verify(context, email);
    expect((await context.post("/api/v1/account/verify-email", { data: { token } })).status()).toBe(400);
    await signUp(context, email);
    const database = await testDatabase();
    try {
      const users = await database.query('SELECT id FROM "User" WHERE email=$1', [email]);
      expect(users.rowCount).toBe(1);
      const credentials = await database.query('SELECT password FROM "Account" WHERE "userId"=$1', [users.rows[0].id]);
      expect(credentials.rows[0].password).not.toBe(fixturePassword);
    } finally { await database.end(); await context.dispose(); }
  });

  test("expired verification links and invalid tokens fail", async () => {
    const context = await accountRequest();
    const email = fixtureEmail();
    await signUp(context, email);
    const link = await emailLink(email, "Verify your Mochi email");
    const token = new URLSearchParams(link.hash.slice(1)).get("token") || "";
    const database = await testDatabase();
    try { await database.query('UPDATE "AuthEmailLink" SET "expiresAt"=NOW()-INTERVAL \'1 minute\' WHERE digest=$1', [createHash("sha256").update(token).digest("hex")]); }
    finally { await database.end(); }
    expect((await context.post("/api/v1/account/verify-email", { data: { token } })).status()).toBe(400);
    expect((await context.post("/api/v1/account/verify-email", { data: { token: "invalid" } })).status()).toBe(400);
    await context.dispose();
  });

  test("concurrent verification claims succeed once and the raw library route is blocked", async () => {
    const context = await accountRequest();
    const email = fixtureEmail();
    await signUp(context, email);
    const link = await emailLink(email, "Verify your Mochi email");
    const token = new URLSearchParams(link.hash.slice(1)).get("token");
    const results = await Promise.all([
      context.post("/api/v1/account/verify-email", { data: { token } }),
      context.post("/api/v1/account/verify-email", { data: { token } }),
    ]);
    expect(results.map((result) => result.status()).sort()).toEqual([200, 400]);
    expect((await context.get("/api/auth/verify-email?token=invalid")).status()).toBe(404);
    await context.dispose();
  });

  test("two accounts cannot read or overwrite each other by supplying identifiers", async () => {
    const a = await verifiedAccount();
    const b = await verifiedAccount();
    const profile = await (await b.context.get(`/api/v1/account?userId=${encodeURIComponent(a.id)}`)).json();
    expect(profile.user.id).toBe(b.id);
    expect(profile.user.email).toBe(b.email);
    const forged = await b.context.patch("/api/v1/account", { data: { name: "Intruder", userId: a.id, emailVerified: true } });
    expect(forged.status()).toBe(400);
    expect((await b.context.patch("/api/v1/account", { data: { name: "Second account" } })).status()).toBe(200);
    expect((await (await a.context.get("/api/v1/account")).json()).user.name).toBe("Mochi Tester");
    expect((await b.context.patch("/api/v1/account", { headers: { origin: "https://evil.example" }, data: { name: "Forged origin" } })).status()).toBe(403);
    const cookies = (await b.context.storageState()).cookies;
    expect(cookies.some((cookie) => cookie.httpOnly && cookie.name.includes("session_token"))).toBe(true);
    expect((await b.context.post("/api/auth/sign-out", { data: {} })).status()).toBe(200);
    expect((await b.context.get("/api/v1/account")).status()).toBe(401);
    const replay = await accountRequest();
    const stolen = cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join("; ");
    expect((await replay.get("/api/v1/account", { headers: { cookie: stolen } })).status()).toBe(401);
    await replay.dispose(); await a.context.dispose(); await b.context.dispose();
  });

  test("recovery is generic, resets once and invalidates old sessions", async () => {
    const account = await verifiedAccount();
    const request = await accountRequest();
    const existing = await request.post("/api/auth/request-password-reset", { data: { email: account.email } });
    const unknown = await request.post("/api/auth/request-password-reset", { data: { email: fixtureEmail() } });
    expect(existing.status()).toBe(200); expect(unknown.status()).toBe(200);
    expect(await existing.json()).toEqual(await unknown.json());
    const link = await emailLink(account.email, "Reset your Mochi password");
    const token = new URLSearchParams(link.hash.slice(1)).get("token");
    const next = "replacement-test-only-long-passphrase";
    expect((await request.post("/api/auth/reset-password", { data: { token, newPassword: next } })).status()).toBe(200);
    expect((await request.post("/api/auth/reset-password", { data: { token, newPassword: next } })).status()).toBe(400);
    expect((await account.context.get("/api/v1/account")).status()).toBe(401);
    expect((await request.post("/api/auth/sign-in/email", { data: { email: account.email, password: fixturePassword } })).status()).toBe(401);
    expect((await request.post("/api/auth/sign-in/email", { data: { email: account.email, password: next } })).status()).toBe(200);
    await request.dispose(); await account.context.dispose();
  });

  test("email change requires both inboxes and retains ownership", async () => {
    const account = await verifiedAccount();
    const email = fixtureEmail();
    expect((await account.context.post("/api/auth/change-email", { data: { newEmail: email } })).status()).toBe(200);
    expect((await (await account.context.get("/api/v1/account")).json()).user.email).toBe(account.email);
    await verify(account.context, account.email);
    expect((await (await account.context.get("/api/v1/account")).json()).user.email).toBe(account.email);
    await verify(account.context, email);
    const profile = await (await account.context.get("/api/v1/account")).json();
    expect(profile.user.email).toBe(email); expect(profile.user.id).toBe(account.id);
    await account.context.dispose();
  });

  test("password change requires the old password and revokes other sessions", async () => {
    const account = await verifiedAccount();
    const other = await accountRequest();
    expect((await other.post("/api/auth/sign-in/email", { data: { email: account.email, password: fixturePassword } })).status()).toBe(200);
    const next = "changed-test-only-long-passphrase";
    expect((await account.context.post("/api/auth/change-password", { data: { currentPassword: "wrong-password", newPassword: next } })).status()).toBe(400);
    expect((await account.context.post("/api/auth/change-password", { data: { currentPassword: fixturePassword, newPassword: next, revokeOtherSessions: false } })).status()).toBe(200);
    expect((await other.get("/api/v1/account")).status()).toBe(401);
    expect((await account.context.get("/api/v1/account")).status()).toBe(200);
    await other.dispose(); await account.context.dispose();
  });

  test("expired reset links fail and unauthorised mutations are rejected", async () => {
    const account = await verifiedAccount();
    const request = await accountRequest();
    expect((await request.post("/api/auth/request-password-reset", { data: { email: account.email } })).status()).toBe(200);
    const link = await emailLink(account.email, "Reset your Mochi password");
    const token = new URLSearchParams(link.hash.slice(1)).get("token");
    const database = await testDatabase();
    try { await database.query('UPDATE "Verification" SET "expiresAt"=NOW()-INTERVAL \'1 minute\' WHERE identifier=$1', [`reset-password:${token}`]); }
    finally { await database.end(); }
    expect((await request.post("/api/auth/reset-password", { data: { token, newPassword: "replacement-test-only-long-passphrase" } })).status()).toBe(400);
    expect((await request.patch("/api/v1/account", { data: { name: "Guest" } })).status()).toBe(401);
    expect((await request.post("/api/auth/sign-in/email", { headers: { origin: "https://evil.example" }, data: { email: account.email, password: fixturePassword } })).status()).toBe(403);
    expect((await request.post("/api/auth/delete-user", { data: {} })).status()).toBe(404);
    await request.dispose(); await account.context.dispose();
  });

  test("rate limiting persists and cannot be bypassed by spoofing forwarding headers", async () => {
    const request = await accountRequest();
    let limited = false;
    for (let attempt = 0; attempt < 12; attempt++) {
      const response = await request.post("/api/auth/sign-in/email", { headers: { "x-forwarded-for": `192.0.2.${attempt}`, "x-mochi-auth-ip": `192.0.2.${attempt}` }, data: { email: fixtureEmail(), password: fixturePassword } });
      if (response.status() === 429) { limited = true; break; }
    }
    expect(limited).toBe(true);
    let verificationLimited = false;
    for (let attempt = 0; attempt < 22; attempt++) {
      if ((await request.post("/api/v1/account/verify-email", { data: { token: "invalid" } })).status() === 429) { verificationLimited = true; break; }
    }
    expect(verificationLimited).toBe(true);
    const database = await testDatabase();
    try { expect((await database.query('SELECT COUNT(*)::int AS count FROM "RateLimit"')).rows[0].count).toBeGreaterThan(0); } finally { await database.end(); }
    await request.dispose();
  });

  test("browser handoff supplies the PKCE callback envelope and codes are single-use", async ({ page }) => {
    const account = await verifiedAccount();
    await page.context().addCookies((await account.context.storageState()).cookies);
    const verifier = randomBytes(32).toString("base64url");
    const state = randomBytes(12).toString("base64url");
    const query = new URLSearchParams({ client_id: "mochi-desktop", state, code_challenge: createHash("sha256").update(verifier).digest("base64url") });
    await page.goto(`/account?${query}`);
    const code = page.getByRole("textbox", { name: "Sign-in code", exact: true });
    await expect(code).toBeVisible();
    await expect(page.getByRole("link", { name: "Open Mochi", exact: true })).toHaveAttribute("href", /^com\.mochitracker\.app:\/\/auth\/callback#token=/);
    const decoded = JSON.parse(Buffer.from(await code.inputValue(), "base64url").toString()) as { identifier: string; state: string };
    expect(decoded.state).toBe(state);
    const body = { token: decoded.identifier, state, code_verifier: verifier };
    const desktopHeaders = { origin: "com.mochitracker.app:/" };
    expect((await account.context.post("/api/auth/electron/token", { headers: desktopHeaders, data: body })).status()).toBe(200);
    expect((await account.context.post("/api/auth/electron/token", { headers: desktopHeaders, data: body })).status()).toBe(404);
    await account.context.dispose();
  });

  test("browser registration, email verification, login, profile and logout", async ({ page }) => {
    const email = fixtureEmail();
    await page.goto("/");
    await page.getByRole("button", { name: "Create an account", exact: true }).click();
    await page.getByLabel("Your name", { exact: true }).fill("A quiet little tester");
    await page.getByLabel("Email address", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
    await page.getByRole("button", { name: "Create account", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("Check your email");
    const link = await emailLink(email, "Verify your Mochi email");
    await page.goto(link.href.replace(link.origin, baseURL));
    await page.getByRole("button", { name: "Confirm email", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("Email confirmed");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByLabel("Email address", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(fixturePassword);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByRole("button", { name: "Skip setup", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: /^Good (morning|afternoon|evening), / })).toBeVisible();
    await page.getByRole("banner").getByRole("button", { name: /^Settings/ }).click();
    await page.getByLabel("Your name", { exact: true }).fill("Updated tester");
    await page.getByRole("button", { name: "Save name", exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("Your name has been saved.");
    await page.screenshot({ path: test.info().outputPath("account.png") });
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Welcome back.", exact: true })).toBeVisible();
  });

  test("signing out clears the private view in other browser tabs", async ({ page }) => {
    const account = await verifiedAccount();
    expect((await account.context.put("/api/v1/settings", { data: { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY" } })).status()).toBe(200);
    await page.context().addCookies((await account.context.storageState()).cookies);
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: /^Good (morning|afternoon|evening), / })).toBeVisible();
    const settings = await page.context().newPage();
    await settings.goto("/account");
    await expect(settings.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
    await settings.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Welcome back.", exact: true })).toBeVisible();
    await settings.close(); await account.context.dispose();
  });
});
