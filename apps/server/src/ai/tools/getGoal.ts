import { type Goal, IdSchema } from "@enzo/shared";
import { z } from "zod";
import { listDeliverables } from "../../db/deliverables.ts";
import { findGoal, listGoals } from "../../db/goals.ts";
import type { Queryable } from "../../db/open.ts";
import { listDeliverableTasks } from "../../db/tasks.ts";
import { withState } from "../../domain/deliverables.ts";
import { ConflictError, NotFoundError } from "../../domain/errors.ts";
import { goalsNamed } from "../../domain/goalNames.ts";
import { dueFacts, goalFacts, PACE_NOTE } from "./goalFacts.ts";
import { type ChatTool, defineChatTool } from "./tool.ts";

/** One of the two, which the tool's input makes sure of. */
type IdOrName = { id?: number | undefined; name?: string | undefined };

const titlesOf = (goals: readonly Goal[]) => goals.map(({ title }) => `"${title}"`).join(", ");

/** The goal with an id, or the one goal that a name fits. */
function goalOrRefuse(db: Queryable, { id, name = "" }: IdOrName): Goal {
  if (id !== undefined) {
    const goal = findGoal(db, id);
    if (!goal) {
      throw new NotFoundError(
        "There is no goal with that id. list_goals gives the id of every goal.",
      );
    }
    return goal;
  }
  const all = listGoals(db);
  const [goal, ...others] = goalsNamed(all, name);
  if (!goal) {
    const known = all.length > 0 ? `The goals are: ${titlesOf(all)}.` : "There are no goals.";
    throw new NotFoundError(`No goal fits "${name}". ${known}`);
  }
  if (others.length > 0) {
    throw new ConflictError(
      `"${name}" fits more than one goal: ${titlesOf([goal, ...others])}. No goal was read. Ask John which one he means, and say nothing about any of them until he answers. Then read that goal by its id, which list_goals gives.`,
    );
  }
  return goal;
}

/** The ids, titles and days of a deliverable's unfinished tasks. */
function openTasks(db: Queryable, deliverableId: number) {
  return listDeliverableTasks(db, deliverableId)
    .filter(({ task }) => task.doneOn === null)
    .map(({ task: { id, title, day } }) => ({ id, title, day }));
}

/** Gives one goal with its deliverables, by start date, and the open tasks under each. */
export function getGoalTool(db: Queryable): ChatTool {
  return defineChatTool({
    name: "get_goal",
    description: `Reads one goal, by its id or by its name as John says it. Give exactly one of the two. When a name fits more than one goal, it reads none and says which ones fit. An id always works, also where a name doesn't. It has the goal's id, title, status, targetDate, targetFromToday, progress and pace, as in list_goals, then unfinished, the titles of the deliverables that are left, and deliverables, which has every deliverable. Both lists are in order of start date. Each deliverable has an id, title, startDate, dueDate, dueDay (the due date with its weekday), dueFromToday (how far the due date is from today, such as in 2 days), finishedOn (null until it is finished), state (upcoming, in_progress, overdue or finished) and openTasks, its unfinished tasks. Each of those has an id, which edit_task, complete_task, reopen_task and delete_task take, a title and a day, which is null when it isn't planned for one. The tools that propose a change take the ids of goals and deliverables. ${PACE_NOTE}`,
    access: "read",
    data: "plans",
    input: z
      .strictObject({
        id: IdSchema.optional().describe("The goal's id, from list_goals"),
        name: z
          .string()
          .optional()
          .describe("The goal's name, or a part of it, such as half marathon"),
      })
      .refine(({ id, name }) => (id === undefined) !== (name === undefined), {
        message: "Give either id or name, and not both.",
      }),
    status: (input) => `Reading ${goalOrRefuse(db, input).title}`,
    run: (input, now) => {
      const goal = goalOrRefuse(db, input);
      const found = listDeliverables(db, goal.id).map(
        ({ deliverable, goalTargetDate, dateChanges }) =>
          withState(deliverable, goalTargetDate, dateChanges, now),
      );
      const unfinished = found
        .filter(({ finishedOn }) => finishedOn === null)
        .map(({ title }) => title);
      const deliverables = found.map((deliverable) => {
        const { id, title, startDate, dueDate, finishedOn, state } = deliverable;
        const due = dueFacts(dueDate, now);
        const tasks = openTasks(db, id);
        return { id, title, startDate, ...due, finishedOn, state, openTasks: tasks };
      });
      return {
        text: JSON.stringify({ ...goalFacts(goal, found, now), unfinished, deliverables }),
        source: `the deliverables of ${goal.title}`,
      };
    },
  });
}
