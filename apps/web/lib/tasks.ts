import "server-only";
import { createHash } from "node:crypto";
import { getDatabase, type Prisma } from "@mochi/db";
import { Temporal } from "@js-temporal/polyfill";
import { canonicalTimezone, myDayLimit, taskResultSchema, type TaskCommand, type TaskResult } from "@mochi/api-contracts";
import { taskDue } from "./task-due";

export class TaskProblem extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) { super(message); }
}
const categorySelect = { id: true, name: true, color: true, icon: true, version: true } as const;
const taskSelect = { id: true, title: true, notes: true, priority: true, version: true, archivedAt: true, createdAt: true,
  category: { select: categorySelect }, occurrences: { where: { nominalKey: "once" }, take: 1, select: { id: true, dueDate: true, dueTime: true, timezone: true, dueAt: true, status: true, completedAt: true } },
} as const;
type SelectedTask = Prisma.TaskGetPayload<{ select: typeof taskSelect }>;
function publicTask(task: SelectedTask) {
  const occurrence = task.occurrences[0];
  if (!occurrence) { throw new Error("Task occurrence missing."); }
  return { id: task.id, title: task.title, notes: task.notes, priority: task.priority, category: task.category, version: task.version,
    archivedAt: task.archivedAt?.toISOString() ?? null, createdAt: task.createdAt.toISOString(),
    occurrence: { ...occurrence, dueDate: occurrence.dueDate?.toISOString().slice(0, 10) ?? null, dueAt: occurrence.dueAt?.toISOString() ?? null, completedAt: occurrence.completedAt?.toISOString() ?? null },
  };
}
// Timed tasks first in time order, then all-day ones, then by title for a stable list.
function byDueTime(left: SelectedTask, right: SelectedTask) {
  const a = left.occurrences[0]?.dueAt?.getTime() ?? Number.POSITIVE_INFINITY;
  const b = right.occurrences[0]?.dueAt?.getTime() ?? Number.POSITIVE_INFINITY;
  return a === b ? left.title.localeCompare(right.title) || left.id.localeCompare(right.id) : a - b;
}
function missing(): never { throw new TaskProblem(404, "NOT_FOUND", "This item is unavailable."); }
function stale(): never { throw new TaskProblem(409, "STALE", "Another change was saved. Reload this item before trying again."); }

