import {
  type Day,
  type Period,
  type WeeklySnapshotWork,
  WeeklySnapshotWorkSchema,
} from "@enzo/shared";
import { and, eq } from "drizzle-orm";
import { dayBounds } from "../domain/days.ts";
import { weeklyWork } from "../domain/workSnapshots.ts";
import { listHoursTargets } from "./hoursTargets.ts";
import type { Queryable } from "./open.ts";
import { workSnapshots } from "./schema.ts";
import { listStressRatings } from "./stressRatings.ts";
import { listWorkSessions } from "./workSessions.ts";

/** The work part of the snapshot of a week at `now`, worked out from live data. */
export function readWeeklyWork(db: Queryable, week: Period, now: Date): WeeklySnapshotWork {
  const { from } = dayBounds(week.firstDay);
  const { until } = dayBounds(week.lastDay);
  const ratings = listStressRatings(db, from.toISOString(), until.toISOString());
  return weeklyWork(listWorkSessions(db), listHoursTargets(db), ratings, week, now);
}

/** The saved work part of the week from its Monday, or undefined when it has none. */
export function findWeeklyWork(db: Queryable, firstDay: Day): WeeklySnapshotWork | undefined {
  const row = db
    .select({ content: workSnapshots.content })
    .from(workSnapshots)
    .where(and(eq(workSnapshots.kind, "weekly"), eq(workSnapshots.periodStart, firstDay)))
    .get();
  return row && WeeklySnapshotWorkSchema.parse(row.content);
}

/** Saves the work part of a period's snapshot. The database refuses a second one of the same period. */
export function addWorkSnapshot(
  db: Queryable,
  kind: "weekly",
  periodStart: Day,
  frozenAt: string,
  content: WeeklySnapshotWork,
): void {
  db.insert(workSnapshots).values({ kind, periodStart, frozenAt, content }).run();
}
