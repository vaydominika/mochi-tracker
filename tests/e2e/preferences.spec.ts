import { expect, test } from "@playwright/test";
import { accountRequest, fixtureEmail, signUp, testDatabase, verifiedAccount } from "./account-fixtures";
import { choosePreference, openPreferences } from "./preference-controls";

const defaults = { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY" };
test.use({ timezoneId: "Europe/Budapest" });
test.beforeEach(async () => {
  const database = await testDatabase();
  try { await database.query('DELETE FROM "RateLimit"'); } finally { await database.end(); }
});

test("settings require verification, exact valid fields and a trusted JSON mutation", async () => {
  const guest = await accountRequest();
  const owner = await verifiedAccount();
  try {
    expect((await guest.get("/api/v1/settings")).status()).toBe(401);
    expect((await guest.put("/api/v1/settings", { data: defaults })).status()).toBe(401);
    await signUp(guest, fixtureEmail());
    expect((await guest.get("/api/v1/settings")).status()).toBe(401);
    const initial = await owner.context.get("/api/v1/settings");
    expect(initial.headers()["cache-control"]).toBe("no-store");
    expect(await initial.json()).toEqual({ settings: null });
    for (const data of [{ ...defaults, timezone: "not/a-zone" }, { ...defaults, timezone: "+03:00" }, { ...defaults, weekStart: 3 }, { ...defaults, dateFormat: "auto" }, { ...defaults, userId: "forged" }, { ...defaults, onboardingCompletedAt: "2020-01-01" }]) {
      expect((await owner.context.put("/api/v1/settings", { data })).status()).toBe(400);
    }
    expect((await owner.context.put("/api/v1/settings", { headers: { origin: "https://evil.example" }, data: defaults })).status()).toBe(403);
    expect((await owner.context.put("/api/v1/settings", { headers: { origin: "" }, data: defaults })).status()).toBe(403);
    expect((await owner.context.put("/api/v1/settings", { headers: { "content-type": "text/plain" }, data: JSON.stringify(defaults) })).status()).toBe(415);
    expect((await owner.context.put("/api/v1/settings", { headers: { "content-type": "application/json" }, data: "{" })).status()).toBe(400);
    expect((await owner.context.put("/api/v1/settings", { data: { ...defaults, timezone: "x".repeat(3000) } })).status()).toBe(413);
    expect(await (await owner.context.get("/api/v1/settings")).json()).toEqual({ settings: null });
  } finally { await guest.dispose(); await owner.context.dispose(); }
});

test("two owners have separate settings; repeated saves preserve setup and one row", async () => {
  const a = await verifiedAccount();
  const b = await verifiedAccount();
  try {
    const saved = await a.context.put("/api/v1/settings", { data: { ...defaults, timezone: "europe/budapest" } });
    expect(saved.status()).toBe(200);
    const first = await saved.json();
    expect(first.settings.timezone).toBe("Europe/Budapest");
    expect(Object.keys(first.settings).sort()).toEqual(["appearance", "dateFormat", "onboardingCompletedAt", "showLevel", "showMascot", "timezone", "weekStart"]);
    expect(await (await b.context.get(`/api/v1/settings?userId=${a.id}`)).json()).toEqual({ settings: null });
    expect((await b.context.put("/api/v1/settings", { data: { ...defaults, userId: a.id } })).status()).toBe(400);
    expect((await b.context.put(`/api/v1/settings?userId=${a.id}`, { data: { ...defaults, timezone: "America/New_York", weekStart: 0 } })).status()).toBe(200);
    const writes = await Promise.all([1, 2].map(() => a.context.put("/api/v1/settings", { data: defaults })));
    expect(writes.map((response) => response.status())).toEqual([200, 200]);
    const second = await (await a.context.get("/api/v1/settings")).json();
    expect(second.settings.onboardingCompletedAt).toBe(first.settings.onboardingCompletedAt);
    expect(second.settings.timezone).toBe("UTC");
    expect((await (await b.context.get("/api/v1/settings")).json()).settings.timezone).toBe("America/New_York");
    const database = await testDatabase();
    try { expect((await database.query('SELECT COUNT(*)::int AS count FROM "UserSettings" WHERE "userId"=$1', [a.id])).rows[0].count).toBe(1); }
    finally { await database.end(); }
    await b.context.post("/api/auth/sign-out", { data: {} });
    expect((await b.context.get("/api/v1/settings")).status()).toBe(401);
  } finally { await a.context.dispose(); await b.context.dispose(); }
});

test("skip setup reaches My Day, persists defaults and does not repeat on another device", async ({ page, browser }) => {
  const account = await verifiedAccount();
  await page.context().addCookies((await account.context.storageState()).cookies);
  try {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Make this space yours", exact: true })).toBeVisible();
    await expect(page.getByLabel("Timezone", { exact: true })).toHaveText("Europe/Budapest");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: test.info().outputPath("onboarding.png"), fullPage: true });
    await page.getByRole("button", { name: "Skip setup", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: /^Good (morning|afternoon|evening), / })).toBeVisible();
    const settings = (await (await account.context.get("/api/v1/settings")).json()).settings;
    expect(settings).toMatchObject({ timezone: "Europe/Budapest", weekStart: 1, dateFormat: "DD/MM/YYYY" });
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: /^Good (morning|afternoon|evening), / })).toBeVisible();
    const other = await browser.newContext({ storageState: await page.context().storageState(), timezoneId: "America/Los_Angeles" });
    try {
      const second = await other.newPage();
      await second.goto("http://127.0.0.1:3300/");
      await expect(second.getByRole("heading", { level: 1, name: /^Good (morning|afternoon|evening), / })).toBeVisible();
      await openPreferences(second);
      await expect(second.getByLabel("Timezone", { exact: true })).toHaveText("Europe/Budapest");
    } finally { await other.close(); }
  } finally { await account.context.dispose(); }
});

