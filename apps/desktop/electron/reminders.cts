import { app, Notification, type BrowserWindow } from "electron";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Desktop reminders (NTF-02): while Mochi runs, the main process asks the
// server every half minute for reminders that are due and not yet shown on
// this computer, and shows each as a native notification. The server keeps
// count per device, so a reminder is shown here once even after a restart.
const everyMs = 30000;
type Reminder = { id: string; title: string; body: string };
export type ReminderSource = (deviceId: string) => Promise<Reminder[] | null>;

function deviceId(): string {
  const directory = app.getPath("userData");
  const file = join(directory, "reminder-device.json");
  try {
    const stored: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (stored && typeof stored === "object" && "id" in stored && typeof stored.id === "string" && /^[0-9a-f-]{36}$/u.test(stored.id)) { return stored.id; }
  } catch { /* First run: make a new id below. */ }
  const id = randomUUID();
  mkdirSync(directory, { recursive: true });
  writeFileSync(file, JSON.stringify({ id }), { mode: 0o600 });
  return id;
}

export function showReminder(reminder: { title: string; body: string }, window: () => BrowserWindow | null): boolean {
  if (!Notification.isSupported()) { return false; }
  const notification = new Notification({ title: reminder.title.slice(0, 200), body: reminder.body.slice(0, 200), silent: false });
  notification.on("click", () => { const main = window(); if (main) { if (main.isMinimized()) { main.restore(); } main.show(); main.focus(); } });
  notification.show();
  return true;
}

export function startDesktopReminders(source: ReminderSource, window: () => BrowserWindow | null): void {
  const id = deviceId();
  let running = false;
  const pass = async () => {
    if (running) { return; }
    running = true;
    try {
      for (const reminder of (await source(id)) ?? []) { showReminder(reminder, window); }
    } catch { /* Offline or signed out: try again next time. */ } finally { running = false; }
  };
  setInterval(() => { void pass(); }, everyMs).unref();
  setTimeout(() => { void pass(); }, 5000).unref();
}
