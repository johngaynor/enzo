import { type Day, dayOf, splitSession, type WorkSession } from "@enzo/shared";
import { ConflictError } from "./errors.ts";

/** Refuses a clock in while a session runs, so that there is one running session at most. */
export function refuseSecondClockIn(running: WorkSession | undefined): void {
  if (running) {
    throw new ConflictError("You are already clocked in.", "already_clocked_in");
  }
}

/** The running session, which a clock out ends. Refuses when there is none. */
export function runningOrRefuse(running: WorkSession | undefined): WorkSession {
  if (!running) {
    throw new ConflictError("You are not clocked in.", "not_clocked_in");
  }
  return running;
}

/**
 * The end to record for a session that is ended at `now`. It is the session's
 * start when the computer's clock has gone back past that.
 */
export function momentEnded(session: Pick<WorkSession, "startedAt">, now: Date): string {
  return new Date(Math.max(now.getTime(), Date.parse(session.startedAt))).toISOString();
}

/**
 * Whether some of a session falls on a local day. One that ends at midnight
 * isn't on the day that starts then. A running one is on each day from its
 * start to today.
 */
export function touchesDay(
  session: Pick<WorkSession, "startedAt" | "endedAt">,
  day: Day,
  now: Date,
): boolean {
  // At midnight exactly, a running session has no part yet on the day that starts.
  const runsToday =
    session.endedAt === null &&
    Date.parse(session.startedAt) <= now.getTime() &&
    day === dayOf(now);
  return runsToday || splitSession(session, now).some((part) => part.day === day);
}
