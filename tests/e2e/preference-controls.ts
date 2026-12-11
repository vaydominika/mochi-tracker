import { expect, type Page } from "@playwright/test";

export async function openPreferences(page: Page) {
  await expect(page.getByRole("button", { name: "Preferences", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Settings", exact: true })).toHaveCount(1);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Preferences", exact: true }).click();
}

export async function choosePreference(page: Page, label: string, value: string) {
  const trigger = page.getByLabel(label, { exact: true });
  await trigger.click();
  if (label === "Timezone" || label === "Task timezone") { await page.getByRole("combobox", { name: "Search timezones", exact: true }).fill(value); }
  const option = label === "Week starts on" ? (value === "1" ? "Monday" : "Sunday") : value.replaceAll("_", " ");
  await page.getByRole("option", { name: option, exact: true }).click();
  await expect(trigger).toBeFocused();
}

// On a phone, My Day shows one part at a time; pick the part a step needs.
export async function showDayPart(page: Page, name: string | RegExp) {
  if ((page.viewportSize()?.width ?? 1280) > 760) { return; }
  await page.getByRole("group", { name: "Show", exact: true }).getByRole("button", { name }).click();
}
