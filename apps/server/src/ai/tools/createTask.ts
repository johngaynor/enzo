import { dayOf, type NewTask, NewTaskSchema, weekdayDay } from "@enzo/shared";
import { z } from "zod";
import { refuseNewTask } from "../../changes/createTask.ts";
import { findDeliverable } from "../../db/deliverables.ts";
import type { Queryable } from "../../db/open.ts";
import { type ChatTool, defineChatTool, type Proposal } from "./tool.ts";

const NAME = "create_task";

const { title, day, deliverableId } = NewTaskSchema.shape;

/** What the new task is, for a person, such as `Add the task "Book the physio" on Wed 6 Jan`. */
function summaryOf(db: Queryable, input: NewTask, now: Date): string {
  const on = input.day ? ` on ${weekdayDay(input.day, dayOf(now))}` : ", with no day";
  const found = input.deliverableId == null ? undefined : findDeliverable(db, input.deliverableId);
  const under = found ? `, under the deliverable "${found.deliverable.title}"` : "";
  return `Add the task "${input.title}"${on}${under}`;
}

/** A new task as a proposed change, or a refusal of what POST /api/tasks refuses. It saves nothing. */
export function proposeTask(db: Queryable, input: NewTask, now: Date): Proposal {
  refuseNewTask(db, input, now);
  return { tool: NAME, input, summary: summaryOf(db, input, now) };
}

/**
 * Proposes a new task, which only John's confirmation creates. It takes what
 * POST /api/tasks takes and refuses what that refuses.
 */
export function createTaskTool(db: Queryable): ChatTool {
  return defineChatTool({
    name: NAME,
    description:
      "Proposes a new task. It creates nothing: John confirms or cancels the proposal with a button under your answer. Call it once for each task. It refuses a day that is over and frozen, and a deliverable that isn't there.",
    access: "write",
    data: "plans",
    input: z.strictObject({
      title: title.describe("What the task is called"),
      day: day.describe("The day it is planned for, written as YYYY-MM-DD. Leave it out for none"),
      deliverableId: deliverableId.describe(
        "The id of the deliverable it is for, from get_goal. Leave it out for none",
      ),
    }),
    status: () => "Proposing a new task",
    run: (input, now) => ({
      text: "Proposed. Nothing is changed until John confirms it.",
      proposal: proposeTask(db, input, now),
    }),
  });
}
