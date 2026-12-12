import "server-only";
import { createHash } from "node:crypto";
import { Temporal } from "@js-temporal/polyfill";
import type { Prisma } from "@mochi/db";
import { canonicalTimezone, pushDeviceLimit, stickyLimit, weekFinishedLimit, type Sticky, type TaskCommand, type TaskResult, type WeekOverview } from "@mochi/api-contracts";
import { desktopReminders, pushKeys } from "./reminders";
import { TaskProblem } from "./task-problem";

// The little helpers beside tasks: stickies, the weekly look back and the
// device side of reminders. Every query is scoped to the signed-in owner.
type Tx = Prisma.TransactionClient;
const helperKinds = ["list-stickies", "create-sticky", "update-sticky", "delete-sticky", "my-week", "push-status", "subscribe-push", "unsubscribe-push", "desktop-reminders"] as const;
type HelperCommand = Extract<TaskCommand, { kind: (typeof helperKinds)[number] }>;
export function isHelperCommand(command: TaskCommand): command is HelperCommand { return (helperKinds as readonly string[]).includes(command.kind); }

const stickySelect = { id: true, text: true, color: true, version: true, updatedAt: true } as const;
function publicSticky(row: { id: string; text: string; color: string; version: number; updatedAt: Date }): Sticky {
  return { id: row.id, text: row.text, color: row.color as Sticky["color"], version: row.version, updatedAt: row.updatedAt.toISOString() };
}
const goneSticky = (): never => { throw new TaskProblem(404, "NOT_FOUND", "This sticky is unavailable."); };

async function weekOverview(tx: Tx, userId: string, weeksAgo: number): Promise<WeekOverview> {
  const settings = await tx.userSettings.findUnique({ where: { userId }, select: { timezone: true, weekStart: true } });
  const timezone = canonicalTimezone(settings?.timezone ?? "UTC") ?? "UTC";
  // Settings keep 0 for Sunday; Temporal counts Monday as 1 and Sunday as 7.
  const firstDay = settings?.weekStart === 0 ? 7 : 1;
  const today = Temporal.Now.plainDateISO(timezone);
  const start = today.subtract({ days: (today.dayOfWeek - firstDay + 7) % 7 + 7 * weeksAgo });
  const dates = Array.from({ length: 7 }, (_, index) => start.add({ days: index }).toString());
  const from = new Date(start.toZonedDateTime(timezone).epochMilliseconds);
  const to = new Date(start.add({ days: 7 }).toZonedDateTime(timezone).epochMilliseconds);
  const rows = await tx.taskOccurrence.findMany({
    where: { userId, status: "completed", completedAt: { gte: from, lt: to } },
    select: { completedAt: true, points: true, task: { select: { id: true, title: true, category: { select: { color: true } } } } },
    orderBy: [{ completedAt: "desc" }, { id: "asc" }], take: 5000,
  });
  const localDay = (instant: Date) => Temporal.Instant.fromEpochMilliseconds(instant.getTime()).toZonedDateTimeISO(timezone).toPlainDate().toString();
  const days = dates.map((date) => ({ date, done: 0, points: 0 }));
  for (const row of rows) {
    const entry = days.find((day) => day.date === localDay(row.completedAt!));
    if (entry) { entry.done += 1; entry.points += row.points; }
  }
  return {
    from: dates[0]!, to: dates[6]!, weeksAgo, timezone, days,
    finished: rows.slice(0, weekFinishedLimit).map((row) => ({ taskId: row.task.id, title: row.task.title, date: localDay(row.completedAt!), completedAt: row.completedAt!.toISOString(), points: row.points, categoryColor: row.task.category?.color ?? null })),
    total: rows.length, points: days.reduce((sum, day) => sum + day.points, 0),
  };
}

