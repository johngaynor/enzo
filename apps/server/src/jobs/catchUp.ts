import {
  type Day,
  dayAfter,
  dayOf,
  freezesAt,
  isDayOpen,
  type Period,
  periodAfter,
  periodFreezesAt,
  periodOf,
} from "@enzo/shared";
import { type Db, inTransaction } from "../db/open.ts";
import {
  addSnapshot,
  earliestDailySnapshotDay,
  earliestDayOnRecord,
  newestSnapshotStart,
  readDailyContent,
  readWeeklyContent,
} from "../db/snapshots.ts";
import { earliestUnfinishedDay } from "../db/tasks.ts";
import { carryOneDay } from "./carryOver.ts";

/**
 * Does all that the clock has made due, one day at a time: carries the tasks
 * left unfinished on a past day over to the next, and saves the snapshot of a
 * day once it is frozen. A week is saved as soon as its Sunday is, before the next
 * day is carried over or saved. What is due comes from the data, so a second run, or
 * one after the clock went back, finds nothing to do.
 *
 * Every route that changes a task, a deliverable or a goal calls it first, so that
 * a change made from noon can't get into the day or the week that is frozen by then.
 * So does one whose answer depends on it. Call it outside a transaction, which is why
 * it takes a `Db`: what it saved then stays saved when the route refuses.
 */
export function runCatchUp(db: Db, now: Date): void {
  const today = dayOf(now);
  while (true) {
    const weekToSave = nextWeekToSave(db, now);
    if (weekToSave !== undefined) {
      saveOneWeek(db, weekToSave, now);
      continue;
    }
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
  const newest = newestSnapshotStart(db, "daily");
  const next = newest === undefined ? earliestDayOnRecord(db) : dayAfter(newest);
  return next !== undefined && !isDayOpen(next, now) ? next : undefined;
}

/**
 * The one week whose snapshot can be saved next, or undefined when it isn't frozen
 * yet or its Sunday isn't saved. The first is that of the earliest day saved.
 */
function nextWeekToSave(db: Db, now: Date): Period | undefined {
  const earliestDay = earliestDailySnapshotDay(db);
  const newestDay = newestSnapshotStart(db, "daily");
  if (earliestDay === undefined || newestDay === undefined) {
    return undefined;
  }
  const newest = newestSnapshotStart(db, "weekly");
  const next =
    newest === undefined
      ? periodOf("weekly", earliestDay)
      : periodAfter(periodOf("weekly", newest));
  const isDue = newestDay >= next.lastDay && now.getTime() >= periodFreezesAt(next).getTime();
  return isDue ? next : undefined;
}

function saveOneDay(db: Db, day: Day): void {
  inTransaction(db, (tx) => {
    addSnapshot(tx, "daily", day, freezesAt(day).toISOString(), readDailyContent(tx, day));
  });
}

/** Each of the week's days is frozen at `now`, so its counts are those that the days were saved with. */
function saveOneWeek(db: Db, week: Period, now: Date): void {
  inTransaction(db, (tx) => {
    const frozenAt = periodFreezesAt(week).toISOString();
    addSnapshot(tx, "weekly", week.firstDay, frozenAt, readWeeklyContent(tx, week, now));
  });
}
