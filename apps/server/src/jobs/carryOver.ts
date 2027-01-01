import { type Day, dayOf } from "@enzo/shared";
import { inTransaction, type Queryable } from "../db/open.ts";
import {
  addTaskMove,
  earliestUnfinishedDay,
  listTasks,
  nextPosition,
  updateTask,
} from "../db/tasks.ts";
import { moveByCarryOver } from "../domain/tasks.ts";

/**
 * Carries every task left unfinished on a past day over to today, one day at a
 * time, so that each day passed saves a task move. What is due comes from the
 * tasks themselves, so a second run, or one after the clock went back, finds
 * nothing to do. Jobs and routes call `runCatchUp`, which saves snapshots too. This
 * is for a route that may have left a task on a past day, after its write and
 * inside its transaction.
 */
export function runCarryOver(db: Queryable, now: Date): void {
  const today = dayOf(now);
  let day = earliestUnfinishedDay(db, today);
  while (day !== undefined) {
    carryOneDay(db, day, now);
    day = earliestUnfinishedDay(db, today);
  }
}

/** Puts a day's unfinished tasks last on the next day, in the order they have. */
export function carryOneDay(db: Queryable, day: Day, now: Date): void {
  const move = moveByCarryOver(day, now);
  inTransaction(db, (tx) => {
    for (const { task } of listTasks(tx, day)) {
      if (task.doneOn === null) {
        updateTask(tx, task.id, { day: move.toDay }, nextPosition(tx, move.toDay));
        addTaskMove(tx, task.id, move);
      }
    }
  });
}
