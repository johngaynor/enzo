import { z } from "zod";
import { DaySchema, IdSchema, MomentSchema, TitleInputSchema } from "./api.ts";
import { DeliverableWithStateSchema } from "./deliverables.ts";

/**
 * A goal. Whether it is active, achieved, missed or dropped is worked out from
 * its days and never stored.
 */
export const GoalSchema = z.object({
  id: IdSchema,
  title: z.string(),
  why: z.string().nullable(),
  targetDate: DaySchema,
  droppedAt: MomentSchema.nullable(),
  achievedOn: DaySchema.nullable(),
});
export type Goal = z.infer<typeof GoalSchema>;

/** How a goal stands today. */
export const GoalStatusSchema = z.enum(["active", "achieved", "missed", "dropped"]);
export type GoalStatus = z.infer<typeof GoalStatusSchema>;

/** How many of a goal's deliverables are finished, out of all of them. */
export const GoalProgressSchema = z.object({
  finished: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
});
export type GoalProgress = z.infer<typeof GoalProgressSchema>;

/** A goal is off pace when one of its unfinished deliverables is overdue. */
export const GoalPaceSchema = z.enum(["on_pace", "off_pace"]);
export type GoalPace = z.infer<typeof GoalPaceSchema>;

/** A goal as the API lists it, with its status, progress and pace worked out at that moment. */
export const GoalWithStatusSchema = GoalSchema.extend({
  status: GoalStatusSchema,
  progress: GoalProgressSchema,
  /** `null` when the goal has no deliverables. */
  pace: GoalPaceSchema.nullable(),
});
export type GoalWithStatus = z.infer<typeof GoalWithStatusSchema>;

/** One time that a goal's target date was changed. */
export const GoalDateChangeSchema = z.object({
  id: IdSchema,
  goalId: IdSchema,
  oldDate: DaySchema,
  newDate: DaySchema,
  changedAt: MomentSchema,
});
export type GoalDateChange = z.infer<typeof GoalDateChangeSchema>;

/**
 * A goal as the API gives it alone, with its deliverables by start date and then
 * id, and each time its target date was changed, oldest first.
 */
export const GoalDetailSchema = GoalWithStatusSchema.extend({
  deliverables: z.array(DeliverableWithStateSchema),
  dateChanges: z.array(GoalDateChangeSchema),
});
export type GoalDetail = z.infer<typeof GoalDetailSchema>;

/** What is sent to create a goal. */
export const NewGoalSchema = z.object({
  title: TitleInputSchema,
  why: z.string().nullable().optional(),
  targetDate: DaySchema,
});
export type NewGoal = z.infer<typeof NewGoalSchema>;

/** What is sent to edit a goal. A field that is left out stays as it is, and `null` empties one. */
export const EditGoalSchema = NewGoalSchema.partial();
export type EditGoal = z.infer<typeof EditGoalSchema>;
