import {
  type Day,
  type Deliverable,
  type DeliverableWithState,
  dayAfter,
  dayOf,
  type EditGoal,
  freezesAt,
  type Goal,
  type GoalDateChange,
  type GoalPace,
  type GoalProgress,
  type GoalStatus,
  type GoalWithStatus,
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
 * How a goal stood as a day ended, at midnight, or stands at `now` when that is earlier.
 * `dateChanges` has every change of its target date, oldest first. What was done after
 * the day counts for nothing. `endedOn` is the day it was achieved or dropped, the
 * target date of a missed goal, and `null` for an active one.
 */
export function goalAtEndOf(
  goal: Pick<Goal, "targetDate" | "droppedAt" | "achievedOn">,
  dateChanges: readonly DateChange[],
  day: Day,
  now: Date,
): { targetDate: Day; status: GoalStatus; endedOn: Day | null } {
  const targetDate = dateAtStartOf(dayAfter(day), dateChanges, goal.targetDate);
  const droppedOn = goal.droppedAt === null ? null : dayOf(new Date(goal.droppedAt));
  // Days written as YYYY-MM-DD sort as text.
  const droppedAt = droppedOn !== null && droppedOn <= day ? goal.droppedAt : null;
  const achievedOn = goal.achievedOn !== null && goal.achievedOn <= day ? goal.achievedOn : null;

  // A day freezes on the day after it, when a goal that was due on it is missed.
  const frozen = freezesAt(day);
  const judgedAt = now.getTime() < frozen.getTime() ? now : frozen;
  const status = goalStatus({ targetDate, droppedAt, achievedOn }, judgedAt);
  const endedOn = { active: null, achieved: achievedOn, missed: targetDate, dropped: droppedOn };
  return { targetDate, status, endedOn: endedOn[status] };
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

/**
 * How many of a goal's deliverables were finished as a day ended, out of all those it
 * has now, also the ones added after the day.
 */
export function progressAtEndOf(
  deliverables: readonly Pick<Deliverable, "finishedOn">[],
  day: Day,
): GoalProgress {
  // Days written as YYYY-MM-DD sort as text.
  const finished = deliverables.filter(
    ({ finishedOn }) => finishedOn !== null && finishedOn <= day,
  ).length;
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

/** A goal with its status, progress and pace at `now`, given all of its deliverables. */
export function withStatus(
  goal: Goal,
  deliverables: readonly DeliverableWithState[],
  now: Date,
): GoalWithStatus {
  return {
    ...goal,
    status: goalStatus(goal, now),
    progress: goalProgress(deliverables),
    pace: goalPace(deliverables),
  };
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
