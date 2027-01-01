import type { DeliverableWithState, Goal } from "@enzo/shared";
import { withStatus } from "../../domain/goals.ts";

/** What the model is told of a goal, in a list and alone. It leaves out the goal's "why". */
export function goalFacts(goal: Goal, deliverables: readonly DeliverableWithState[], now: Date) {
  const { id, title, status, targetDate, progress, pace } = withStatus(goal, deliverables, now);
  return {
    id,
    title,
    status,
    targetDate,
    progress: `${progress.finished} of ${progress.total}`,
    pace,
  };
}
