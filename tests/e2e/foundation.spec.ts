import { expect, test } from "@playwright/test";

test("shared screen connects, fits the viewport and supports keyboard use", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => { errors.push(error.message); });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "My Day", exact: true })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("Connected");
  const retry = page.getByRole("button", { name: "Check connection", exact: true });
  await retry.click();
  await expect(page.getByRole("status")).toHaveText("Connected");
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
  await page.screenshot({ path: test.info().outputPath("foundation.png"), fullPage: true });
});

test("connection failure and retry are visible without losing the screen", async ({ page }) => {
  await page.route("**/api/v1/health", (route) => route.fulfill({ status: 503, body: "unavailable" }));
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText("Connection unavailable");
  await page.unroute("**/api/v1/health");
  await page.getByRole("button", { name: "Check connection", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Connected");
});

test("API returns a versioned uncached health response without reflecting hostile CORS", async ({ request }) => {
  const response = await request.get("/api/v1/health", { headers: { origin: "https://evil.example" } });
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ service: "mochi", status: "ok", apiVersion: "v1" });
  expect(response.headers()["cache-control"]).toBe("no-store");
  expect(response.headers()["access-control-allow-origin"]).toBeUndefined();
  expect(response.headers()["x-content-type-options"]).toBe("nosniff");
});
