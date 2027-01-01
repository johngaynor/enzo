import {
  type DeliverableWithState,
  dayOf,
  type Goal,
  type GoalPace,
  type GoalProgress,
  type GoalStatus,
} from "@enzo/shared";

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

/** How many of a goal's deliverables are finished. Nothing else counts as progress. */
export function goalProgress(
  deliverables: readonly Pick<DeliverableWithState, "state">[],
): GoalProgress {
  const finished = deliverables.filter(({ state }) => state === "finished").length;
  return { finished, total: deliverables.length };
}

/** Whether a goal is on pace, which one overdue deliverable ends. With none at all it has no pace. */
export function goalPace(
  deliverables: readonly Pick<DeliverableWithState, "state">[],
): GoalPace | null {
  if (deliverables.length === 0) {
    return null;
  }
  return deliverables.some(({ state }) => state === "overdue") ? "off_pace" : "on_pace";
}

/** The moment to record when a goal is dropped at `now`. One dropped already keeps its first. */
export function momentDropped(goal: Pick<Goal, "droppedAt">, now: Date): string {
  return goal.droppedAt ?? now.toISOString();
}
