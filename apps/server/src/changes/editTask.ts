import type { EditTask, Task } from "@enzo/shared";
import type { Queryable } from "../db/open.ts";
import { addTaskMove, nextPosition, updateTask } from "../db/tasks.ts";
import { changesDay, moveByHand, refuseFrozenDay } from "../domain/tasks.ts";
import { runCarryOver } from "../jobs/carryOver.ts";
import { refuseMissingDeliverable } from "./createTask.ts";
import { taskOrRefuse } from "./findTask.ts";

/**
 * Refuses to edit a task that isn't there, to put one under a deliverable that isn't
 * there, or to move one to or from a frozen day. Gives the task as it is. It saves nothing.
 */
export function refuseTaskEdit(db: Queryable, id: number, edit: EditTask, now: Date): Task {
  const { task } = taskOrRefuse(db, id);
  if (edit.deliverableId != null) {
    refuseMissingDeliverable(db, edit.deliverableId);
  }
  if (changesDay(task, edit)) {
    refuseFrozenDay(task.day, now);
    refuseFrozenDay(edit.day, now);
  }
  return task;
}

/**
 * Edits a task, which also moves it to another day or to unplanned, or refuses to. Call
 * it in a transaction, and catch up on what is due before that. One moved to yesterday,
 * which is open until noon, is carried over at once.
 */
export function editTask(tx: Queryable, id: number, edit: EditTask, now: Date): void {
  const task = refuseTaskEdit(tx, id, edit, now);
  const position = changesDay(task, edit) ? nextPosition(tx, edit.day) : undefined;
  const move = moveByHand(task, edit, now);
  updateTask(tx, id, edit, position);
  if (move) {
    addTaskMove(tx, id, move);
  }
  runCarryOver(tx, now);
}
