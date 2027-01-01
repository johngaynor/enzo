import { z } from "zod";
import { DaySchema, IdSchema, MomentSchema, TitleInputSchema } from "./api.ts";

/** A task. With no `day` it is unplanned. `doneOn` is the day it counts for. */
export const TaskSchema = z.object({
  id: IdSchema,
  title: z.string(),
  day: DaySchema.nullable(),
  deliverableId: IdSchema.nullable(),
  doneOn: DaySchema.nullable(),
  /** Its place within its day, from 0. Two tasks may share one. */
  position: z.number().int().nonnegative(),
});
export type Task = z.infer<typeof TaskSchema>;

/**
 * One time that a task went from one day to another. One of the two days may
 * be empty, for a task that was unplanned before or after, and never both.
 */
export const TaskMoveSchema = z.object({
  id: IdSchema,
  taskId: IdSchema,
  fromDay: DaySchema.nullable(),
  toDay: DaySchema.nullable(),
  // The database lists these too, in apps/server/src/db/schema.ts.
  reason: z.enum(["carry_over", "by_hand"]),
  movedAt: MomentSchema,
});
export type TaskMove = z.infer<typeof TaskMoveSchema>;

/** A task as the API gives it, with what is worked out from its task moves. */
export const TaskWithHistorySchema = TaskSchema.extend({
  /** How many times it was carried over to the next day. */
  carryOverCount: z.number().int().nonnegative(),
  /** The day it was last moved from by hand, or `null` if it never left one that way. */
  movedFrom: DaySchema.nullable(),
});
export type TaskWithHistory = z.infer<typeof TaskWithHistorySchema>;

/**
 * A task as one day's list shows it. `carryOverCount` and `movedFrom` are as
 * they were on that day, before it was carried over from it. The other fields are
 * as they are now, so `day` is a later one for a task that was carried over.
 */
export const DayTaskSchema = TaskWithHistorySchema.extend({
  /** `moved` is for a task carried over from the day that can't count for it any more. */
  state: z.enum(["open", "done", "moved"]),
});
export type DayTask = z.infer<typeof DayTaskSchema>;

/**
 * What GET /api/days/:day answers: one day's list as that day sees it, which is
 * the tasks planned for it and those carried over from it, by position and then id.
 */
export const DayListSchema = z.object({
  day: DaySchema,
  /** Whether the day can still be changed, which it can until noon the next day. */
  isOpen: z.boolean(),
  tasks: z.array(DayTaskSchema),
});
export type DayList = z.infer<typeof DayListSchema>;

/** What is sent to create a task. */
export const NewTaskSchema = z.object({
  title: TitleInputSchema,
  day: DaySchema.nullable().optional(),
  deliverableId: IdSchema.nullable().optional(),
});
export type NewTask = z.infer<typeof NewTaskSchema>;

/** What is sent to edit a task. A field that is left out stays as it is, and `null` empties one. */
export const EditTaskSchema = NewTaskSchema.partial();
export type EditTask = z.infer<typeof EditTaskSchema>;

/**
 * What is sent to complete or reopen a task: the day whose list it was done on.
 * The day can be left out, and so can the whole body, which Fastify checks as
 * `null`. The server answers 409 with the code `day_frozen` if that day is
 * frozen, and with `task_not_on_day` if its list doesn't have the task.
 */
export const CheckOffTaskSchema = z.object({ day: DaySchema.optional() }).nullish();
export type CheckOffTask = z.infer<typeof CheckOffTaskSchema>;

/**
 * What is sent to put a day's tasks in order: the ids of all of them, done ones
 * too, first to last. The server checks them against the saved ones, and answers
 * 409 with the code `day_tasks_changed` if they aren't the same tasks. A frozen
 * day can't be reordered, and answers 409 with the code `day_frozen`.
 */
export const ReorderTasksSchema = z.object({
  day: DaySchema,
  taskIds: z
    .array(IdSchema)
    .refine((ids) => new Set(ids).size === ids.length, "A task can be in the list only once"),
});
export type ReorderTasks = z.infer<typeof ReorderTasksSchema>;
