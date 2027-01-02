import { type Day, dayOf } from "@enzo/shared";
import type { Queryable } from "../db/open.ts";
import { deleteTaskMoves, saveTaskDoneOn, type TaskAndMoves, updateTask } from "../db/tasks.ts";
import {
  dayCompleted,
  movesSinceCarriedOver,
  refuseFrozenDay,
  refuseTaskNotOnDay,
} from "../domain/tasks.ts";
import { runCarryOver } from "../jobs/carryOver.ts";
import { taskOrRefuse } from "./findTask.ts";

/**
 * Refuses to complete a task that isn't there, or on the list of a frozen day or of one
 * that doesn't have it. One that is done already may be on any list, since completing it
 * again changes nothing. `day` is the day whose list is used, or `null` for none. Gives
 * the task as it is. It saves nothing.
 */
export function refuseCompleteTask(
  db: Queryable,
  id: number,
  day: Day | null,
  now: Date,
): TaskAndMoves {
  const found = taskOrRefuse(db, id);
  refuseFrozenDay(day, now);
  if (found.task.doneOn === null) {
    refuseTaskNotOnDay(found.task, found.moves, day);
  }
  return found;
}

/**
 * Completes a task on the list of a day, or refuses to. Call it in a transaction, and
 * catch up on what is due before that.
 */
export function completeTask(tx: Queryable, id: number, day: Day | null, now: Date): void {
  const { task, moves } = refuseCompleteTask(tx, id, day, now);
  if (task.doneOn !== null) {
    return;
  }
  const doneOn = dayCompleted(day, now);
  if (doneOn !== dayOf(now)) {
    // It counts for a day that is over, so it goes back there as if never carried over.
    updateTask(tx, id, { day: doneOn });
    const undone = movesSinceCarriedOver(moves, doneOn);
    deleteTaskMoves(
      tx,
      undone.map((move) => move.id),
    );
  }
  saveTaskDoneOn(tx, id, doneOn);
}

/**
 * Refuses to reopen a task that isn't there, one done on a frozen day, or one on the list
 * of a frozen day or of one that doesn't have it. Gives the task as it is. It saves nothing.
 */
export function refuseReopenTask(
  db: Queryable,
  id: number,
  day: Day | null,
  now: Date,
): TaskAndMoves {
  const found = taskOrRefuse(db, id);
  refuseFrozenDay(day, now);
  refuseFrozenDay(found.task.doneOn, now);
  refuseTaskNotOnDay(found.task, found.moves, day);
  return found;
}

/**
 * Reopens a task on the list of a day, or refuses to. Call it in a transaction, and catch
 * up on what is due before that. One still on yesterday is carried over at once.
 */
export function reopenTask(tx: Queryable, id: number, day: Day | null, now: Date): void {
  refuseReopenTask(tx, id, day, now);
  saveTaskDoneOn(tx, id, null);
  runCarryOver(tx, now);
}
