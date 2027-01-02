import {
  type Day,
  type MonthlySnapshotWork,
  MonthlySnapshotWorkSchema,
  type Period,
  type StressRatingWithContributors,
  type WeeklySnapshotWork,
  WeeklySnapshotWorkSchema,
} from "@enzo/shared";
import { and, eq } from "drizzle-orm";
import { dayBounds } from "../domain/days.ts";
import { withContributors } from "../domain/stressRatings.ts";
import { monthlyWork, weeklyWork } from "../domain/workSnapshots.ts";
import { listHoursTargets } from "./hoursTargets.ts";
import type { Queryable } from "./open.ts";
import { workSnapshots } from "./schema.ts";
import { listContributorsOf, listStressRatings } from "./stressRatings.ts";
import { listWorkSessions } from "./workSessions.ts";

/** The work part of the snapshots of each kind that has one. */
type SavedWork = {
  weekly: WeeklySnapshotWork;
  monthly: MonthlySnapshotWork;
};

/** The work part of the snapshot of a week at `now`, worked out from live data. */
export function readWeeklyWork(db: Queryable, week: Period, now: Date): WeeklySnapshotWork {
  return weeklyWork(listWorkSessions(db), listHoursTargets(db), ratingsIn(db, week), week, now);
}

/** The work part of the snapshot of a month at `now`, worked out from live data. */
export function readMonthlyWork(db: Queryable, month: Period, now: Date): MonthlySnapshotWork {
  return monthlyWork(listWorkSessions(db), listHoursTargets(db), ratingsIn(db, month), month, now);
}

function ratingsIn(db: Queryable, period: Period): StressRatingWithContributors[] {
  const { from } = dayBounds(period.firstDay);
  const { until } = dayBounds(period.lastDay);
  const ratings = listStressRatings(db, from.toISOString(), until.toISOString());
  return withContributors(ratings, listContributorsOf(db, ratings));
}

/** The saved work part of the week from its Monday, or undefined when it has none. */
export function findWeeklyWork(db: Queryable, firstDay: Day): WeeklySnapshotWork | undefined {
  const row = findWorkSnapshot(db, "weekly", firstDay);
  return row && WeeklySnapshotWorkSchema.parse(row.content);
}

/** The saved work part of the month from its 1st, or undefined when it has none. */
export function findMonthlyWork(db: Queryable, firstDay: Day): MonthlySnapshotWork | undefined {
  const row = findWorkSnapshot(db, "monthly", firstDay);
  return row && MonthlySnapshotWorkSchema.parse(row.content);
}

function findWorkSnapshot(db: Queryable, kind: keyof SavedWork, periodStart: Day) {
  return db
    .select({ content: workSnapshots.content })
    .from(workSnapshots)
    .where(and(eq(workSnapshots.kind, kind), eq(workSnapshots.periodStart, periodStart)))
    .get();
}

/** Saves the work part of a period's snapshot. The database refuses a second one of the same period. */
export function addWorkSnapshot<Kind extends keyof SavedWork>(
  db: Queryable,
  kind: Kind,
  periodStart: Day,
  frozenAt: string,
  content: SavedWork[Kind],
): void {
  db.insert(workSnapshots).values({ kind, periodStart, frozenAt, content }).run();
}