test("preferences save from onboarding and settings; dates use account formatting", async ({ page }) => {
  const account = await verifiedAccount();
  await page.context().addCookies((await account.context.storageState()).cookies);
  try {
    await page.goto("/");
    await choosePreference(page, "Timezone", "America/Los_Angeles");
    await page.getByLabel("Timezone", { exact: true }).focus();
    await page.keyboard.press("Tab");
    await expect(page.getByLabel("Week starts on", { exact: true })).toBeFocused();
    await choosePreference(page, "Week starts on", "0");
    await page.keyboard.press("Tab");
    await expect(page.getByLabel("Date format", { exact: true })).toBeFocused();
    await choosePreference(page, "Date format", "YYYY-MM-DD");
    await expect(page.getByLabel("Date preview")).toContainText("Weeks begin on Sunday.");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Save and continue", exact: true })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { level: 1, name: /^Good (morning|afternoon|evening), / })).toBeVisible();
    await expect(page.locator(".day-date time")).toHaveText(await page.evaluate(() => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())));
    await page.screenshot({ path: test.info().outputPath("my-day-header.png") });
    await openPreferences(page);
    await expect(page.getByLabel("Week starts on", { exact: true })).toHaveText("Sunday");
    await choosePreference(page, "Date format", "MM/DD/YYYY");
    await page.getByRole("button", { name: "Save preferences", exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("Your preferences have been saved.");
    await page.screenshot({ path: test.info().outputPath("preferences.png"), fullPage: true });
    await page.getByRole("button", { name: "Back to My Day", exact: true }).click();
    await expect(page.locator(".day-date time")).toHaveText(await page.evaluate(() => new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  } finally { await account.context.dispose(); }
});

test("load/save failures remain visible and keep unsaved preferences for retry", async ({ page }) => {
  const account = await verifiedAccount();
  await page.context().addCookies((await account.context.storageState()).cookies);
  try {
    await page.route("**/api/v1/settings", (route) => route.fulfill({ status: 503, body: "unavailable" }));
    await page.goto("/");
    await expect(page.getByRole("main").getByRole("alert")).toContainText("couldn’t load");
    await page.unroute("**/api/v1/settings");
    await page.getByRole("button", { name: "Try again", exact: true }).click();
    await choosePreference(page, "Date format", "YYYY-MM-DD");
    await page.route("**/api/v1/settings", (route) => route.fulfill({ status: 503, body: "unavailable" }));
    await page.getByRole("button", { name: "Save and continue", exact: true }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("could not be saved");
    await expect(page.getByLabel("Date format", { exact: true })).toHaveText("YYYY-MM-DD");
    expect(await (await account.context.get("/api/v1/settings")).json()).toEqual({ settings: null });
    await page.unroute("**/api/v1/settings");
    await page.getByRole("button", { name: "Save and continue", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: /^Good (morning|afternoon|evening), / })).toBeVisible();
  } finally { await account.context.dispose(); }
});

test("styled pickers support keyboard selection, timezone search and dismissal without shifting the form", async ({ page }) => {
  const account = await verifiedAccount();
  await page.context().addCookies((await account.context.storageState()).cookies);
  try {
    await page.goto("/");
    const date = page.getByRole("combobox", { name: "Date format", exact: true });
    await expect(date).toBeVisible();
    const before = await page.locator(".preferences-card").boundingBox();
    await date.click();
    await expect(page.getByRole("option", { name: "DD/MM/YYYY", exact: true })).toHaveAttribute("aria-selected", "true");
    const menu = await page.getByRole("listbox").boundingBox();
    expect(menu!.x).toBeGreaterThanOrEqual(0);
    expect(menu!.x + menu!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    expect(menu!.y + menu!.height).toBeLessThanOrEqual(page.viewportSize()!.height);
    expect((await page.locator(".preferences-card").boundingBox())!.x).toBe(before!.x);
    await page.screenshot({ path: test.info().outputPath("date-dropdown.png"), animations: "disabled" });
    await page.keyboard.press("Escape");
    await expect(date).toBeFocused();
    await date.press("Enter");
    await expect(page.getByRole("option", { name: "DD/MM/YYYY", exact: true })).toBeFocused();
    await page.keyboard.press("End");
    await expect(page.getByRole("option", { name: "YYYY-MM-DD", exact: true })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(date).toHaveText("YYYY-MM-DD");
    await expect(date).toBeFocused();

    const timezone = page.getByLabel("Timezone", { exact: true });
    await timezone.click();
    const search = page.getByRole("combobox", { name: "Search timezones", exact: true });
    await expect(search).toBeFocused();
    await search.fill("Atlantis");
    await expect(page.getByRole("status")).toContainText("No matching timezones");
    await search.press("Enter");
    await expect(page.getByRole("heading", { name: "Make this space yours", exact: true })).toBeVisible();
    await search.fill("Los_Angeles");
    await page.screenshot({ path: test.info().outputPath("timezone-dropdown.png"), animations: "disabled" });
    await search.press("ArrowDown");
    await search.press("Enter");
    await expect(timezone).toHaveText("America/Los Angeles");
    await expect(timezone).toBeFocused();
    await timezone.click();
    await page.keyboard.press("Escape");
    await expect(timezone).toBeFocused();
    expect((await page.locator(".preferences-card").boundingBox())!.x).toBe(before!.x);
  } finally { await account.context.dispose(); }
});
