import { type Day, dayOf, type NewWorkSession, splitSession, type WorkSession } from "@enzo/shared";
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

/** Refuses a session that ends later than `now`, as does any that starts later. */
export function refuseInFuture(session: NewWorkSession, now: Date): void {
  if (Date.parse(session.endedAt) > now.getTime()) {
    throw new ConflictError("A session can't be in the future.", "session_in_future");
  }
}

/**
 * Refuses a session that overlaps one of the others: each starts before the
 * other ends. A running one counts as ending at `now`.
 */
export function refuseOverlap(
  session: NewWorkSession,
  others: readonly Pick<WorkSession, "startedAt" | "endedAt">[],
  now: Date,
): void {
  const start = Date.parse(session.startedAt);
  const end = Date.parse(session.endedAt);
  const overlaps = others.some((other) => {
    const otherEnd = other.endedAt === null ? now.getTime() : Date.parse(other.endedAt);
    return start < otherEnd && Date.parse(other.startedAt) < end;
  });
  if (overlaps) {
    throw new ConflictError("This session overlaps another one.", "session_overlap");
  }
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
