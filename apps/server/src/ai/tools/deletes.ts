import { IdSchema } from "@enzo/shared";
import { z } from "zod";
import { deliverableOrRefuse } from "../../changes/deliverables.ts";
import { taskOrRefuse } from "../../changes/findTask.ts";
import { goalOrRefuse } from "../../changes/goals.ts";
import { listDeliverables } from "../../db/deliverables.ts";
import type { Queryable } from "../../db/open.ts";
import { listDeliverableTasks } from "../../db/tasks.ts";
import { ConflictError } from "../../domain/errors.ts";
import { type ChatTool, defineChatTool, PROPOSED, type Proposal } from "./tool.ts";

// The Chat screen shows a delete in another way, going by the list of these tools in
// db/chatChanges.ts.

const DELETE_GOAL = "delete_goal";
const DELETE_DELIVERABLE = "delete_deliverable";
const DELETE_TASK = "delete_task";

/**
 * What a delete does, for a person: what goes, and then how many tasks stay, when there are
 * any. `whose` is what they were under. Only two sentences have full stops.
 */
function summaryOf(goes: string, whose: "Its" | "Their", tasks: number): string {
  if (tasks === 0) {
    return goes;
  }
  const stay = tasks === 1 ? "1 task stays" : `${tasks} tasks stay`;
  return `${goes}. ${whose} ${stay}, under no deliverable.`;
}

/** How many tasks a deliverable has, done ones too. */
const countTasks = (db: Queryable, deliverableId: number) =>
  listDeliverableTasks(db, deliverableId).length;

/** The delete of a goal as a proposed change, or a refusal of one that isn't there. It saves nothing. */
export function proposeGoalDelete(db: Queryable, input: { id: number }): Proposal {
  const { title } = goalOrRefuse(db, input.id);
  const deliverables = listDeliverables(db, input.id);
  const total = deliverables.length;
  const tasks = deliverables.reduce(
    (sum, { deliverable }) => sum + countTasks(db, deliverable.id),
    0,
  );
  const under =
    total === 0 ? "" : `, with its ${total} ${total === 1 ? "deliverable" : "deliverables"}`;
  const goes = `Delete the goal "${title}"${under}`;
  const summary = summaryOf(goes, total === 1 ? "Its" : "Their", tasks);
  return { tool: DELETE_GOAL, input, summary };
}

/** The delete of a deliverable, in the same way. */
function proposeDeliverableDelete(db: Queryable, input: { id: number }): Proposal {
  const { deliverable } = deliverableOrRefuse(db, input.id);
  const goes = `Delete the deliverable "${deliverable.title}"`;
  const summary = summaryOf(goes, "Its", countTasks(db, input.id));
  return { tool: DELETE_DELIVERABLE, input, summary };
}

/** The delete of a task, in the same way. */
function proposeTaskDelete(db: Queryable, input: { id: number }): Proposal {
  const summary = `Delete the task "${taskOrRefuse(db, input.id).task.title}"`;
  return { tool: DELETE_TASK, input, summary };
}

const WithId = z.object({ id: IdSchema });
const PROPOSE: Record<string, typeof proposeGoalDelete | undefined> = {
  [DELETE_GOAL]: proposeGoalDelete,
  [DELETE_DELIVERABLE]: proposeDeliverableDelete,
  [DELETE_TASK]: proposeTaskDelete,
};

/**
 * Refuses a saved delete whose summary no longer holds, such as that of a goal which got
 * another deliverable while the delete waited, so that confirming it deletes nothing that
 * the summary doesn't name. It lets every other change through.
 */
export function refuseStaleDelete(db: Queryable, { tool, input, summary }: Proposal): void {
  const propose = PROPOSE[tool];
  if (propose && propose(db, WithId.parse(input)).summary !== summary) {
    throw new ConflictError("What it would delete has changed since. Ask for it again.");
  }
}

/** Proposes to delete a goal, as DELETE /api/goals/:id does. */
export function deleteGoalTool(db: Queryable): ChatTool {
  return defineChatTool({
    name: DELETE_GOAL,
    description:
      "Proposes to delete a goal with all of its deliverables. Their tasks stay, under no deliverable. It changes nothing: John confirms or cancels the proposal with a button under your answer. It refuses a goal that isn't there.",
    access: "write",
    data: "plans",
    input: z.strictObject({ id: IdSchema.describe("The goal's id, from list_goals") }),
    status: ({ id }) => `Proposing to delete ${goalOrRefuse(db, id).title}`,
    run: (input) => ({ text: PROPOSED, proposal: proposeGoalDelete(db, input) }),
  });
}

/** Proposes to delete a deliverable, as DELETE /api/deliverables/:id does. */
export function deleteDeliverableTool(db: Queryable): ChatTool {
  return defineChatTool({
    name: DELETE_DELIVERABLE,
    description:
      "Proposes to delete a deliverable. Its tasks stay, under no deliverable. It changes nothing: John confirms or cancels the proposal with a button under your answer. It refuses a deliverable that isn't there.",
    access: "write",
    data: "plans",
    input: z.strictObject({ id: IdSchema.describe("The deliverable's id, from get_goal") }),
    status: ({ id }) => `Proposing to delete ${deliverableOrRefuse(db, id).deliverable.title}`,
    run: (input) => ({ text: PROPOSED, proposal: proposeDeliverableDelete(db, input) }),
  });
}

/** Proposes to delete a task, as DELETE /api/tasks/:id does. */
export function deleteTaskTool(db: Queryable): ChatTool {
  return defineChatTool({
    name: DELETE_TASK,
    description:
      "Proposes to delete a task. Its deliverable stays. It changes nothing: John confirms or cancels the proposal with a button under your answer. Call it once for each task. It refuses a task that isn't there.",
    access: "write",
    data: "plans",
    input: z.strictObject({ id: IdSchema.describe("The task's id, from get_day or get_goal") }),
    status: ({ id }) => `Proposing to delete ${taskOrRefuse(db, id).task.title}`,
    run: (input) => ({ text: PROPOSED, proposal: proposeTaskDelete(db, input) }),
  });
}
