import { expect, test } from "@playwright/test";

test("sign-in screen fits the viewport and supports keyboard use", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => { errors.push(error.message); });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Welcome back.", exact: true })).toBeVisible();
  await expect(page.getByLabel("Email address", { exact: true })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
  await page.screenshot({ path: test.info().outputPath("foundation.png"), fullPage: true });
});

test("account service failure is visible and recovers on reload", async ({ page }) => {
  await page.route("**/api/v1/account", (route) => route.fulfill({ status: 503, body: "unavailable" }));
  await page.goto("/");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("couldn’t reach Mochi");
  await page.unroute("**/api/v1/account");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Welcome back.", exact: true })).toBeVisible();
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
});

test("API returns a versioned uncached health response without reflecting hostile CORS", async ({ request }) => {
  const response = await request.get("/api/v1/health", { headers: { origin: "https://evil.example" } });
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ service: "mochi", status: "ok", apiVersion: "v1" });
  expect(response.headers()["cache-control"]).toBe("no-store");
  expect(response.headers()["access-control-allow-origin"]).toBeUndefined();
  expect(response.headers()["x-content-type-options"]).toBe("nosniff");
});
