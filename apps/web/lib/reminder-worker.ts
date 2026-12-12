import "server-only";
import { getDatabase } from "@mochi/db";
import { sweepReminders } from "./reminders";
import { refreshRepeats } from "./tasks";

// The reminder worker runs inside the web server, so phone reminders keep
// coming while the desktop app is closed. It never relies on a client clock.
const sweepEveryMs = 30000;
const repeatsEveryMs = 5 * 60000;
const tidyEveryMs = 6 * 3600000;
const state = globalThis as typeof globalThis & { mochiReminderWorker?: ReturnType<typeof setInterval> };

async function refreshRepeatingReminders() {
  // Repeats are made when tasks are read; make the next ones for tasks with reminders too.
  const owners = await getDatabase().task.findMany({ where: { archivedAt: null, repeatFrequency: { not: null }, reminders: { isEmpty: false } }, distinct: ["userId"], select: { userId: true }, take: 1000 });
  for (const { userId } of owners) { await refreshRepeats(userId); }
}

export function startReminderWorker(): void {
  if (state.mochiReminderWorker) { return; }
  let running = false;
  let lastRepeats = 0;
  let lastTidy = 0;
  const pass = async () => {
    if (running) { return; }
    running = true;
    try {
      const now = Date.now();
      if (now - lastRepeats >= repeatsEveryMs) { lastRepeats = now; await refreshRepeatingReminders(); }
      await sweepReminders();
      if (now - lastTidy >= tidyEveryMs) { lastTidy = now; await getDatabase().reminderDelivery.deleteMany({ where: { createdAt: { lt: new Date(now - 30 * 86400000) } } }); }
    } catch {
      // A database or network hiccup: the next pass tries again. Reminder content is never logged.
      console.warn("Mochi reminders: a pass did not finish; trying again shortly.");
    } finally { running = false; }
  };
  state.mochiReminderWorker = setInterval(() => { void pass(); }, sweepEveryMs);
  state.mochiReminderWorker.unref();
  setTimeout(() => { void pass(); }, 5000).unref();
}
