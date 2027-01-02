import { type Goal, IdSchema } from "@enzo/shared";
import { z } from "zod";
import { listDeliverables } from "../../db/deliverables.ts";
import { findGoal } from "../../db/goals.ts";
import type { Queryable } from "../../db/open.ts";
import { listDeliverableTasks } from "../../db/tasks.ts";
import { withState } from "../../domain/deliverables.ts";
import { NotFoundError } from "../../domain/errors.ts";
import { goalFacts, PACE_NOTE } from "./goalFacts.ts";
import { type ChatTool, defineChatTool } from "./tool.ts";

function goalOrRefuse(db: Queryable, id: number): Goal {
  const goal = findGoal(db, id);
  if (!goal) {
    throw new NotFoundError(
      "There is no goal with that id. list_goals gives the id of every goal.",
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
    description: `Reads one goal by its id. It has the goal's id, title, status, targetDate, progress and pace, as in list_goals, and its deliverables. Each deliverable has an id, title, startDate, dueDate, finishedOn (null until it is finished), state (upcoming, in_progress, overdue or finished) and openTasks, its unfinished tasks. Each of those has an id, which edit_task, complete_task and reopen_task take, a title and a day, which is null when it isn't planned for one. The tools that propose a change take the ids of goals and deliverables. ${PACE_NOTE}`,
    access: "read",
    data: "plans",
    input: z.strictObject({ id: IdSchema.describe("The goal's id, from list_goals") }),
    status: ({ id }) => `Reading ${goalOrRefuse(db, id).title}`,
    run: ({ id }, now) => {
      const goal = goalOrRefuse(db, id);
      const found = listDeliverables(db, id).map(({ deliverable, goalTargetDate, dateChanges }) =>
        withState(deliverable, goalTargetDate, dateChanges, now),
      );
      const deliverables = found.map((deliverable) => {
        const { id, title, startDate, dueDate, finishedOn, state } = deliverable;
        const tasks = openTasks(db, id);
        return { id, title, startDate, dueDate, finishedOn, state, openTasks: tasks };
      });
      return {
        text: JSON.stringify({ ...goalFacts(goal, found, now), deliverables }),
        source: `the deliverables of ${goal.title}`,
      };
    },
  });
}
