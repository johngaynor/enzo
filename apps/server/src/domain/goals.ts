import {
  type Day,
  type Deliverable,
  type DeliverableWithState,
  dayOf,
  type EditGoal,
  type Goal,
  type GoalDateChange,
  type GoalPace,
  type GoalProgress,
  type GoalStatus,
} from "@enzo/shared";
import { type DateChange, dateAtStartOf } from "./dateChanges.ts";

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

/**
 * A goal as it stood when a day began, with the target date it had then, and neither
 * achieved nor dropped if that came later. `dateChanges` has every change of its target
 * date, oldest first. Its other fields have no history, so they are as they are now.
 */
export function goalAtStartOf<G extends Pick<Goal, "targetDate" | "droppedAt" | "achievedOn">>(
  goal: G,
  dateChanges: readonly DateChange[],
  day: Day,
): G {
  const { targetDate, droppedAt, achievedOn } = goal;
  return {
    ...goal,
    targetDate: dateAtStartOf(targetDate, dateChanges, day),
    // Days written as YYYY-MM-DD sort as text.
    droppedAt: droppedAt !== null && dayOf(new Date(droppedAt)) < day ? droppedAt : null,
    achievedOn: achievedOn !== null && achievedOn < day ? achievedOn : null,
  };
}

/** What an edit made at `now` adds to a goal's history, or nothing when its target date stays the same. */
export function targetDateChange(
  goal: Pick<Goal, "targetDate">,
  edit: EditGoal,
  now: Date,
): Pick<GoalDateChange, "oldDate" | "newDate" | "changedAt"> | undefined {
  if (edit.targetDate === undefined || edit.targetDate === goal.targetDate) {
    return undefined;
  }
  return { oldDate: goal.targetDate, newDate: edit.targetDate, changedAt: now.toISOString() };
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

/**
 * The achieved day that a goal should have at `now`, given all of its
 * deliverables. It is achieved while it has at least one and all of them are
 * finished, and keeps its first day for as long as that stays true. Save this
 * after every change to which deliverables a goal has, or to whether one is
 * finished. A dropped goal follows the same rule.
 */
export function dayAchieved(
  goal: Pick<Goal, "achievedOn">,
  deliverables: readonly Pick<Deliverable, "finishedOn">[],
  now: Date,
): Day | null {
  if (deliverables.length === 0 || deliverables.some(({ finishedOn }) => finishedOn === null)) {
    return null;
  }
  return goal.achievedOn ?? dayOf(now);
}

/** The moment to record when a goal is dropped at `now`. One dropped already keeps its first. */
export function momentDropped(goal: Pick<Goal, "droppedAt">, now: Date): string {
  return goal.droppedAt ?? now.toISOString();
}
