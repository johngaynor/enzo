import {
  dayOf,
  type EditGoal,
  type Goal,
  type GoalDateChange,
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

/** The moment to record when a goal is dropped at `now`. One dropped already keeps its first. */
export function momentDropped(goal: Pick<Goal, "droppedAt">, now: Date): string {
  return goal.droppedAt ?? now.toISOString();
}
