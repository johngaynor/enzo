import { z } from "zod";
import { DaySchema, IdSchema, MomentSchema, TitleInputSchema } from "./api.ts";
import type { Day } from "./days.ts";
import { TaskWithHistorySchema } from "./tasks.ts";

/** A deliverable: one thing to finish on the way to a goal. */
export const DeliverableSchema = z.object({
  id: IdSchema,
  goalId: IdSchema,
  title: z.string(),
  startDate: DaySchema,
  dueDate: DaySchema,
  finishedOn: DaySchema.nullable(),
  notes: z.string().nullable(),
});
export type Deliverable = z.infer<typeof DeliverableSchema>;

/** How a deliverable stands today. */
export const DeliverableStateSchema = z.enum(["upcoming", "in_progress", "overdue", "finished"]);
export type DeliverableState = z.infer<typeof DeliverableStateSchema>;

/** A deliverable as the API gives it, with what is worked out about it at that moment. */
export const DeliverableWithStateSchema = DeliverableSchema.extend({
  state: DeliverableStateSchema,
  /** Whether it is due later than its goal's target date, which is allowed. */
  dueAfterGoalTarget: z.boolean(),
  /** The day it was due before its due date last changed, or `null` if it never did. */
  movedFrom: DaySchema.nullable(),
});
export type DeliverableWithState = z.infer<typeof DeliverableWithStateSchema>;

/** One time that a deliverable's due date was changed. */
export const DeliverableDateChangeSchema = z.object({
  id: IdSchema,
  deliverableId: IdSchema,
  oldDate: DaySchema,
  newDate: DaySchema,
  changedAt: MomentSchema,
});
export type DeliverableDateChange = z.infer<typeof DeliverableDateChangeSchema>;

/**
 * A deliverable as the API gives it alone, with each time its due date was
 * changed, oldest first, and its tasks: those with a day first, by day and then
 * by their order in it, and then the unplanned ones in their order.
 */
export const DeliverableDetailSchema = DeliverableWithStateSchema.extend({
  dateChanges: z.array(DeliverableDateChangeSchema),
  tasks: z.array(TaskWithHistorySchema),
});
export type DeliverableDetail = z.infer<typeof DeliverableDetailSchema>;

// Zod refuses `partial` on an object that has a check across fields, so the
// check on the dates is added to each input at the end.
const DeliverableInputSchema = z.object({
  title: TitleInputSchema,
  goalId: IdSchema,
  startDate: DaySchema,
  dueDate: DaySchema,
  notes: z.string().nullable().optional(),
});

/** Days written as YYYY-MM-DD sort as text. With only one of the two there is nothing to compare. */
export function isDueOnOrAfterStart(input: { startDate?: Day; dueDate?: Day }): boolean {
  return (
    input.startDate === undefined || input.dueDate === undefined || input.dueDate >= input.startDate
  );
}

/** What a person is told when the two dates don't fit. */
export const DUE_BEFORE_START = "The due date can't be before the start date";

// Each schema gets an object of its own, since Zod empties the message of the one it is given.
const dueBeforeStartIssue = () => ({ path: ["dueDate"], message: DUE_BEFORE_START });

/** What is sent to create a deliverable. */
export const NewDeliverableSchema = DeliverableInputSchema.refine(
  isDueOnOrAfterStart,
  dueBeforeStartIssue(),
);
export type NewDeliverable = z.infer<typeof NewDeliverableSchema>;

/**
 * What is sent to edit a deliverable. A field that is left out stays as it is,
 * and `null` empties one. An edit of only one date can't be checked against the
 * other here. The server checks it against the saved one, and answers 409 with
 * the code `due_before_start` if the two don't fit.
 */
export const EditDeliverableSchema = DeliverableInputSchema.partial().refine(
  isDueOnOrAfterStart,
  dueBeforeStartIssue(),
);
export type EditDeliverable = z.infer<typeof EditDeliverableSchema>;
