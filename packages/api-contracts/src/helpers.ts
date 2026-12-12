import { z } from "zod";

// Little checklists inside a task (TSK-07). Steps belong to the task, so a
// grocery list stays with "Groceries"; ticking one never finishes the task.
export const stepLimit = 30;
export const stepDraftSchema = z.object({ id: z.uuid().optional(), title: z.string().trim().min(1).max(200), done: z.boolean() }).strict();
export const stepSchema = z.object({ id: z.uuid(), title: z.string(), done: z.boolean() }).strict();
export type StepDraft = z.infer<typeof stepDraftSchema>;
export type TaskStep = z.infer<typeof stepSchema>;

// Reminders (NTF-03/04): minutes before a task is due. An all-day task has no
// clock time, so its reminders count back from 09:00 on its day.
export const reminderChoices = [0, 5, 10, 15, 30, 60, 120, 1440] as const;
export const reminderLimit = 3;
export const allDayReminderTime = "09:00";
export function reminderLabel(minutes: number, timed: boolean): string {
  if (!timed) { return minutes === 0 ? "On the day, at 9:00" : minutes === 1440 ? "The day before, at 9:00" : `${minutes} minutes before 9:00`; }
  if (minutes === 0) { return "At the time"; }
  if (minutes === 1440) { return "1 day before"; }
  if (minutes >= 60) { return `${minutes / 60} hour${minutes === 60 ? "" : "s"} before`; }
  return `${minutes} min before`;
}
// A browser's push subscription, as PushSubscription.toJSON() gives it.
export const pushSubscriptionSchema = z.object({
  endpoint: z.url({ protocol: /^https$/ }).max(2048),
  keys: z.object({ p256dh: z.string().min(1).max(200).regex(/^[A-Za-z0-9_-]+=*$/), auth: z.string().min(1).max(100).regex(/^[A-Za-z0-9_-]+=*$/) }).strict(),
}).strict();
export type PushSubscriptionInput = z.infer<typeof pushSubscriptionSchema>;
export const pushDeviceLimit = 20;
// One nudge for the desktop app to show while it is running.
export const desktopReminderSchema = z.object({ id: z.string().max(200), title: z.string(), body: z.string() }).strict();
export type DesktopReminder = z.infer<typeof desktopReminderSchema>;

// Stickies: quick notes for thoughts that are not tasks yet.
export const stickyColors = ["lemon", "sakura", "matcha", "taro"] as const;
export const stickyLimit = 200;
export const stickyDraftSchema = z.object({ text: z.string().trim().min(1).max(2000), color: z.enum(stickyColors) }).strict();
export const stickySchema = stickyDraftSchema.extend({ id: z.uuid(), version: z.number().int().positive(), updatedAt: z.iso.datetime() }).strict();
export type StickyDraft = z.infer<typeof stickyDraftSchema>;
export type Sticky = z.infer<typeof stickySchema>;

// The weekly look back: what was finished in one week, and the points it earned.
export const weekFinishedLimit = 200;
export const weekSchema = z.object({
  from: z.iso.date(), to: z.iso.date(), weeksAgo: z.number().int().min(0).max(52), timezone: z.string(),
  days: z.array(z.object({ date: z.iso.date(), done: z.number().int().nonnegative(), points: z.number().int().nonnegative() }).strict()).length(7),
  finished: z.array(z.object({ taskId: z.uuid(), title: z.string(), date: z.iso.date(), completedAt: z.iso.datetime(), points: z.number().int().nonnegative(), categoryColor: z.string().nullable() }).strict()).max(weekFinishedLimit),
  total: z.number().int().nonnegative(), points: z.number().int().nonnegative(),
}).strict();
export type WeekOverview = z.infer<typeof weekSchema>;
