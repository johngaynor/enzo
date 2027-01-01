import {
  type HoursTarget,
  type MonthlySnapshotWork,
  type Period,
  periodAfter,
  periodOf,
  type StressRating,
  type WeeklySnapshotWork,
  type WorkSession,
} from "@enzo/shared";
import { targetOfWeek } from "./hoursTargets.ts";
import { workedInPeriod } from "./workSessions.ts";

/**
 * The work part of the snapshot of a week at `now`. `ratings` are those made in the week,
 * newest first and then the higher id first. They are given oldest first, with no note.
 */
export function weeklyWork(
  sessions: readonly Pick<WorkSession, "startedAt" | "endedAt">[],
  targets: readonly Pick<HoursTarget, "hoursPerWeek" | "appliesFrom">[],
  ratings: readonly StressRating[],
  week: Period,
  now: Date,
): WeeklySnapshotWork {
  return {
    ...workedInPeriod(sessions, week, now),
    hoursTarget: targetOfWeek(targets, week),
    ratings: withoutNotes(ratings),
  };
}

/**
 * The work part of the snapshot of a month at `now`. It has the target of each week with a
 * day in the month, also of one that began in the month before. `ratings` are those made in
 * the month, in the order that `weeklyWork` takes them, and are given as it gives them.
 */
export function monthlyWork(
  sessions: readonly Pick<WorkSession, "startedAt" | "endedAt">[],
  targets: readonly Pick<HoursTarget, "hoursPerWeek" | "appliesFrom">[],
  ratings: readonly StressRating[],
  month: Period,
  now: Date,
): MonthlySnapshotWork {
  const hoursTargets: MonthlySnapshotWork["hoursTargets"] = [];
  let week = periodOf("weekly", month.firstDay);
  // Days written as YYYY-MM-DD sort as text.
  while (week.firstDay <= month.lastDay) {
    hoursTargets.push({ firstDay: week.firstDay, hoursPerWeek: targetOfWeek(targets, week) });
    week = periodAfter(week);
  }
  return {
    ...workedInPeriod(sessions, month, now),
    hoursTargets,
    ratings: withoutNotes(ratings),
  };
}

/** The level and time of each rating, in the opposite order. */
function withoutNotes(ratings: readonly StressRating[]): WeeklySnapshotWork["ratings"] {
  return ratings.map(({ level, ratedAt }) => ({ level, ratedAt })).reverse();
}
