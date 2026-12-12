// Starts the reminder worker when the web server starts (not during builds).
// MOCHI_REMINDERS=off leaves it out, for example on a second server process.
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.MOCHI_REMINDERS !== "off") {
    const { startReminderWorker } = await import("./lib/reminder-worker");
    startReminderWorker();
  }
}
