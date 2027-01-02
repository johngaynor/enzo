import { z } from "zod";
import { listDeliverables } from "../../db/deliverables.ts";
import { listGoals } from "../../db/goals.ts";
import type { Queryable } from "../../db/open.ts";
import { withState } from "../../domain/deliverables.ts";
import { goalFacts, PACE_NOTE } from "./goalFacts.ts";
import { type ChatTool, defineChatTool } from "./tool.ts";

/** Gives every goal, by target date. */
export function listGoalsTool(db: Queryable): ChatTool {
  return defineChatTool({
    name: "list_goals",
    description: `Lists every goal. Each has its id, title, status (active, achieved, missed or dropped), targetDate, targetFromToday (how far the target date is from today, such as in 79 days), progress (how many of its deliverables are finished, such as 3 of 5) and pace (on_pace, off_pace when an unfinished deliverable is overdue, or null when it has no deliverables). ${PACE_NOTE}`,
    access: "read",
    data: "plans",
    input: z.strictObject({}),
    status: () => "Reading your goals",
    run: (_input, now) => {
      const deliverables = listDeliverables(db).map(
        ({ deliverable, goalTargetDate, dateChanges }) =>
          withState(deliverable, goalTargetDate, dateChanges, now),
      );
      const goals = listGoals(db).map((goal) => {
        const own = deliverables.filter(({ goalId }) => goalId === goal.id);
        return goalFacts(goal, own, now);
      });
      return { text: JSON.stringify({ goals }), source: "your goals" };
    },
  });
}
