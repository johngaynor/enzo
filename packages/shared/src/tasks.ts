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
