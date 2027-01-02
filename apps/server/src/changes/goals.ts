import type { EditGoal, Goal, NewGoal } from "@enzo/shared";
import {
  addGoal,
  addGoalDateChange,
  deleteGoal as deleteGoalRow,
  findGoal,
  saveGoalDroppedAt,
  updateGoal,
} from "../db/goals.ts";
import type { Queryable } from "../db/open.ts";
import { NotFoundError } from "../domain/errors.ts";
import { momentDropped, targetDateChange } from "../domain/goals.ts";

// Call each write below in a transaction, and catch up on what is due before that.

export function goalOrRefuse(db: Queryable, id: number): Goal {
  const goal = findGoal(db, id);
  if (!goal) {
    throw new NotFoundError("There is no goal with that number.");
  }
  return goal;
}

/** Creates a goal, and gives its id. */
export function createGoal(tx: Queryable, input: NewGoal): number {
  return addGoal(tx, input).id;
}

/** Edits a goal, and records a change of its target date. */
export function editGoal(tx: Queryable, id: number, edit: EditGoal, now: Date): void {
  const goal = goalOrRefuse(tx, id);
  const change = targetDateChange(goal, edit, now);
  updateGoal(tx, id, edit);
  if (change) {
    addGoalDateChange(tx, id, change);
  }
}

/** Drops a goal. One dropped already keeps its first moment. */
export function dropGoal(tx: Queryable, id: number, now: Date): void {
  saveGoalDroppedAt(tx, id, momentDropped(goalOrRefuse(tx, id), now));
}

/** Restores a goal, which changes nothing when it isn't dropped. */
export function restoreGoal(tx: Queryable, id: number): void {
  saveGoalDroppedAt(tx, goalOrRefuse(tx, id).id, null);
}

/** Deletes a goal with its deliverables, whose tasks stay with none. */
export function deleteGoal(tx: Queryable, id: number): void {
  deleteGoalRow(tx, goalOrRefuse(tx, id).id);
}
