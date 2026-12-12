import { z } from "zod";

export function canonicalTimezone(value: string): string | null {
  // Named zones only: a fixed offset cannot preserve local calendar intent at DST.
  if (value.length > 100 || !/^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)*$/.test(value)) { return null; }
  try { return new Intl.DateTimeFormat("en", { timeZone: value }).resolvedOptions().timeZone; }
  catch { return null; }
}

export const appearanceSchema = z.enum(["system", "light", "dark"]);
export type Appearance = z.infer<typeof appearanceSchema>;

/** The look of the space: synced per account (PLT-06, SYS-06). Omitted fields keep their saved value. */
export const lookSchema = z.object({ showMascot: z.boolean(), appearance: appearanceSchema });
export type Look = z.infer<typeof lookSchema>;
export const defaultLook: Look = { showMascot: true, appearance: "system" };

export const preferencesSchema = z.object({
  timezone: z.string().trim().min(1).max(100).refine((value) => canonicalTimezone(value) !== null, "Choose a valid timezone.").transform((value) => canonicalTimezone(value)!),
  weekStart: z.union([z.literal(0), z.literal(1)]),
  dateFormat: z.enum(["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"]),
  showMascot: lookSchema.shape.showMascot.optional(),
  appearance: appearanceSchema.optional(),
  // Points and levels on My Day; omitted keeps the saved value.
  showLevel: z.boolean().optional(),
}).strict();
export type Preferences = z.infer<typeof preferencesSchema>;
export const accountSettingsSchema = preferencesSchema.extend({ ...lookSchema.shape, showLevel: z.boolean(), onboardingCompletedAt: z.iso.datetime() });
export const settingsResponseSchema = z.object({ settings: accountSettingsSchema.nullable() }).strict();
export type AccountSettings = z.infer<typeof accountSettingsSchema>;

export function suggestedPreferences(): Preferences {
  let timezone = "UTC";
  try { timezone = canonicalTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone) ?? "UTC"; }
  catch { /* A device without timezone data can still finish setup. */ }
  return { timezone, weekStart: 1, dateFormat: "DD/MM/YYYY" };
}

/** Calendar date formatting is independent of the English interface language. */
export function formatPreferenceDate(instant: Date, preferences: Preferences): string {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: preferences.timezone, day: "2-digit", month: "2-digit", year: "numeric" }).formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((value) => value.type === type)!.value;
  const day = part("day"), month = part("month"), year = part("year");
  switch (preferences.dateFormat) {
    case "DD/MM/YYYY": return `${day}/${month}/${year}`;
    case "MM/DD/YYYY": return `${month}/${day}/${year}`;
    case "YYYY-MM-DD": return `${year}-${month}-${day}`;
  }
}

export function formatPreferenceTime(instant: Date, preferences: Preferences): string {
  return new Intl.DateTimeFormat(preferences.dateFormat === "MM/DD/YYYY" ? "en-US" : "en-GB", {
    timeZone: preferences.timezone, hour: "2-digit", minute: "2-digit",
  }).format(instant);
}
