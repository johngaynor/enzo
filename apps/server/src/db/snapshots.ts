import {
  type DailySnapshotContent,
  DailySnapshotContentSchema,
  type Day,
  dayOf,
  daysIn,
  isDayOpen,
  type Period,
  type WeeklySnapshotContent,
} from "@enzo/shared";
import { and, desc, eq, max, min } from "drizzle-orm";
import { slipOf } from "../domain/deliverables.ts";
import { dailyContent, deliverablesNamedIn, weeklyContent } from "../domain/snapshots.ts";
import {
  listDeliverablesFinishedOn,
  listDeliverablesWithDateChanges,
  listDeliverableTitles,
} from "./deliverables.ts";
import type { Queryable } from "./open.ts";
import { deliverables, snapshots, taskMoves, tasks } from "./schema.ts";
import { listTasksLinkedTo } from "./tasks.ts";

/** The latest day that has a saved snapshot, or undefined when none has. */
export function newestDailySnapshotDay(db: Queryable): Day | undefined {
  const newest = db
    .select({ day: max(snapshots.periodStart) })
    .from(snapshots)
    .where(eq(snapshots.kind, "daily"))
    .get();
  return newest?.day ?? undefined;
}

/** Every day that has a saved snapshot, newest first. */
export function listDailySnapshotDays(db: Queryable): Day[] {
  return (
    db
      .select({ day: snapshots.periodStart })
      .from(snapshots)
      .where(eq(snapshots.kind, "daily"))
      // Days written as YYYY-MM-DD sort as text.
      .orderBy(desc(snapshots.periodStart))
      .all()
      .map(({ day }) => day)
  );
}

/**
 * The earliest day that a task is on, was done for or was moved from, or that a
 * deliverable was finished on. Undefined when there is no such day.
 */
export function earliestDayOnRecord(db: Queryable): Day | undefined {
  const ofTasks = db
    .select({ day: min(tasks.day), doneOn: min(tasks.doneOn) })
    .from(tasks)
    .get();
  const ofMoves = db
    .select({ day: min(taskMoves.fromDay) })
    .from(taskMoves)
    .get();
  const ofDeliverables = db
    .select({ day: min(deliverables.finishedOn) })
    .from(deliverables)
    .get();
  // Days written as YYYY-MM-DD sort as text.
  return [ofTasks?.day, ofTasks?.doneOn, ofMoves?.day, ofDeliverables?.day]
    .filter((day) => day != null)
    .sort()[0];
}

/** What the daily snapshot of a day shows, worked out from the data as it is now. */
export function readDailyContent(db: Queryable, day: Day): DailySnapshotContent {
  const found = listTasksLinkedTo(db, day);
  const deliverableIds = found.flatMap(({ task }) => task.deliverableId ?? []);
  const titles = listDeliverableTitles(db, deliverableIds);
  return dailyContent(day, found, titles, listDeliverablesFinishedOn(db, day));
}

/** What the saved snapshot of a day shows, or undefined when the day has none. */
export function findDailySnapshot(db: Queryable, day: Day): DailySnapshotContent | undefined {
  const row = db
    .select({ content: snapshots.content })
    .from(snapshots)
    .where(and(eq(snapshots.kind, "daily"), eq(snapshots.periodStart, day)))
    .get();
  return row && DailySnapshotContentSchema.parse(row.content);
}

/**
 * What the weekly snapshot of a week shows at `now`: each day that is frozen as it
 * was saved, and the others from live data. The deliverables have their titles as
 * they are now, and a deleted one the last that its days have. What slipped is
 * always from live data.
 */
export function readWeeklyContent(db: Queryable, week: Period, now: Date): WeeklySnapshotContent {
  const found = daysIn(week).map((day) => ({
    day,
    content: isDayOpen(day, now) ? readDailyContent(db, day) : findDailySnapshot(db, day),
  }));
  const named = found.flatMap(({ content }) => (content ? deliverablesNamedIn(content) : []));
  const ids = new Set(named.map(({ id }) => id));
  const today = dayOf(now);
  const slipped = listDeliverablesWithDateChanges(db).flatMap(
    ({ deliverable, dateChanges }) => slipOf(deliverable, dateChanges, week, today) ?? [],
  );
  return weeklyContent(found, listDeliverableTitles(db, [...ids]), slipped);
}

/** Saves the snapshot of a day. The database refuses a second one of the same day. */
export function addDailySnapshot(
  db: Queryable,
  day: Day,
  frozenAt: string,
  content: DailySnapshotContent,
): void {
  db.insert(snapshots).values({ kind: "daily", periodStart: day, frozenAt, content }).run();
}
