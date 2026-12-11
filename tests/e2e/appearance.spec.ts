import { expect, test, type Page } from "@playwright/test";
import { testDatabase, verifiedAccount } from "./account-fixtures";

const dates = { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY" };
const cocoa = "rgb(36, 29, 32)"; // --background at night
const riceMilk = "rgb(251, 247, 242)"; // --background by day

test.beforeEach(async () => {
  const database = await testDatabase();
  try { await database.query('DELETE FROM "RateLimit"'); } finally { await database.end(); }
});

const background = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const pageMascots = (page: Page) => page.locator(".mochi-mascot:not(.brand-mark):visible");

async function openAppearance(page: Page) {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
}

test("the look is owner scoped, validated, and kept when only dates are saved", async () => {
  const a = await verifiedAccount(); const b = await verifiedAccount();
  try {
    const first = await (await a.context.put("/api/v1/settings", { data: dates })).json();
    expect(first.settings).toMatchObject({ showMascot: true, appearance: "system" });
    for (const data of [{ ...dates, showMascot: "no" }, { ...dates, appearance: "sepia" }, { ...dates, showMascot: null }, { ...dates, theme: "dark" }]) {
      expect((await a.context.put("/api/v1/settings", { data })).status()).toBe(400);
    }
    expect((await a.context.put("/api/v1/settings", { headers: { origin: "https://evil.example" }, data: { ...dates, showMascot: false } })).status()).toBe(403);
    const changed = await (await a.context.put("/api/v1/settings", { data: { ...dates, showMascot: false, appearance: "dark" } })).json();
    expect(changed.settings).toMatchObject({ showMascot: false, appearance: "dark", onboardingCompletedAt: first.settings.onboardingCompletedAt });
    // Saving the date preferences alone leaves the look as it was.
    const datesOnly = await (await a.context.put("/api/v1/settings", { data: { ...dates, weekStart: 0 } })).json();
    expect(datesOnly.settings).toMatchObject({ weekStart: 0, showMascot: false, appearance: "dark" });
    // Another owner can neither read nor change it.
    expect((await b.context.put(`/api/v1/settings?userId=${a.id}`, { data: { ...dates, showMascot: true, appearance: "light" } })).status()).toBe(200);
    expect((await (await a.context.get("/api/v1/settings")).json()).settings).toMatchObject({ showMascot: false, appearance: "dark" });
    expect((await (await b.context.get("/api/v1/settings")).json()).settings).toMatchObject({ showMascot: true, appearance: "light" });
  } finally { await a.context.dispose(); await b.context.dispose(); }
});

test("Mochi can be hidden from Settings; it stays hidden after a refresh and on another client, and core actions still work", async ({ page, browser }) => {
  const owner = await verifiedAccount();
  await owner.context.put("/api/v1/settings", { data: dates });
  const cookies = (await owner.context.storageState()).cookies;
  await page.context().addCookies(cookies);
  const errors: string[] = [];
  page.on("pageerror", (error) => { errors.push(error.message); });
  const other = await browser.newContext();
  try {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: /^Good (morning|afternoon|evening), Mochi$/ })).toBeVisible();
    await expect(pageMascots(page).first()).toBeVisible();

    await openAppearance(page);
    const mochiSwitch = page.getByRole("switch", { name: "Show Mochi", exact: true });
    await expect(mochiSwitch).toBeChecked();
    await mochiSwitch.focus(); await page.keyboard.press("Space");
    await expect(page.getByRole("status")).toHaveText("Mochi is resting now. You can bring it back any time.");
    await expect(mochiSwitch).not.toBeChecked();
    await expect(pageMascots(page)).toHaveCount(0);
    expect((await (await owner.context.get("/api/v1/settings")).json()).settings.showMascot).toBe(false);

    await page.getByRole("button", { name: "Back to My Day", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: /^Good / })).toBeVisible();
    await expect(pageMascots(page)).toHaveCount(0);
    // The phone layout has no wordmark (design board 3); elsewhere the logo stays.
    if (!test.info().project.name.startsWith("phone")) { await expect(page.locator(".brand-mark")).toBeVisible(); }
    // Core actions are unaffected: quick add, then tick it off without the cheer.
    const quick = page.getByLabel("Add a task for today", { exact: true });
    await quick.fill("Water the basil"); await quick.press("Enter");
    await page.getByRole("checkbox", { name: "Done: Water the basil", exact: true }).click();
    await expect(page.getByRole("main").getByRole("status").first()).toContainText("Water the basil");
    await expect(pageMascots(page)).toHaveCount(0);

    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: /^Good / })).toBeVisible();
    await expect(pageMascots(page)).toHaveCount(0);

    // A second client signed in to the same account picks up the synced setting with no local cache.
    await other.addCookies(cookies);
    const second = await other.newPage();
    await second.goto("/");
    await expect(second.getByRole("heading", { level: 1, name: /^Good / })).toBeVisible();
    await expect(pageMascots(second)).toHaveCount(0);

    // Bringing Mochi back works the same way.
    await openAppearance(page);
    await page.getByRole("switch", { name: "Show Mochi", exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("Mochi is back. Hello again!");
    await expect(page.locator(".account-mascot")).toBeVisible();

    await second.reload();
    await expect(pageMascots(second).first()).toBeVisible();
    expect(errors).toEqual([]);
  } finally { await other.close(); await owner.context.dispose(); }
});

test("appearance can follow the device or stay light or dark, and is forgotten on sign-out", async ({ page }) => {
  const owner = await verifiedAccount();
  await owner.context.put("/api/v1/settings", { data: dates });
  await page.context().addCookies((await owner.context.storageState()).cookies);
  await page.emulateMedia({ colorScheme: "light" });
  try {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: /^Good / })).toBeVisible();
    expect(await background(page)).toBe(riceMilk);
    await page.emulateMedia({ colorScheme: "dark" });
    expect(await background(page)).toBe(cocoa);

    await openAppearance(page);
    const group = page.getByRole("radiogroup", { name: "Appearance", exact: true });
    await expect(group.getByRole("radio", { name: /^Match this device/ })).toBeChecked();
    await group.getByRole("radio", { name: /^Light/ }).click();
    await expect(page.getByRole("status")).toHaveText("Appearance saved: Light.");
    await expect(group.getByRole("radio", { name: /^Light/ })).toBeChecked();
    expect(await background(page)).toBe(riceMilk); // the device still prefers dark
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

    await page.emulateMedia({ colorScheme: "light" });
    await group.getByRole("radio", { name: /^Light/ }).focus();
    // Radix moves focus a tick after keydown, so hold the key as a person would.
    await page.keyboard.down("ArrowDown");
    await expect(group.getByRole("radio", { name: /^Dark/ })).toBeFocused();
    await page.keyboard.up("ArrowDown");
    await expect(group.getByRole("radio", { name: /^Dark/ })).toBeChecked();
    await expect(page.getByRole("status")).toHaveText("Appearance saved: Dark.");
    expect(await background(page)).toBe(cocoa);
    expect((await (await owner.context.get("/api/v1/settings")).json()).settings.appearance).toBe("dark");

    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: /^Good / })).toBeVisible();
    expect(await background(page)).toBe(cocoa);

    await openAppearance(page);
    await page.getByRole("tab", { name: "Account", exact: true }).click();
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Welcome back.", exact: true })).toBeVisible();
    await expect(page.locator("html")).not.toHaveAttribute("data-theme");
    expect(await background(page)).toBe(riceMilk);
    expect(await page.evaluate(() => localStorage.getItem("mochi-look"))).toBeNull();
  } finally { await owner.context.dispose(); }
});
