import "server-only";
import { getDatabase } from "@mochi/db";
import type { TaskResult } from "@mochi/api-contracts";
import { pushKeys, sendPush } from "./reminders";
import { TaskProblem } from "./task-problem";

/** Sends a sample reminder to one of the owner's own devices. */
export async function sendTestPush(userId: string, endpoint: string): Promise<TaskResult> {
  const db = getDatabase();
  const device = await db.pushDevice.findFirst({ where: { userId, endpoint }, select: { id: true, endpoint: true, p256dh: true, auth: true } });
  if (!device) { throw new TaskProblem(404, "NOT_FOUND", "Reminders are not on for this device. Turn them on first."); }
  const outcome = await sendPush(device, { title: "Mochi says hello", body: "Reminders are working on this device.", tag: "mochi-test" });
  if (outcome === "gone") {
    await db.pushDevice.deleteMany({ where: { id: device.id } });
    throw new TaskProblem(410, "PUSH_GONE", "This device stopped accepting reminders. Turn them on again.");
  }
  if (outcome === "failed") { throw new TaskProblem(502, "PUSH_FAILED", "Mochi couldn’t reach this device’s notification service. Try again in a moment."); }
  await db.pushDevice.updateMany({ where: { id: device.id }, data: { lastSentAt: new Date() } });
  const devices = await db.pushDevice.count({ where: { userId } });
  return { kind: "push", publicKey: (await pushKeys(db)).publicKey, subscribed: true, devices };
}
