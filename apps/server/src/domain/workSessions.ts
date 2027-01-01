import {
  type Day,
  dayOf,
  daysIn,
  type EditWorkSession,
  isEndOnOrAfterStart,
  type Period,
  SESSION_END_BEFORE_START,
  splitSession,
  type WorkSession,
  type WorkWeek,
} from "@enzo/shared";
import { dayBounds } from "./days.ts";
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

/** Refuses a new session, or an edit of one, that sends a time later than `now`. */
export function refuseInFuture(sent: EditWorkSession, now: Date): void {
  const isLater = (time: string | undefined) =>
    time !== undefined && Date.parse(time) > now.getTime();
  if (isLater(sent.startedAt) || isLater(sent.endedAt)) {
    throw new ConflictError("A session can't be in the future.", "session_in_future");
  }
}

/**
 * Refuses a session that overlaps one of the others: each starts before the
 * other ends. A running one counts as ending at `now`.
 */
export function refuseOverlap(
  session: Pick<WorkSession, "startedAt" | "endedAt">,
  others: readonly Pick<WorkSession, "startedAt" | "endedAt">[],
  now: Date,
): void {
  const endOf = ({ endedAt }: Pick<WorkSession, "endedAt">) =>
    endedAt === null ? now.getTime() : Date.parse(endedAt);
  const start = Date.parse(session.startedAt);
  const end = endOf(session);
  const overlaps = others.some(
    (other) => start < endOf(other) && Date.parse(other.startedAt) < end,
  );
  if (overlaps) {
    throw new ConflictError("This session overlaps another one.", "session_overlap");
  }
}

/**
 * Refuses an edit that would end a session before it starts, that sends a time
 * later than `now`, or that would make the session overlap another, in that order.
 * `sessions` is every saved one, and the edited one isn't compared with itself. An
 * edit with neither time changes nothing, so it is never refused.
 */
export function refuseSessionEdit(
  session: WorkSession,
  edit: EditWorkSession,
  sessions: readonly WorkSession[],
  now: Date,
): void {
  if (edit.startedAt === undefined && edit.endedAt === undefined) {
    return;
  }
  const edited = {
    startedAt: edit.startedAt ?? session.startedAt,
    endedAt: edit.endedAt ?? session.endedAt,
  };
  if (!isEndOnOrAfterStart(edited)) {
    throw new ConflictError(SESSION_END_BEFORE_START, "end_before_start");
  }
  refuseInFuture(edit, now);
  const others = sessions.filter((other) => other.id !== session.id);
  refuseOverlap(edited, others, now);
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

/**
 * How long was worked on each day of a period, and in all of it. A session counts
 * for each day by `splitSession`, and only for its part within the period. A
 * running one counts up to `now`.
 */
export function workedInPeriod(
  sessions: readonly Pick<WorkSession, "startedAt" | "endedAt">[],
  period: Period,
  now: Date,
): Pick<WorkWeek, "days" | "workedMs"> {
  const periodStart = dayBounds(period.firstDay).from.getTime();
  const periodEnd = dayBounds(period.lastDay).until.getTime();
  const workedOn = new Map<Day, number>();
  for (const session of sessions) {
    // Cut to the period before it is split: a mistyped year can make a session thousands of years
    // long, or start it before the year 0, whose days splitSession can't read.
    const start = Math.max(periodStart, Date.parse(session.startedAt));
    const end = Math.min(
      periodEnd,
      session.endedAt === null ? now.getTime() : Date.parse(session.endedAt),
    );
    // Outside the period, with no length, or a running one that the clock has gone back past.
    if (start >= end) {
      continue;
    }
    const cut = {
      startedAt: new Date(start).toISOString(),
      endedAt: new Date(end).toISOString(),
    };
    for (const part of splitSession(cut, now)) {
      const length = Date.parse(part.endedAt) - Date.parse(part.startedAt);
      workedOn.set(part.day, (workedOn.get(part.day) ?? 0) + length);
    }
  }
  const days = daysIn(period).map((day) => ({ day, workedMs: workedOn.get(day) ?? 0 }));
  return { days, workedMs: days.reduce((total, { workedMs }) => total + workedMs, 0) };
}
