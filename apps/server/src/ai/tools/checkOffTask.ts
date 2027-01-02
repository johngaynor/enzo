import { DaySchema, dayOf, IdSchema, weekdayDay } from "@enzo/shared";
import { z } from "zod";
import { refuseCompleteTask, refuseReopenTask } from "../../changes/checkOffTask.ts";
import { taskOrRefuse } from "../../changes/findTask.ts";
import type { Queryable } from "../../db/open.ts";
import { ConflictError } from "../../domain/errors.ts";
import { dayCompleted } from "../../domain/tasks.ts";
import { type ChatTool, defineChatTool, PROPOSED } from "./tool.ts";

/**
 * What both tools take, which is what their API routes take. A confirm makes an answer's
 * changes in order, so after a move the task may be off the list that was checked here.
 */
const input = z.strictObject({
  id: IdSchema.describe("The task's id, from get_day or get_goal"),
  day: DaySchema.optional().describe(
    "The day whose list the task is on, written as YYYY-MM-DD. Leave it out for a task with no day, and for one that you propose to move in the same answer",
  ),
});

const statusOf = (db: Queryable, id: number) =>
  `Proposing a change to ${taskOrRefuse(db, id).task.title}`;

/**
 * Proposes to mark a task as done, which only John's confirmation does. It takes what
 * POST /api/tasks/:id/complete takes and refuses what that refuses, and also a task that
 * is done for another day already.
 */
export function completeTaskTool(db: Queryable): ChatTool {
  const name = "complete_task";
  return defineChatTool({
    name,
    description:
      "Proposes to mark a task as done. It changes nothing: John confirms or cancels the proposal with a button under your answer. Call it once for each task. The task counts for the day whose list it is on when that day is over, and for today otherwise. It refuses a day that is over and frozen, a day whose list doesn't have the task, a task that isn't there, and one that is done for another day already, which John has to confirm a reopen of first.",
    access: "write",
    data: "plans",
    input,
    status: ({ id }) => statusOf(db, id),
    run: (given, now) => {
      const { id, day = null } = given;
      const { task } = refuseCompleteTask(db, id, day, now);
      const doneOn = dayCompleted(day, now);
      // The route leaves a done task as it is. After a reopen in the same answer, which the
      // confirm makes first, it would count for the new day, so the summary fits neither.
      if (task.doneOn !== null && task.doneOn !== doneOn) {
        const doneFor = weekdayDay(task.doneOn, dayOf(now));
        throw new ConflictError(
          `That task is done for ${doneFor} already. John has to confirm that it is reopened before you propose another day.`,
        );
      }
      const summary = `Mark the task "${task.title}" as done for ${weekdayDay(doneOn, dayOf(now))}`;
      return { text: PROPOSED, proposal: { tool: name, input: given, summary } };
    },
  });
}

/**
 * Proposes to reopen a task, which only John's confirmation does. It takes what
 * POST /api/tasks/:id/reopen takes and refuses what that refuses.
 */
export function reopenTaskTool(db: Queryable): ChatTool {
  const name = "reopen_task";
  return defineChatTool({
    name,
    description:
      "Proposes to reopen a task that is done, so that it is open again. It changes nothing: John confirms or cancels the proposal with a button under your answer. Call it once for each task. It refuses a task done on a day that is over and frozen, a day whose list doesn't have the task, and a task that isn't there.",
    access: "write",
    data: "plans",
    input,
    status: ({ id }) => statusOf(db, id),
    run: (given, now) => {
      const { task } = refuseReopenTask(db, given.id, given.day ?? null, now);
      const summary = `Reopen the task "${task.title}"`;
      return { text: PROPOSED, proposal: { tool: name, input: given, summary } };
    },
  });
}
