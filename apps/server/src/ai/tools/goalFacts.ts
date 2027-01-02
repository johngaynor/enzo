import { type Day, type DeliverableWithState, dayOf, type Goal, weekdayDay } from "@enzo/shared";
import { fromToday } from "../../domain/dayWords.ts";
import { withStatus } from "../../domain/goals.ts";

/**
 * Ends the description of each tool that gives a goal's pace. The pace is worked
 * out for a goal that is over too, as in the API, and the screens don't show it.
 */
export const PACE_NOTE =
  "Pace counts only while the status is active. A goal that is achieved, missed or dropped is neither on pace nor off pace, whatever its pace says.";

/** What the model is told of a goal, in a list and alone. It leaves out the goal's "why". */
export function goalFacts(goal: Goal, deliverables: readonly DeliverableWithState[], now: Date) {
  const { id, title, status, targetDate, progress, pace } = withStatus(goal, deliverables, now);
  return {
    id,
    title,
    status,
    targetDate,
    targetFromToday: fromToday(targetDate, now),
    progress: `${progress.finished} of ${progress.total}`,
    pace,
  };
}

/** What the model is told of a deliverable's due date, so that it never counts days itself. */
export function dueFacts(dueDate: Day, now: Date) {
  return {
    dueDate,
    dueDay: weekdayDay(dueDate, dayOf(now)),
    dueFromToday: fromToday(dueDate, now),
  };
}
