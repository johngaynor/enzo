import {
  dayOf,
  type EditTask,
  EditTaskSchema,
  IdSchema,
  type Task,
  weekdayDay,
} from "@enzo/shared";
import { z } from "zod";
import { refuseTaskEdit } from "../../changes/editTask.ts";
import { taskOrRefuse } from "../../changes/findTask.ts";
import { findDeliverable } from "../../db/deliverables.ts";
import type { Queryable } from "../../db/open.ts";
import { ConflictError } from "../../domain/errors.ts";
import { changesDay } from "../../domain/tasks.ts";
import { type ChatTool, defineChatTool, PROPOSED, type Proposal } from "./tool.ts";

const NAME = "edit_task";

const { title, day, deliverableId } = EditTaskSchema.shape;

/** The fields of an edit that give a task something other than it has. */
function changedFields(task: Task, edit: EditTask): EditTask {
  const { title, deliverableId } = edit;
  return {
    ...(title !== undefined && title !== task.title && { title }),
    ...(changesDay(task, edit) && { day: edit.day }),
    ...(deliverableId !== undefined && deliverableId !== task.deliverableId && { deliverableId }),
  };
}

/**
 * What an edit does to a task, for a person, such as `Rename the task "A" to "B", and move
 * it from Wed 6 Jan to Thu 7 Jan`. Each field of the edit changes the task.
 */
function summaryOf(db: Queryable, task: Task, edit: EditTask, now: Date): string {
  const dayName = (day: Task["day"]) => (day === null ? "no day" : weekdayDay(day, dayOf(now)));
  const deliverable = (id: number | null) =>
    `the deliverable "${id === null ? "" : findDeliverable(db, id)?.deliverable.title}"`;

  /** Each thing that the edit does, given what to call the task. */
  const parts: ((it: string) => string)[] = [];
  if (edit.title !== undefined) {
    parts.push((it) => `rename ${it} to "${edit.title}"`);
  }
  const to = edit.day;
  if (to !== undefined) {
    parts.push((it) => `move ${it} from ${dayName(task.day)} to ${dayName(to)}`);
  }
  const under = edit.deliverableId;
  if (under === null) {
    parts.push((it) => `take ${it} out of ${deliverable(task.deliverableId)}`);
  } else if (under !== undefined) {
    parts.push((it) => `put ${it} under ${deliverable(under)}`);
  }

  const said = parts.map((part, index) => part(index === 0 ? `the task "${task.title}"` : "it"));
  const last = said.pop() ?? "";
  const summary = said.length === 0 ? last : `${said.join(", ")}, and ${last}`;
  return summary.charAt(0).toUpperCase() + summary.slice(1);
}

/**
 * An edit as a proposed change, or a refusal of what PATCH /api/tasks/:id refuses and of an
 * edit that changes nothing. It saves nothing. The change has only the fields that differ
 * from the task as it is, so that confirming it does what the summary says and no more.
 */
function proposeEdit(db: Queryable, id: number, edit: EditTask, now: Date): Proposal {
  const task = refuseTaskEdit(db, id, edit, now);
  const changed = changedFields(task, edit);
  if (Object.keys(changed).length === 0) {
    throw new ConflictError("That changes nothing: the task is like that already.");
  }
  return { tool: NAME, input: { id, ...changed }, summary: summaryOf(db, task, changed, now) };
}

/**
 * Proposes to rename a task, move it, or put it under a deliverable, which only John's
 * confirmation does. It takes what PATCH /api/tasks/:id takes.
 */
export function editTaskTool(db: Queryable): ChatTool {
  return defineChatTool({
    name: NAME,
    description:
      "Proposes a change to a task's title, its day or its deliverable, or to more than one of them at once. It changes nothing: John confirms or cancels the proposal with a button under your answer. Give only what changes. Call it once for each task. It refuses a move to or from a day that is over and frozen, and a task or a deliverable that isn't there.",
    access: "write",
    data: "plans",
    input: z
      .strictObject({
        id: IdSchema.describe("The task's id, from get_day or get_goal"),
        title: title.describe("Its new title. Leave it out to keep the title"),
        day: day.describe(
          "The day to move it to, written as YYYY-MM-DD, or null for no day. Leave it out to keep the day",
        ),
        deliverableId: deliverableId.describe(
          "The id of the deliverable to put it under, from get_goal, or null for none. Leave it out to keep the deliverable",
        ),
      })
      .refine(
        ({ title, day, deliverableId }) =>
          title !== undefined || day !== undefined || deliverableId !== undefined,
        "Give a title, a day or a deliverableId",
      ),
    status: ({ id }) => `Proposing a change to ${taskOrRefuse(db, id).task.title}`,
    run: ({ id, ...edit }, now) => ({
      text: PROPOSED,
      proposal: proposeEdit(db, id, edit, now),
    }),
  });
}
