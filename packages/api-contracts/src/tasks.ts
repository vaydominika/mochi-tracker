import { z } from "zod";
import { canonicalTimezone } from "./preferences";

export const categoryColors = ["matcha", "sakura", "taro", "sesame"] as const;
export const categoryIcons = ["home", "paw", "heart", "book", "work", "leaf"] as const;
export const categoryDraftSchema = z.object({ name: z.string().trim().min(1).max(60), color: z.enum(categoryColors), icon: z.enum(categoryIcons) }).strict();
export const categorySchema = categoryDraftSchema.extend({ id: z.uuid(), version: z.number().int().positive() });
export const taskDraftSchema = z.object({
  title: z.string().trim().min(1).max(200), notes: z.string().trim().max(4000), priority: z.enum(["low", "normal", "high"]),
  categoryId: z.uuid().nullable(), dueDate: z.iso.date().nullable(), dueTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).nullable(),
  timezone: z.string().max(100).refine((value) => canonicalTimezone(value) !== null).nullable(),
}).strict().superRefine((value, context) => {
  if ((!value.dueDate && (value.dueTime || value.timezone)) || (value.dueDate && !value.timezone)) {
    context.addIssue({ code: "custom", message: "A due date needs a timezone; a due time needs a date." });
  }
  if (value.dueDate && (value.dueDate < "1900-01-01" || value.dueDate > "2100-12-31")) {
    context.addIssue({ code: "custom", message: "Choose a due date between 1900 and 2100." });
  }
});
export type TaskDraft = z.infer<typeof taskDraftSchema>;
export type CategoryDraft = z.infer<typeof categoryDraftSchema>;
export type TaskCategory = z.infer<typeof categorySchema>;
export const taskStatuses = ["pending", "completed"] as const;
export type TaskStatus = (typeof taskStatuses)[number];
export const taskSchema = z.object({
  id: z.uuid(), title: z.string(), notes: z.string(), priority: z.enum(["low", "normal", "high"]),
  category: categorySchema.nullable(), version: z.number().int().positive(), archivedAt: z.iso.datetime().nullable(), createdAt: z.iso.datetime(),
  occurrence: z.object({ id: z.uuid(), dueDate: z.iso.date().nullable(), dueTime: z.string().nullable(), timezone: z.string().nullable(), dueAt: z.iso.datetime().nullable(), status: z.enum(taskStatuses), completedAt: z.iso.datetime().nullable() }).strict(),
}).strict();
export type TaskRecord = z.infer<typeof taskSchema>;
export const taskQuerySchema = z.object({
  search: z.string().trim().max(100), archived: z.boolean(), category: z.union([z.literal("all"), z.literal("none"), z.uuid()]),
  priority: z.enum(["all", "low", "normal", "high"]), schedule: z.enum(["all", "dated", "undated"]), status: z.enum(["all", ...taskStatuses]),
  sort: z.enum(["newest", "priority", "title"]), page: z.number().int().min(0).max(1000),
}).strict();
export type TaskQuery = z.infer<typeof taskQuerySchema>;
export const myDayLimit = 100;
const identity = { id: z.uuid(), version: z.number().int().positive() };
export const taskCommandSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("list-tasks"), query: taskQuerySchema }).strict(),
  z.object({ kind: z.literal("get-task"), id: z.uuid() }).strict(),
  z.object({ kind: z.literal("create-task"), commandId: z.uuid(), draft: taskDraftSchema }).strict(),
  z.object({ kind: z.literal("update-task"), ...identity, draft: taskDraftSchema }).strict(),
  z.object({ kind: z.literal("archive-task"), ...identity, archived: z.boolean() }).strict(),
  // Completion is occurrence state, not part of the task definition, so it is
  // idempotent by target state and neither needs nor changes the task version.
  z.object({ kind: z.literal("complete-task"), id: z.uuid(), completed: z.boolean() }).strict(),
  z.object({ kind: z.literal("delete-task"), ...identity }).strict(),
  // My Day is computed from the saved timezone on the server, never from a client clock.
  z.object({ kind: z.literal("my-day") }).strict(),
  // Moving a task keeps its local time and timezone and changes only the date.
  z.object({ kind: z.literal("reschedule-task"), ...identity, dueDate: z.iso.date().refine((value) => value >= "1900-01-01" && value <= "2100-12-31") }).strict(),
  z.object({ kind: z.literal("list-categories") }).strict(),
  z.object({ kind: z.literal("create-category"), commandId: z.uuid(), draft: categoryDraftSchema }).strict(),
  z.object({ kind: z.literal("update-category"), ...identity, draft: categoryDraftSchema }).strict(),
]);
export type TaskCommand = z.infer<typeof taskCommandSchema>;
export const taskResultSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("tasks"), tasks: z.array(taskSchema).max(30), total: z.number().int().nonnegative(), page: z.number().int(), pageSize: z.literal(30) }).strict(),
  z.object({ kind: z.literal("task"), task: taskSchema }).strict(),
  z.object({ kind: z.literal("categories"), categories: z.array(categorySchema).max(200) }).strict(),
  z.object({ kind: z.literal("category"), category: categorySchema }).strict(),
  z.object({ kind: z.literal("deleted") }).strict(),
  z.object({ kind: z.literal("my-day"), date: z.iso.date(), timezone: z.string(), today: z.array(taskSchema).max(myDayLimit), overdue: z.array(taskSchema).max(myDayLimit), overdueTotal: z.number().int().nonnegative() }).strict(),
]);
export type TaskResult = z.infer<typeof taskResultSchema>;
export type MyDay = Extract<TaskResult, { kind: "my-day" }>;
export class TaskActionError extends Error {
  constructor(message: string, public readonly code: string) { super(message); }
}
export const defaultTaskQuery: TaskQuery = { search: "", archived: false, category: "all", priority: "all", schedule: "all", status: "all", sort: "newest", page: 0 };
