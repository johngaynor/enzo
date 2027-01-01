import {
  type DailySnapshotContent,
  DailySnapshotContentSchema,
  type Day,
  type Deliverable,
  dayOf,
  daysIn,
  isDayOpen,
  type MonthlySnapshotContent,
  MonthlySnapshotContentSchema,
  type Period,
  type QuarterlySnapshotContent,
  QuarterlySnapshotContentSchema,
  type WeeklySnapshotContent,
  WeeklySnapshotContentSchema,
} from "@enzo/shared";
import { and, desc, eq, max, min } from "drizzle-orm";
import { slipOf } from "../domain/deliverables.ts";
import {
  dailyContent,
  deliverablesNamedIn,
  monthlyContent,
  quarterlyContent,
  weeklyContent,
} from "../domain/snapshots.ts";
import {
  listDeliverables,
  listDeliverablesFinishedOn,
  listDeliverableTitles,
} from "./deliverables.ts";
import { listGoalsWithDateChanges } from "./goals.ts";
import type { Queryable } from "./open.ts";
import { deliverables, snapshots, taskMoves, tasks } from "./schema.ts";
import { listTasksLinkedTo } from "./tasks.ts";

/** What the snapshots of each kind show. */
export type SavedContent = {
  daily: DailySnapshotContent;
  weekly: WeeklySnapshotContent;
  monthly: MonthlySnapshotContent;
  quarterly: QuarterlySnapshotContent;
};

type SavedKind = keyof SavedContent;

/** The kinds of period longer than a day that are saved. */
export type SavedPeriodKind = Exclude<SavedKind, "daily">;

const PERIOD_CONTENT_SCHEMAS: {
  [Kind in SavedPeriodKind]: { parse(content: unknown): SavedContent[Kind] };
} = {
  weekly: WeeklySnapshotContentSchema,
  monthly: MonthlySnapshotContentSchema,
  quarterly: QuarterlySnapshotContentSchema,
};

/** The first day of the latest period of a kind that has a saved snapshot, or undefined when none has. */
export function newestSnapshotStart(db: Queryable, kind: SavedKind): Day | undefined {
  const newest = db
    .select({ day: max(snapshots.periodStart) })
    .from(snapshots)
    .where(eq(snapshots.kind, kind))
    .get();
  return newest?.day ?? undefined;
}

/** The earliest day that has a saved snapshot, or undefined when none has. */
export function earliestDailySnapshotDay(db: Queryable): Day | undefined {
  const earliest = db
    .select({ day: min(snapshots.periodStart) })
    .from(snapshots)
    .where(eq(snapshots.kind, "daily"))
    .get();
  return earliest?.day ?? undefined;
}

/** The first day of every period of a kind that has a saved snapshot, newest first. */
export function listSnapshotStarts(db: Queryable, kind: SavedKind): Day[] {
  return (
    db
      .select({ day: snapshots.periodStart })
      .from(snapshots)
      .where(eq(snapshots.kind, kind))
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
  const row = findSnapshot(db, "daily", day);
  return row && DailySnapshotContentSchema.parse(row.content);
}

/** What the saved snapshot of the period from its first day shows, or undefined when it has none. */
export function findPeriodSnapshot<Kind extends SavedPeriodKind>(
  db: Queryable,
  kind: Kind,
  firstDay: Day,
): SavedContent[Kind] | undefined {
  const row = findSnapshot(db, kind, firstDay);
  return row && PERIOD_CONTENT_SCHEMAS[kind].parse(row.content);
}

function findSnapshot(db: Queryable, kind: SavedKind, periodStart: Day) {
  return db
    .select({ content: snapshots.content })
    .from(snapshots)
    .where(and(eq(snapshots.kind, kind), eq(snapshots.periodStart, periodStart)))
    .get();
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
  const slipped = listDeliverables(db).flatMap(
    ({ deliverable, dateChanges }) => slipOf(deliverable, dateChanges, week, today) ?? [],
  );
  return weeklyContent(found, listDeliverableTitles(db, [...ids]), slipped);
}

/**
 * What the quarterly snapshot of a quarter shows at `now`, worked out from the goals as
 * they are now, the changes of their target dates and the deliverables they have now.
 */
export function readQuarterlyContent(
  db: Queryable,
  quarter: Period,
  now: Date,
): QuarterlySnapshotContent {
  const byGoal = new Map<number, Deliverable[]>();
  for (const { deliverable } of listDeliverables(db)) {
    const own = byGoal.get(deliverable.goalId) ?? [];
    own.push(deliverable);
    byGoal.set(deliverable.goalId, own);
  }
  const found = listGoalsWithDateChanges(db).map((each) => ({
    ...each,
    deliverables: byGoal.get(each.goal.id) ?? [],
  }));
  return quarterlyContent(quarter, found, now);
}

/**
 * What the monthly snapshot of a month shows at `now`, worked out from live data. It has
 * the goals and deliverables there are now, with their titles as they are now, and judges
 * them as the month's last day ended, or at `now` in the month in progress.
 */
export function readMonthlyContent(
  db: Queryable,
  month: Period,
  now: Date,
): MonthlySnapshotContent {
  return monthlyContent(listGoalsWithDateChanges(db), listDeliverables(db), month, now);
}

/** Saves the snapshot of a day or a longer period. The database refuses a second one of the same period. */
export function addSnapshot<Kind extends SavedKind>(
  db: Queryable,
  kind: Kind,
  periodStart: Day,
  frozenAt: string,
  content: SavedContent[Kind],
): void {
  db.insert(snapshots).values({ kind, periodStart, frozenAt, content }).run();
}
