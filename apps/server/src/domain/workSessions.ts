import { type Day, dayOf, type NewWorkSession, type WorkSession } from "@enzo/shared";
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
  const start = Date.parse(session.startedAt);
  // The last moment of a finished session is just before its end, and that of a running one is now.
  const last = session.endedAt === null ? now.getTime() : Date.parse(session.endedAt) - 1;
  // Not split at each midnight: a mistyped year can make a session thousands of years long, or
  // start it before the year 0, whose days splitSession can't read. They still sort first as text.
  const firstDay = dayOf(new Date(start));
  // A session with no length, or a running one that the clock has gone back past, is on its first day.
  const lastDay = dayOf(new Date(Math.max(start, last)));
  return firstDay <= day && day <= lastDay;
}
