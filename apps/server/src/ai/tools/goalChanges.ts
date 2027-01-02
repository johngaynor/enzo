import {
  type Day,
  type EditGoal,
  EditGoalSchema,
  type Goal,
  IdSchema,
  NewGoalSchema,
  shortDay,
} from "@enzo/shared";
import { z } from "zod";
import { goalOrRefuse } from "../../changes/goals.ts";
import type { Queryable } from "../../db/open.ts";
import { ConflictError } from "../../domain/errors.ts";
import { changedFields, type EditPart, editSummary, PROPOSED } from "./proposals.ts";
import { type ChatTool, defineChatTool } from "./tool.ts";

const id = IdSchema.describe("The goal's id, from list_goals");

/** A goal's date as a summary writes it, always with its year, such as "1 Jun 2027". */
function goalDay(day: Day): string {
  return `${shortDay(day, day)} ${Number(day.slice(0, 4))}`;
}

const statusOf = (db: Queryable, goalId: number) =>
  `Proposing a change to ${goalOrRefuse(db, goalId).title}`;

/** An edit for a person, given only the fields that it changes, or a refusal when there are none. */
function summaryOfEdit(goal: Goal, { title, targetDate, why }: EditGoal): string {
  const named = `the goal "${goal.title}"`;
  const parts: EditPart[] = [];
  if (title !== undefined) {
    parts.push({ first: `Rename ${named} to "${title}"`, later: `rename it to "${title}"` });
  }
  if (targetDate !== undefined) {
    const dates = `from ${goalDay(goal.targetDate)} to ${goalDay(targetDate)}`;
    parts.push({ first: `Move ${named} ${dates}`, later: `move it ${dates}` });
  }
  if (why !== undefined) {
    parts.push({ first: `Change why ${named} matters`, later: "change why it matters" });
  }
  return editSummary(parts);
}

/** Proposes a new goal, with what POST /api/goals takes. */
export function createGoalTool(): ChatTool {
  const { title, why, targetDate } = NewGoalSchema.shape;
  const name = "create_goal";
  return defineChatTool({
    name,
    description:
      "Proposes a new goal. It changes nothing: John confirms or cancels the proposal with a button under your answer. Call it once for each goal. The proposal doesn't show the why, so write it in your answer.",
    access: "write",
    data: "plans",
    input: z.strictObject({
      title: title.describe("What the goal is called"),
      why: why.describe("Why the goal matters to John. Leave it out when John didn't say"),
      targetDate: targetDate.describe("The day to achieve it by, written as YYYY-MM-DD"),
    }),
    status: () => "Proposing a new goal",
    run: (input) => {
      const summary = `Add the goal "${input.title}", for ${goalDay(input.targetDate)}`;
      return { text: PROPOSED, proposal: { tool: name, input, summary } };
    },
  });
}

/** Proposes an edit of a goal, with what PATCH /api/goals/:id takes. */
export function editGoalTool(db: Queryable): ChatTool {
  const { title, why, targetDate } = EditGoalSchema.shape;
  const name = "edit_goal";
  return defineChatTool({
    name,
    description:
      "Proposes an edit of a goal: its title, its target date or why it matters. It changes nothing: John confirms or cancels the proposal with a button under your answer. Give only the fields to change. You can't read the why that is there, and a new one replaces all of it. The proposal doesn't show either, so write the new one in your answer, and say that the old one goes. It refuses a goal that isn't there, and an edit that changes nothing.",
    access: "write",
    data: "plans",
    input: z.strictObject({
      id,
      title: title.describe("The new title"),
      why: why.describe("The new text on why the goal matters, or null to empty it"),
      targetDate: targetDate.describe("The new target date, written as YYYY-MM-DD"),
    }),
    status: (input) => statusOf(db, input.id),
    run: ({ id, ...edit }) => {
      const goal = goalOrRefuse(db, id);
      const changed = changedFields(goal, edit);
      const summary = summaryOfEdit(goal, changed);
      return { text: PROPOSED, proposal: { tool: name, input: { id, ...changed }, summary } };
    },
  });
}

/** Proposes to drop a goal. Unlike the API, it refuses one that is dropped already. */
export function dropGoalTool(db: Queryable): ChatTool {
  const name = "drop_goal";
  return defineChatTool({
    name,
    description:
      "Proposes to drop a goal, which John then no longer works on. It changes nothing: John confirms or cancels the proposal with a button under your answer. It refuses a goal that isn't there, and one that is dropped already.",
    access: "write",
    data: "plans",
    input: z.strictObject({ id }),
    status: (input) => statusOf(db, input.id),
    run: (input) => {
      const goal = goalOrRefuse(db, input.id);
      if (goal.droppedAt !== null) {
        throw new ConflictError("That goal is dropped already.");
      }
      const summary = `Drop the goal "${goal.title}"`;
      return { text: PROPOSED, proposal: { tool: name, input, summary } };
    },
  });
}

/** Proposes to restore a goal. Unlike the API, it refuses one that isn't dropped. */
export function restoreGoalTool(db: Queryable): ChatTool {
  const name = "restore_goal";
  return defineChatTool({
    name,
    description:
      "Proposes to restore a goal that was dropped. It changes nothing: John confirms or cancels the proposal with a button under your answer. It refuses a goal that isn't there, and one that isn't dropped.",
    access: "write",
    data: "plans",
    input: z.strictObject({ id }),
    status: (input) => statusOf(db, input.id),
    run: (input) => {
      const goal = goalOrRefuse(db, input.id);
      if (goal.droppedAt === null) {
        throw new ConflictError("That goal isn't dropped.");
      }
      const summary = `Restore the goal "${goal.title}"`;
      return { text: PROPOSED, proposal: { tool: name, input, summary } };
    },
  });
}
