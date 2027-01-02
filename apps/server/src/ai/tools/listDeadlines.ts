import { z } from "zod";
import { listDeliverables } from "../../db/deliverables.ts";
import { listGoals } from "../../db/goals.ts";
import type { Queryable } from "../../db/open.ts";
import { groupDeadlines } from "../../domain/deadlines.ts";
import { goalStatus } from "../../domain/goals.ts";
import { dueFacts } from "./goalFacts.ts";
import { type ChatTool, defineChatTool } from "./tool.ts";

/** Gives the unfinished deliverables of the active goals, grouped by when they are due. */
export function listDeadlinesTool(db: Queryable): ChatTool {
  return defineChatTool({
    name: "list_deadlines",
    description:
      "Lists every unfinished deliverable of the active goals, each once, by due date: overdue, thisWeek (due from today to Sunday) and later. One that is due today isn't overdue. nextDeadline is the first that isn't overdue, or null when there is none, and it is in its group too. Each has a title, goal (the title of its goal), dueDate, dueDay (the due date with its weekday) and dueFromToday (how far the due date is from today, such as in 2 days). Use it for which deliverables are due, overdue or next across all goals. It doesn't have the target dates of the goals themselves, which list_goals gives. It has nothing of a goal that is achieved, missed or dropped.",
    access: "read",
    data: "plans",
    input: z.strictObject({}),
    status: () => "Reading your deadlines",
    run: (_input, now) => {
      const goalTitles = new Map(
        listGoals(db)
          .filter((goal) => goalStatus(goal, now) === "active")
          .map(({ id, title }) => [id, title]),
      );
      const unfinished = listDeliverables(db).flatMap(({ deliverable }) => {
        const goal = goalTitles.get(deliverable.goalId);
        return goal === undefined || deliverable.finishedOn !== null
          ? []
          : [{ ...deliverable, goal }];
      });
      const { overdue, thisWeek, later, next } = groupDeadlines(unfinished, now);
      const facts = ({ title, goal, dueDate }: (typeof unfinished)[number]) => ({
        title,
        goal,
        ...dueFacts(dueDate, now),
      });
      return {
        text: JSON.stringify({
          nextDeadline: next && facts(next),
          overdue: overdue.map(facts),
          thisWeek: thisWeek.map(facts),
          later: later.map(facts),
        }),
        source: "your deadlines",
      };
    },
  });
}
