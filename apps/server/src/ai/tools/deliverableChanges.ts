import {
  type Deliverable,
  dayOf,
  type EditDeliverable,
  EditDeliverableSchema,
  IdSchema,
  NewDeliverableSchema,
  shortDay,
} from "@enzo/shared";
import { z } from "zod";
import {
  deliverableOrRefuse,
  refuseDeliverableEdit,
  refuseNewDeliverable,
} from "../../changes/deliverables.ts";
import { goalOrRefuse } from "../../changes/goals.ts";
import type { Queryable } from "../../db/open.ts";
import { ConflictError } from "../../domain/errors.ts";
import { changedFields, type EditPart, editSummary } from "./proposals.ts";
import { type ChatTool, defineChatTool, PROPOSED } from "./tool.ts";

const id = IdSchema.describe("The deliverable's id, from get_goal");

const statusOf = (db: Queryable, deliverableId: number) =>
  `Proposing a change to ${deliverableOrRefuse(db, deliverableId).deliverable.title}`;

/** An edit for a person, given only the fields that it changes, or a refusal when there are none. */
function summaryOfEdit(
  db: Queryable,
  deliverable: Deliverable,
  edit: EditDeliverable,
  now: Date,
): string {
  const { title, goalId, notes } = edit;
  const { startDate = deliverable.startDate, dueDate = deliverable.dueDate } = edit;
  const named = `the deliverable "${deliverable.title}"`;
  const parts: EditPart[] = [];
  if (title !== undefined) {
    parts.push({ first: `Rename ${named} to "${title}"`, later: `rename it to "${title}"` });
  }
  if (goalId !== undefined) {
    const to = `to the goal "${goalOrRefuse(db, goalId).title}"`;
    parts.push({ first: `Move ${named} ${to}`, later: `move it ${to}` });
  }
  if (edit.startDate !== undefined || edit.dueDate !== undefined) {
    const today = dayOf(now);
    const to = `to ${shortDay(startDate, today)} until ${shortDay(dueDate, today)}`;
    parts.push({ first: `Move ${named} ${to}`, later: `move it ${to}` });
  }
  if (notes !== undefined) {
    parts.push({ first: `Change the notes of ${named}`, later: "change its notes" });
  }
  return editSummary(parts);
}

/**
 * Proposes a new deliverable, with what POST /api/deliverables takes. Its input leaves the
 * check across the two dates to `run`, so that the model reads the rule's own sentence.
 */
export function createDeliverableTool(db: Queryable): ChatTool {
  const { title, goalId, startDate, dueDate, notes } = NewDeliverableSchema.shape;
  const name = "create_deliverable";
  return defineChatTool({
    name,
    description:
      "Proposes a new deliverable under a goal that is there already. It changes nothing: John confirms or cancels the proposal with a button under your answer. Call it once for each deliverable. The proposal doesn't show the notes, so write them in your answer. It refuses a goal that isn't there, and a due date before the start date.",
    access: "write",
    data: "plans",
    input: z.strictObject({
      title: title.describe("What the deliverable is called"),
      goalId: goalId.describe("The id of the goal it is for, from list_goals"),
      startDate: startDate.describe("The day it starts, written as YYYY-MM-DD"),
      dueDate: dueDate.describe("The day it is due, written as YYYY-MM-DD"),
      notes: notes.describe("Notes on it. Leave them out for none"),
    }),
    status: () => "Proposing a new deliverable",
    run: (input, now) => {
      refuseNewDeliverable(db, input);
      const today = dayOf(now);
      const goal = goalOrRefuse(db, input.goalId);
      const dates = `from ${shortDay(input.startDate, today)} to ${shortDay(input.dueDate, today)}`;
      const summary = `Add the deliverable "${input.title}" to the goal "${goal.title}", ${dates}`;
      return { text: PROPOSED, proposal: { tool: name, input, summary } };
    },
  });
}

/** Proposes an edit of a deliverable, with what PATCH /api/deliverables/:id takes. Its dates are as above. */
export function editDeliverableTool(db: Queryable): ChatTool {
  const { title, goalId, startDate, dueDate, notes } = EditDeliverableSchema.shape;
  const name = "edit_deliverable";
  return defineChatTool({
    name,
    description:
      "Proposes an edit of a deliverable: its title, its goal, its dates or its notes. It changes nothing: John confirms or cancels the proposal with a button under your answer. Give only the fields to change. You can't read the notes that are there, and new ones replace all of them. The proposal doesn't show either, so write the new ones in your answer, and say that the old ones go. It refuses a deliverable or a goal that isn't there, a due date before the start date, and an edit that changes nothing.",
    access: "write",
    data: "plans",
    input: z.strictObject({
      id,
      title: title.describe("The new title"),
      goalId: goalId.describe("The id of the goal to move it to, from list_goals"),
      startDate: startDate.describe("The new start date, written as YYYY-MM-DD"),
      dueDate: dueDate.describe("The new due date, written as YYYY-MM-DD"),
      notes: notes.describe("The new notes, in place of the old ones, or null to empty them"),
    }),
    status: (input) => statusOf(db, input.id),
    run: ({ id, ...edit }, now) => {
      const { deliverable } = deliverableOrRefuse(db, id);
      refuseDeliverableEdit(db, deliverable, edit);
      const changed = changedFields(deliverable, edit);
      const summary = summaryOfEdit(db, deliverable, changed, now);
      return { text: PROPOSED, proposal: { tool: name, input: { id, ...changed }, summary } };
    },
  });
}

/** Proposes to finish a deliverable. Unlike the API, it refuses one that is finished already. */
export function finishDeliverableTool(db: Queryable): ChatTool {
  const name = "finish_deliverable";
  return defineChatTool({
    name,
    description:
      "Proposes to mark a deliverable as finished. It changes nothing: John confirms or cancels the proposal with a button under your answer. It refuses a deliverable that isn't there, and one that is finished already.",
    access: "write",
    data: "plans",
    input: z.strictObject({ id }),
    status: (input) => statusOf(db, input.id),
    run: (input) => {
      const { deliverable } = deliverableOrRefuse(db, input.id);
      if (deliverable.finishedOn !== null) {
        throw new ConflictError("That deliverable is finished already.");
      }
      const summary = `Finish the deliverable "${deliverable.title}"`;
      return { text: PROPOSED, proposal: { tool: name, input, summary } };
    },
  });
}

/** Proposes to reopen a deliverable. Unlike the API, it refuses one that isn't finished. */
export function reopenDeliverableTool(db: Queryable): ChatTool {
  const name = "reopen_deliverable";
  return defineChatTool({
    name,
    description:
      "Proposes to reopen a deliverable that is finished. It changes nothing: John confirms or cancels the proposal with a button under your answer. It refuses a deliverable that isn't there, and one that isn't finished.",
    access: "write",
    data: "plans",
    input: z.strictObject({ id }),
    status: (input) => statusOf(db, input.id),
    run: (input) => {
      const { deliverable } = deliverableOrRefuse(db, input.id);
      if (deliverable.finishedOn === null) {
        throw new ConflictError("That deliverable isn't finished.");
      }
      const summary = `Reopen the deliverable "${deliverable.title}"`;
      return { text: PROPOSED, proposal: { tool: name, input, summary } };
    },
  });
}