export async function executeHelperCommand(tx: Tx, userId: string, command: HelperCommand): Promise<TaskResult> {
  switch (command.kind) {
    case "list-stickies": {
      const rows = await tx.sticky.findMany({ where: { userId }, select: stickySelect, orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: stickyLimit });
      return { kind: "stickies", stickies: rows.map(publicSticky) };
    }
    case "create-sticky": {
      // A retried save returns the sticky it made the first time.
      const digest = createHash("sha256").update(JSON.stringify({ kind: command.kind, draft: command.draft })).digest("hex");
      const receipt = await tx.taskCommandReceipt.findUnique({ where: { userId_commandId: { userId, commandId: command.commandId } } });
      if (receipt) {
        if (receipt.kind !== command.kind || (receipt.resourceId && receipt.digest !== digest)) { throw new TaskProblem(409, "COMMAND_REUSED", "This save was already used for something else. Start a new sticky."); }
        const existing = receipt.resourceId ? await tx.sticky.findFirst({ where: { id: receipt.resourceId, userId }, select: stickySelect }) : null;
        return { kind: "sticky", sticky: publicSticky(existing ?? goneSticky()) };
      }
      if (await tx.sticky.count({ where: { userId } }) >= stickyLimit) { throw new TaskProblem(422, "LIMIT", "You can keep up to 200 stickies. Tidy a few away first."); }
      const sticky = await tx.sticky.create({ data: { userId, ...command.draft }, select: stickySelect });
      await tx.taskCommandReceipt.create({ data: { userId, commandId: command.commandId, kind: command.kind, digest, resourceId: sticky.id } });
      return { kind: "sticky", sticky: publicSticky(sticky) };
    }
    case "update-sticky": case "delete-sticky": {
      const current = await tx.sticky.findFirst({ where: { id: command.id, userId }, select: stickySelect }) ?? goneSticky();
      if (current.version !== command.version) { throw new TaskProblem(409, "STALE", "This sticky was changed somewhere else. Reload to see the latest."); }
      if (command.kind === "delete-sticky") {
        await tx.taskCommandReceipt.updateMany({ where: { userId, kind: "create-sticky", resourceId: command.id }, data: { resourceId: null, digest: "deleted" } });
        await tx.sticky.delete({ where: { id: command.id, userId } });
        return { kind: "deleted" };
      }
      const sticky = await tx.sticky.update({ where: { id: command.id, userId, version: command.version }, data: { ...command.draft, version: { increment: 1 } }, select: stickySelect });
      return { kind: "sticky", sticky: publicSticky(sticky) };
    }
    case "my-week": return { kind: "week", week: await weekOverview(tx, userId, command.weeksAgo) };
    case "push-status": case "subscribe-push": case "unsubscribe-push": {
      if (command.kind === "subscribe-push") {
        const { endpoint, keys } = command.subscription;
        const known = await tx.pushDevice.findUnique({ where: { endpoint }, select: { userId: true } });
        if (!known && await tx.pushDevice.count({ where: { userId } }) >= pushDeviceLimit) { throw new TaskProblem(422, "LIMIT", "Reminders are on for 20 devices already. Turn them off on one you no longer use."); }
        // A browser belongs to whoever turns reminders on in it now.
        await tx.pushDevice.upsert({ where: { endpoint }, create: { userId, endpoint, p256dh: keys.p256dh, auth: keys.auth, label: command.label }, update: { userId, p256dh: keys.p256dh, auth: keys.auth, label: command.label } });
      }
      if (command.kind === "unsubscribe-push") { await tx.pushDevice.deleteMany({ where: { userId, endpoint: command.endpoint } }); }
      const endpoint = command.kind === "push-status" ? command.endpoint : command.kind === "subscribe-push" ? command.subscription.endpoint : null;
      const [devices, subscribed] = await Promise.all([
        tx.pushDevice.count({ where: { userId } }),
        endpoint ? tx.pushDevice.count({ where: { userId, endpoint } }) : Promise.resolve(0),
      ]);
      let publicKey: string | null = null;
      try { publicKey = (await pushKeys(tx)).publicKey; } catch { publicKey = null; }
      return { kind: "push", publicKey, subscribed: subscribed > 0, devices };
    }
    case "desktop-reminders": return { kind: "reminders", reminders: await desktopReminders(tx, userId, command.deviceId) };
  }
}
