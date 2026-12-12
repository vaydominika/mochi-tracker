import assert from "node:assert/strict";
import { test } from "node:test";
import { canonicalTimezone, formatPreferenceDate, formatPreferenceTime, preferencesSchema, type Preferences } from "@mochi/api-contracts";
import { parseAccountCommand } from "../apps/desktop/electron/security.cts";

const preferences: Preferences = { timezone: "UTC", weekStart: 1, dateFormat: "DD/MM/YYYY" };

test("preferences require named timezones, supported formats and exact fields", () => {
  assert.equal(canonicalTimezone("europe/budapest"), "Europe/Budapest");
  assert.deepEqual(preferencesSchema.parse({ ...preferences, timezone: " Europe/Budapest " }), { ...preferences, timezone: "Europe/Budapest" });
  for (const input of [{ ...preferences, timezone: "Mars/Olympus" }, { ...preferences, timezone: "+02:00" }, { ...preferences, timezone: "a".repeat(101) }, { ...preferences, weekStart: 2 }, { ...preferences, weekStart: "1" }, { ...preferences, dateFormat: "auto" }, { ...preferences, userId: "forged" }, { ...preferences, onboardingCompletedAt: "2026-01-01" }]) {
    assert.equal(preferencesSchema.safeParse(input).success, false);
  }
});

test("date formats use the account timezone across day, year and DST boundaries", () => {
  const instant = new Date("2026-01-01T00:30:00Z");
  assert.equal(formatPreferenceDate(instant, { ...preferences, timezone: "America/Los_Angeles" }), "31/12/2025");
  assert.equal(formatPreferenceDate(instant, { ...preferences, timezone: "America/Los_Angeles", dateFormat: "MM/DD/YYYY" }), "12/31/2025");
  assert.equal(formatPreferenceDate(instant, { ...preferences, timezone: "Pacific/Kiritimati", dateFormat: "YYYY-MM-DD" }), "2026-01-01");
  for (const value of ["2026-03-29T00:30:00Z", "2026-03-29T01:30:00Z"]) {
    assert.equal(formatPreferenceDate(new Date(value), { ...preferences, timezone: "Europe/Budapest" }), "29/03/2026");
  }
  for (const value of ["2026-10-25T00:30:00Z", "2026-10-25T01:30:00Z"]) {
    assert.equal(formatPreferenceDate(new Date(value), { ...preferences, timezone: "Europe/Budapest" }), "25/10/2026");
  }
  assert.equal(formatPreferenceTime(new Date("2026-03-29T00:30:00Z"), { ...preferences, timezone: "Europe/Budapest" }), "01:30");
  assert.equal(formatPreferenceTime(new Date("2026-03-29T01:30:00Z"), { ...preferences, timezone: "Europe/Budapest" }), "03:30");
  assert.match(formatPreferenceTime(instant, { ...preferences, dateFormat: "MM/DD/YYYY" }), /12:30\sAM/);
});

test("desktop preferences commands bound the payload and cannot select an owner", () => {
  assert.deepEqual(parseAccountCommand({ action: "get-settings" }), { action: "get-settings" });
  assert.deepEqual(parseAccountCommand({ action: "save-settings", preferences }), { action: "save-settings", preferences });
  for (const input of [{ action: "get-settings", userId: "forged" }, { action: "save-settings", preferences, userId: "forged" }, { action: "save-settings", preferences: { ...preferences, ownerId: "forged" } }, { action: "save-settings", preferences: { ...preferences, timezone: "a".repeat(101) } }, { action: "save-settings", preferences: { ...preferences, weekStart: 6 } }, { action: "save-settings", preferences: null }]) {
    assert.throws(() => parseAccountCommand(input));
  }
});

test("the look is optional on save, exact when given, and crosses desktop IPC only as booleans and known choices", () => {
  const look = { ...preferences, showMascot: false, appearance: "dark", showLevel: false } as const;
  assert.deepEqual(preferencesSchema.parse(look), look);
  assert.equal(preferencesSchema.parse(preferences).showMascot, undefined);
  for (const input of [{ ...preferences, showMascot: "false" }, { ...preferences, showMascot: null }, { ...preferences, appearance: "sepia" }, { ...preferences, appearance: "" }, { ...preferences, mascot: false }, { ...preferences, showLevel: "no" }]) {
    assert.equal(preferencesSchema.safeParse(input).success, false);
  }
  assert.deepEqual(parseAccountCommand({ action: "save-settings", preferences: look }), { action: "save-settings", preferences: look });
  assert.deepEqual(parseAccountCommand({ action: "save-settings", preferences: { ...preferences, appearance: "system" } }), { action: "save-settings", preferences: { ...preferences, appearance: "system" } });
  for (const input of [{ ...preferences, showMascot: 0 }, { ...preferences, appearance: "sepia" }, { ...preferences, theme: "dark" }, { ...preferences, showLevel: 1 }, { timezone: "UTC", showMascot: true }]) {
    assert.throws(() => parseAccountCommand({ action: "save-settings", preferences: input }));
  }
});
