import { type Day, dayAfter, dayOf, freezesAt, isDayOpen } from "@enzo/shared";
import { type Db, inTransaction } from "../db/open.ts";
import {
  addDailySnapshot,
  earliestDayOnRecord,
  newestDailySnapshotDay,
  readDailyContent,
} from "../db/snapshots.ts";
import { earliestUnfinishedDay } from "../db/tasks.ts";
import { carryOneDay } from "./carryOver.ts";

/**
 * Does all that the clock has made due, one day at a time: carries the tasks
 * left unfinished on a past day over to the next, and saves the snapshot of a
 * day once it is frozen. What is due comes from the data, so a second run, or one
 * after the clock went back, finds nothing to do.
 *
 * Every route that changes a task, a deliverable or a goal calls it first, so that
 * a change made from noon can't get into the day that is frozen by then. So does
 * one whose answer depends on it. Call it outside a transaction, which is why it
 * takes a `Db`: what it saved then stays saved when the route refuses.
 */
export function runCatchUp(db: Db, now: Date): void {
  const today = dayOf(now);
  while (true) {
    const toCarry = earliestUnfinishedDay(db, today);
    const toSave = nextDayToSave(db, now);
    // Days written as YYYY-MM-DD sort as text. A day is carried over before it is saved.
    if (toCarry !== undefined && (toSave === undefined || toCarry <= toSave)) {
      carryOneDay(db, toCarry, now);
    } else if (toSave !== undefined) {
      saveOneDay(db, toSave);
    } else {
      return;
    }
  }
}

/** The one day whose snapshot can be saved next, or undefined when it isn't frozen yet. */
function nextDayToSave(db: Db, now: Date): Day | undefined {
  const newest = newestDailySnapshotDay(db);
  const next = newest === undefined ? earliestDayOnRecord(db) : dayAfter(newest);
  return next !== undefined && !isDayOpen(next, now) ? next : undefined;
}

function saveOneDay(db: Db, day: Day): void {
  inTransaction(db, (tx) => {
    addDailySnapshot(tx, day, freezesAt(day).toISOString(), readDailyContent(tx, day));
  });
}