export async function executeTaskCommand(userId: string, command: TaskCommand): Promise<TaskResult> {
  const result = await getDatabase().$transaction(async (tx) => {
    // Serialize owner mutations, including receipt claims, limits and stale checks.
    if (!command.kind.startsWith("list-") && command.kind !== "get-task" && command.kind !== "my-day") {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${userId} FOR UPDATE`;
    }
    const getTask = async (id: string) => {
      const task = await tx.task.findFirst({ where: { id, userId }, select: taskSelect });
      return task ?? missing();
    };
    if (command.kind === "list-categories") {
      return { kind: "categories", categories: await tx.category.findMany({ where: { userId }, select: categorySelect, orderBy: [{ name: "asc" }, { id: "asc" }], take: 200 }) };
    }
    if (command.kind === "list-tasks") {
      const query = command.query;
      const where: Prisma.TaskWhereInput = { userId, archivedAt: query.archived ? { not: null } : null };
      if (query.search) { where.OR = [{ title: { contains: query.search, mode: "insensitive" } }, { notes: { contains: query.search, mode: "insensitive" } }]; }
      if (query.category !== "all") { where.categoryId = query.category === "none" ? null : query.category; }
      if (query.priority !== "all") { where.priority = query.priority; }
      if (query.schedule !== "all" || query.status !== "all") {
        const occurrence: Prisma.TaskOccurrenceWhereInput = { nominalKey: "once" };
        if (query.schedule !== "all") { occurrence.dueDate = query.schedule === "dated" ? { not: null } : null; }
        if (query.status !== "all") { occurrence.status = query.status; }
        where.occurrences = { some: occurrence };
      }
      const orderBy: Prisma.TaskOrderByWithRelationInput[] = query.sort === "title" ? [{ title: "asc" }, { id: "asc" }] : query.sort === "priority" ? [{ priorityRank: "desc" }, { createdAt: "desc" }, { id: "asc" }] : [{ createdAt: "desc" }, { id: "asc" }];
      const [tasks, total] = await Promise.all([tx.task.findMany({ where, select: taskSelect, orderBy, take: 30, skip: query.page * 30 }), tx.task.count({ where })]);
      return { kind: "tasks", tasks: tasks.map(publicTask), total, page: query.page, pageSize: 30 };
    }
    if (command.kind === "my-day") {
      const settings = await tx.userSettings.findUnique({ where: { userId }, select: { timezone: true } });
      const timezone = canonicalTimezone(settings?.timezone ?? "UTC") ?? "UTC";
      const date = Temporal.Now.plainDateISO(timezone).toString();
      const day = new Date(`${date}T00:00:00Z`);
      const once = { nominalKey: "once" } as const;
      const overdueWhere: Prisma.TaskWhereInput = { userId, archivedAt: null, occurrences: { some: { ...once, status: "pending", dueDate: { lt: day } } } };
      const [today, overdue, overdueTotal] = await Promise.all([
        tx.task.findMany({ where: { userId, archivedAt: null, occurrences: { some: { ...once, dueDate: day } } }, select: taskSelect, orderBy: { createdAt: "asc" }, take: myDayLimit }),
        // Oldest waiting tasks first, so nothing slips further out of sight.
        tx.task.findMany({ where: overdueWhere, select: taskSelect, orderBy: { createdAt: "asc" }, take: myDayLimit }),
        tx.task.count({ where: overdueWhere }),
      ]);
      overdue.sort((left, right) => (left.occurrences[0]!.dueDate!.getTime() - right.occurrences[0]!.dueDate!.getTime()) || byDueTime(left, right));
      return { kind: "my-day", date, timezone, today: today.sort(byDueTime).map(publicTask), overdue: overdue.map(publicTask), overdueTotal };
    }
    if (command.kind === "get-task") { return { kind: "task", task: publicTask(await getTask(command.id)) }; }

    if (command.kind === "create-task" || command.kind === "create-category") {
      const digest = createHash("sha256").update(JSON.stringify({ kind: command.kind, draft: command.draft })).digest("hex");
      const receipt = await tx.taskCommandReceipt.findUnique({ where: { userId_commandId: { userId, commandId: command.commandId } } });
      if (receipt) {
        if (receipt.kind !== command.kind) { throw new TaskProblem(409, "COMMAND_REUSED", "This save was already used for a different item."); }
        if (!receipt.resourceId) { throw new TaskProblem(410, "DELETED", "This item was permanently deleted. Start a new item."); }
        if (receipt.digest !== digest) { throw new TaskProblem(409, "COMMAND_REUSED", "This save was already used for different details. Start a new item."); }
        if (command.kind === "create-task") { return { kind: "task", task: publicTask(await getTask(receipt.resourceId)) }; }
        const category = await tx.category.findFirst({ where: { id: receipt.resourceId, userId }, select: categorySelect });
        return { kind: "category", category: category ?? missing() };
      }
      if (command.kind === "create-category") {
        if (await tx.category.count({ where: { userId } }) >= 200) { throw new TaskProblem(422, "LIMIT", "You can keep up to 200 categories."); }
        const category = await tx.category.create({ data: { userId, ...command.draft }, select: categorySelect });
        await tx.taskCommandReceipt.create({ data: { userId, commandId: command.commandId, kind: command.kind, digest, resourceId: category.id } });
        return { kind: "category", category };
      }
      if (await tx.task.count({ where: { userId } }) >= 5000) { throw new TaskProblem(422, "LIMIT", "You can keep up to 5,000 tasks, including archived tasks."); }
    }
    if (command.kind === "update-category") {
      const category = await tx.category.findFirst({ where: { id: command.id, userId }, select: categorySelect });
      if (!category) { missing(); }
      if (category.version !== command.version) { stale(); }
      const updated = await tx.category.update({ where: { id: command.id, userId, version: command.version }, data: { ...command.draft, version: { increment: 1 } }, select: categorySelect });
      return { kind: "category", category: updated };
    }
    if (command.kind === "create-task" || command.kind === "update-task") {
      const draft = command.draft;
      if (draft.categoryId && !await tx.category.findFirst({ where: { id: draft.categoryId, userId }, select: { id: true } })) { missing(); }
      let due: ReturnType<typeof taskDue>;
      try { due = taskDue(draft); }
      catch { throw new TaskProblem(400, "INVALID_TIME", "This local time is missing or repeated because the clocks change. Choose another time."); }
      const data = { title: draft.title, notes: draft.notes, priority: draft.priority, priorityRank: draft.priority === "high" ? 2 : draft.priority === "low" ? 0 : 1, categoryId: draft.categoryId };
      if (command.kind === "create-task") {
        const task = await tx.task.create({ data: { userId, ...data, occurrences: { create: due } }, select: taskSelect });
        const digest = createHash("sha256").update(JSON.stringify({ kind: command.kind, draft })).digest("hex");
        await tx.taskCommandReceipt.create({ data: { userId, commandId: command.commandId, kind: command.kind, digest, resourceId: task.id } });
        return { kind: "task", task: publicTask(task) };
      }
      const current = await getTask(command.id);
      if (current.version !== command.version) { stale(); }
      await tx.task.update({ where: { id: command.id, userId, version: command.version }, data: { ...data, version: { increment: 1 } } });
      await tx.taskOccurrence.update({ where: { taskId_nominalKey: { taskId: command.id, nominalKey: "once" }, userId }, data: due });
      return { kind: "task", task: publicTask(await getTask(command.id)) };
    }
    const current = await getTask(command.id);
    if (command.kind === "complete-task") {
      // Idempotent by target state: a repeated or concurrent request keeps the
      // first completion time instead of creating or moving a completion.
      const status = command.completed ? "completed" : "pending";
      if (current.occurrences[0]?.status === status) { return { kind: "task", task: publicTask(current) }; }
      await tx.taskOccurrence.update({ where: { taskId_nominalKey: { taskId: command.id, nominalKey: "once" }, userId }, data: { status, completedAt: command.completed ? new Date() : null } });
      return { kind: "task", task: publicTask(await getTask(command.id)) };
    }
    if (command.kind === "reschedule-task") {
      if (current.version !== command.version) { stale(); }
      const occurrence = current.occurrences[0]!;
      let timezone = occurrence.timezone;
      if (!timezone) {
        const settings = await tx.userSettings.findUnique({ where: { userId }, select: { timezone: true } });
        timezone = settings?.timezone ?? "UTC";
      }
      let due: ReturnType<typeof taskDue>;
      try { due = taskDue({ title: current.title, notes: current.notes, priority: "normal", categoryId: null, dueDate: command.dueDate, dueTime: occurrence.dueTime, timezone }); }
      catch { throw new TaskProblem(400, "INVALID_TIME", "This local time is missing or repeated on that day because the clocks change. Edit the task to choose another time."); }
      await tx.task.update({ where: { id: command.id, userId, version: command.version }, data: { version: { increment: 1 } } });
      await tx.taskOccurrence.update({ where: { taskId_nominalKey: { taskId: command.id, nominalKey: "once" }, userId }, data: due });
      return { kind: "task", task: publicTask(await getTask(command.id)) };
    }
    if (command.kind === "archive-task") {
      if (Boolean(current.archivedAt) === command.archived) { return { kind: "task", task: publicTask(current) }; }
      if (current.version !== command.version) { stale(); }
      const task = await tx.task.update({ where: { id: command.id, userId, version: command.version }, data: { archivedAt: command.archived ? new Date() : null, version: { increment: 1 } }, select: taskSelect });
      return { kind: "task", task: publicTask(task) };
    }
    if (current.version !== command.version) { stale(); }
    // Physical deletion cascades the task's occurrences/history. No content or
    // task identifier remains in the receipt, but retries cannot resurrect it.
    await tx.taskCommandReceipt.updateMany({ where: { userId, kind: "create-task", resourceId: command.id }, data: { resourceId: null, digest: "deleted" } });
    await tx.task.delete({ where: { id: command.id, userId, version: command.version } });
    return { kind: "deleted" };
  }, { timeout: 10000 });
  return taskResultSchema.parse(result);
}
