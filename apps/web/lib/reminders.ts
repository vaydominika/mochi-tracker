import "server-only";
import webPush from "web-push";
import { getDatabase, type Prisma } from "@mochi/db";
import type { DesktopReminder } from "@mochi/api-contracts";
import { isDue, reminderBody, reminderFireAt } from "./reminder-time";

type Db = ReturnType<typeof getDatabase> | Prisma.TransactionClient;
// A reminder that comes due while the server is down is still given if it is
// at most this late; older ones are let go rather than arriving long after.
export const reminderGraceMs = 15 * 60000;
const maxBeforeMs = 1440 * 60000;

export type DueReminder = { occurrenceId: string; userId: string; minutesBefore: number; title: string; body: string; taskId: string };

/** Reminders whose time has come for pending occurrences of live tasks. */
export async function dueReminders(db: Db, now: Date, userId?: string): Promise<DueReminder[]> {
  const day = (offset: number) => new Date(`${new Date(now.getTime() + offset * 86400000).toISOString().slice(0, 10)}T00:00:00Z`);
  const rows = await db.taskOccurrence.findMany({
    where: {
      ...(userId ? { userId } : {}), status: "pending", task: { archivedAt: null, reminders: { isEmpty: false } },
      OR: [{ dueAt: { gte: new Date(now.getTime() - reminderGraceMs), lte: new Date(now.getTime() + maxBeforeMs + reminderGraceMs) } }, { dueAt: null, dueDate: { gte: day(-2), lte: day(2) } }],
    },
    select: { id: true, userId: true, taskId: true, dueAt: true, dueDate: true, dueTime: true, timezone: true, task: { select: { title: true, reminders: true } } },
    take: 2000,
  });
  return rows.flatMap((row) => row.task.reminders.flatMap((minutesBefore) => {
    const fireAt = reminderFireAt(row, minutesBefore);
    return fireAt && isDue(fireAt, now, reminderGraceMs)
      ? [{ occurrenceId: row.id, userId: row.userId, taskId: row.taskId, minutesBefore, title: row.task.title, body: reminderBody(minutesBefore, row.dueAt ? row.dueTime : null) }]
      : [];
  }));
}

/** Records that a reminder was given on a channel; false when it already was. */
export async function claimDelivery(db: Db, reminder: DueReminder, channel: string): Promise<boolean> {
  const claimed = await db.reminderDelivery.createMany({ data: [{ userId: reminder.userId, occurrenceId: reminder.occurrenceId, minutesBefore: reminder.minutesBefore, channel }], skipDuplicates: true });
  return claimed.count > 0;
}

/** Reminders for one desktop app, each given to it only once. */
export async function desktopReminders(db: Db, userId: string, deviceId: string, now = new Date()): Promise<DesktopReminder[]> {
  const given: DesktopReminder[] = [];
  for (const reminder of await dueReminders(db, now, userId)) {
    if (given.length >= 50) { break; }
    if (await claimDelivery(db, reminder, `desktop:${deviceId}`)) { given.push({ id: `${reminder.occurrenceId}:${reminder.minutesBefore}`, title: reminder.title, body: reminder.body }); }
  }
  return given;
}

type Keys = { publicKey: string; privateKey: string };
let cachedKeys: Keys | null = null;
/** The server's push keys: from the environment, else made once and kept in the database. */
export async function pushKeys(db: Db = getDatabase()): Promise<Keys> {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) { return { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY }; }
  if (cachedKeys) { return cachedKeys; }
  let row = await db.pushKeys.findUnique({ where: { id: 1 } });
  if (!row) {
    const fresh = webPush.generateVAPIDKeys();
    await db.pushKeys.createMany({ data: [{ id: 1, publicKey: fresh.publicKey, privateKey: fresh.privateKey }], skipDuplicates: true });
    row = await db.pushKeys.findUniqueOrThrow({ where: { id: 1 } });
  }
  cachedKeys = { publicKey: row.publicKey, privateKey: row.privateKey };
  return cachedKeys;
}
function subject(): string {
  const origin = process.env.BETTER_AUTH_URL ?? "";
  return process.env.VAPID_SUBJECT ?? (origin.startsWith("https://") ? origin : "mailto:reminders@mochi.local");
}

export type PushDeviceRow = { id: string; endpoint: string; p256dh: string; auth: string };
export type PushOutcome = "sent" | "gone" | "failed";
/** Sends one small notification to one device. Content stays minimal: a title and a line. */
export async function sendPush(device: PushDeviceRow, message: { title: string; body: string; tag: string }, db: Db = getDatabase()): Promise<PushOutcome> {
  const keys = await pushKeys(db);
  try {
    await webPush.sendNotification({ endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } }, JSON.stringify({ ...message, url: "/" }),
      { vapidDetails: { subject: subject(), publicKey: keys.publicKey, privateKey: keys.privateKey }, TTL: 3600, urgency: "high", timeout: 10000 });
    return "sent";
  } catch (error) {
    const status = typeof error === "object" && error && "statusCode" in error ? Number(error.statusCode) : 0;
    // The browser has dropped this subscription: forget the device.
    return status === 404 || status === 410 ? "gone" : "failed";
  }
}

/** One pass of the reminder worker: push every due reminder to the owner's devices. */
export async function sweepReminders(now = new Date()): Promise<void> {
  const db = getDatabase();
  const due = await dueReminders(db, now);
  if (due.length === 0) { return; }
  const devices = await db.pushDevice.findMany({ where: { userId: { in: [...new Set(due.map((reminder) => reminder.userId))] } }, select: { id: true, userId: true, endpoint: true, p256dh: true, auth: true } });
  for (const reminder of due) {
    for (const device of devices.filter((row) => row.userId === reminder.userId)) {
      const channel = `push:${device.id}`;
      if (!await claimDelivery(db, reminder, channel)) { continue; }
      const outcome = await sendPush(device, { title: reminder.title, body: reminder.body, tag: `${reminder.occurrenceId}:${reminder.minutesBefore}` }, db);
      if (outcome === "sent") { await db.pushDevice.updateMany({ where: { id: device.id }, data: { lastSentAt: new Date() } }); }
      else if (outcome === "gone") { await db.pushDevice.deleteMany({ where: { id: device.id } }); }
      // A passing failure lets the next pass try again, while the reminder is still in its grace window.
      else { await db.reminderDelivery.deleteMany({ where: { occurrenceId: reminder.occurrenceId, minutesBefore: reminder.minutesBefore, channel } }); }
    }
  }
}
