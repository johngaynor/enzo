import type { Deliverable, EditDeliverable, NewDeliverable } from "@enzo/shared";
import {
  addDeliverable,
  addDeliverableDateChange,
  type DeliverableAndTarget,
  deleteDeliverable as deleteDeliverableRow,
  findDeliverable,
  listDeliverables,
  saveDeliverableFinishedOn,
  updateDeliverable,
} from "../db/deliverables.ts";
import { saveGoalAchievedOn } from "../db/goals.ts";
import type { Queryable } from "../db/open.ts";
import { dayFinished, dueDateChange, refuseDueBeforeStart } from "../domain/deliverables.ts";
import { NotFoundError } from "../domain/errors.ts";
import { dayAchieved } from "../domain/goals.ts";
import { goalOrRefuse } from "./goals.ts";

// Call each write below in a transaction, and catch up on what is due before that.

export function deliverableOrRefuse(db: Queryable, id: number): DeliverableAndTarget {
  const found = findDeliverable(db, id);
  if (!found) {
    throw new NotFoundError("There is no deliverable with that number.");
  }
  return found;
}

/** Brings a goal's achieved day in line with its deliverables, after a change to them. */
export function updateGoalAchieved(tx: Queryable, goalId: number, now: Date): void {
  const goal = goalOrRefuse(tx, goalId);
  const deliverables = listDeliverables(tx, goalId).map(({ deliverable }) => deliverable);
  saveGoalAchievedOn(tx, goalId, dayAchieved(goal, deliverables, now));
}

/** Refuses a new deliverable of a goal that isn't there, or due before it starts. It saves nothing. */
export function refuseNewDeliverable(db: Queryable, input: NewDeliverable): void {
  goalOrRefuse(db, input.goalId);
  refuseDueBeforeStart(input, {});
}

/** Refuses a move to a goal that isn't there, and dates that don't fit. It saves nothing. */
export function refuseDeliverableEdit(
  db: Queryable,
  deliverable: Deliverable,
  edit: EditDeliverable,
): void {
  if (edit.goalId !== undefined) {
    goalOrRefuse(db, edit.goalId);
  }
  refuseDueBeforeStart(deliverable, edit);
}

/** Creates a deliverable, or refuses it, and gives its id. Its goal isn't achieved after that. */
export function createDeliverable(tx: Queryable, input: NewDeliverable, now: Date): number {
  refuseNewDeliverable(tx, input);
  const { id } = addDeliverable(tx, input);
  updateGoalAchieved(tx, input.goalId, now);
  return id;
}

/** Edits a deliverable, or refuses to, and records a change of its due date. */
export function editDeliverable(tx: Queryable, id: number, edit: EditDeliverable, now: Date): void {
  const { deliverable } = deliverableOrRefuse(tx, id);
  refuseDeliverableEdit(tx, deliverable, edit);
  const change = dueDateChange(deliverable, edit, now);
  updateDeliverable(tx, id, edit);
  if (change) {
    addDeliverableDateChange(tx, id, change);
  }
  if (edit.goalId !== undefined && edit.goalId !== deliverable.goalId) {
    updateGoalAchieved(tx, deliverable.goalId, now);
    updateGoalAchieved(tx, edit.goalId, now);
  }
}

/** Finishes a deliverable. One finished already keeps its first day. */
export function finishDeliverable(tx: Queryable, id: number, now: Date): void {
  const { deliverable } = deliverableOrRefuse(tx, id);
  saveDeliverableFinishedOn(tx, id, dayFinished(deliverable, now));
  updateGoalAchieved(tx, deliverable.goalId, now);
}

/** Reopens a deliverable, which changes nothing when it isn't finished. */
export function reopenDeliverable(tx: Queryable, id: number, now: Date): void {
  const { deliverable } = deliverableOrRefuse(tx, id);
  saveDeliverableFinishedOn(tx, id, null);
  updateGoalAchieved(tx, deliverable.goalId, now);
}

/** Deletes a deliverable, whose tasks stay with none. Its goal may be achieved after that, or not any more. */
export function deleteDeliverable(tx: Queryable, id: number, now: Date): void {
  const { deliverable } = deliverableOrRefuse(tx, id);
  deleteDeliverableRow(tx, id);
  updateGoalAchieved(tx, deliverable.goalId, now);
}
