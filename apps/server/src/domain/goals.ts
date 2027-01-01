import { dayOf, type Goal, type GoalStatus } from "@enzo/shared";

/** How a goal stands on the local day of `now`. It can still be achieved on its target date. */
export function goalStatus(
  goal: Pick<Goal, "targetDate" | "droppedAt" | "achievedOn">,
  now: Date,
): GoalStatus {
  if (goal.droppedAt !== null) {
    return "dropped";
  }
  if (goal.achievedOn !== null) {
    return "achieved";
  }
  // Days written as YYYY-MM-DD sort as text.
  return dayOf(now) > goal.targetDate ? "missed" : "active";
}
