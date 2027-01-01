import type {
  HoursTarget,
  Period,
  StressRating,
  WeeklySnapshotWork,
  WorkSession,
} from "@enzo/shared";
import { targetOfWeek } from "./hoursTargets.ts";
import { workedInWeek } from "./workSessions.ts";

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
    ...workedInWeek(sessions, week, now),
    hoursTarget: targetOfWeek(targets, week),
    ratings: ratings.map(({ level, ratedAt }) => ({ level, ratedAt })).reverse(),
  };
}
