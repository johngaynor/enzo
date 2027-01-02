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
import { type Db, inTransaction, type Queryable } from "../db/open.ts";
import {
  addSnapshot,
  earliestDailySnapshotDay,
  earliestDayOnRecord,
  newestSnapshotStart,
  readDailyContent,
  readMonthlyContent,
  readQuarterlyContent,
  readWeeklyContent,
  type SavedContent,
  type SavedPeriodKind,
} from "../db/snapshots.ts";
import { earliestUnfinishedDay } from "../db/tasks.ts";
import { addWorkSnapshot, readMonthlyWork, readWeeklyWork } from "../db/workSnapshots.ts";
import { carryOneDay } from "./carryOver.ts";

/** The kinds of period that are saved, in the order they are when they end on the same day. */
const PERIOD_KINDS: readonly SavedPeriodKind[] = ["weekly", "monthly", "quarterly"];

const READ_CONTENT: {
  [Kind in SavedPeriodKind]: (db: Queryable, period: Period, now: Date) => SavedContent[Kind];
} = { weekly: readWeeklyContent, monthly: readMonthlyContent, quarterly: readQuarterlyContent };

/**
 * Does all that the clock has made due, one day at a time: carries the tasks
 * left unfinished on a past day over to the next, and saves the snapshot of a
 * day once it is frozen. A week, a month or a quarter is saved as soon as its last day
 * is, in that order, before the next day is carried over or saved. A week or a month is saved
 * with its work part, which has the hours, the target of each week and the stress ratings
 * with their contributors. What is due comes from the data, so a second run, or one after the
 * clock went back, finds nothing to do.
 *
 * Every route that changes a task, a deliverable, a goal, a work session, a stress rating, a
 * stress contributor or the hours target calls it first, so that a change made from noon
 * can't get into the day, the week, the month or the quarter that is frozen by then. So does
 * one whose answer depends on it. Call it outside a transaction, which is why it takes a
 * `Db`: what it saved then stays saved when the route refuses.
 */
export function runCatchUp(db: Db, now: Date): void {
  const today = dayOf(now);
  while (true) {
    if (saveNextPeriod(db, now)) {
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

/** Saves the one week, month or quarter that is due next, and says whether there was one. */
function saveNextPeriod(db: Db, now: Date): boolean {
  for (const kind of PERIOD_KINDS) {
    const period = nextPeriodToSave(db, kind, now);
    if (period !== undefined) {
      saveOnePeriod(db, kind, period, now);
      return true;
    }
  }
  return false;
}

/**
 * The one period of a kind whose snapshot can be saved next, or undefined when it isn't
 * frozen yet or its last day isn't saved. The first is that of the earliest day saved.
 */
function nextPeriodToSave(db: Db, kind: SavedPeriodKind, now: Date): Period | undefined {
  const earliestDay = earliestDailySnapshotDay(db);
  const newestDay = newestSnapshotStart(db, "daily");
  if (earliestDay === undefined || newestDay === undefined) {
    return undefined;
  }
  const newest = newestSnapshotStart(db, kind);
  const next =
    newest === undefined ? periodOf(kind, earliestDay) : periodAfter(periodOf(kind, newest));
  const isDue = newestDay >= next.lastDay && now.getTime() >= periodFreezesAt(next).getTime();
  return isDue ? next : undefined;
}

function saveOneDay(db: Db, day: Day): void {
  inTransaction(db, (tx) => {
    addSnapshot(tx, "daily", day, freezesAt(day).toISOString(), readDailyContent(tx, day));
  });
}

/**
 * Each of the period's days is frozen at `now`, so a week has the counts that its days
 * were saved with, and a month or a quarter is judged as its last day ended. The work part
 * of a week or a month goes in a table of its own, and is saved with the plans or neither
 * is. A quarter has none.
 */
function saveOnePeriod<Kind extends SavedPeriodKind>(
  db: Db,
  kind: Kind,
  period: Period,
  now: Date,
): void {
  inTransaction(db, (tx) => {
    const frozenAt = periodFreezesAt(period).toISOString();
    addSnapshot(tx, kind, period.firstDay, frozenAt, READ_CONTENT[kind](tx, period, now));
    if (kind === "weekly") {
      addWorkSnapshot(tx, "weekly", period.firstDay, frozenAt, readWeeklyWork(tx, period, now));
    } else if (kind === "monthly") {
      addWorkSnapshot(tx, "monthly", period.firstDay, frozenAt, readMonthlyWork(tx, period, now));
    }
  });
}
