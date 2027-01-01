import { type Day, dayOf, localDate, type NewWorkSession, type WorkSession } from "@enzo/shared";
import { dayAndTime, momentAt, timeOf } from "./days.ts";

/** When a session began, such as "13:05", with its day when that isn't today. */
export const startText = (start: Date, today: Day) =>
  dayOf(start) === today ? timeOf(start) : dayAndTime(start, today);

/** What a session is called: when it ran, such as "08:02 to 11:37" or "Wed 13 Jan, 22:10 to now". */
export function sessionTitle(
  { startedAt, endedAt }: Pick<WorkSession, "startedAt" | "endedAt">,
  today: Day,
): string {
  const end = endedAt === null ? "now" : timeOf(new Date(endedAt));
  return `${startText(new Date(startedAt), today)} to ${end}`;
}

const wholeMinutes = (moment: Date) => Math.floor(moment.getTime() / 60_000);

/**
 * The minutes that the clock turned between two moments, whose seconds don't count.
 * So a length always fits the times that show beside it. It is 0 when the end is
 * before the start, as when the clock of this device is behind the server's.
 */
export function minutesBetween(start: Date, end: Date): number {
  return Math.max(0, wholeMinutes(end) - wholeMinutes(start));
}

/** The minutes of a session that are on the day of `now`, up to `now` while it runs. */
export function minutesToday(
  { startedAt, endedAt }: Pick<WorkSession, "startedAt" | "endedAt">,
  now: Date,
): number {
  const start = new Date(startedAt);
  const midnight = localDate(now.getFullYear(), now.getMonth(), now.getDate());
  return minutesBetween(
    start < midnight ? midnight : start,
    endedAt === null ? now : new Date(endedAt),
  );
}

/**
 * Whether some of a finished session is on today, as the server's list of a day has
 * it. One that began earlier and ended at today's 00:00 isn't.
 */
export function touchesToday(
  { startedAt, endedAt }: Pick<NewWorkSession, "startedAt" | "endedAt">,
  today: Day,
): boolean {
  const midnight = momentAt(today, "00:00");
  return new Date(startedAt) >= midnight || new Date(endedAt) > midnight;
}

/** A length as Enzo writes it, such as "1h 05m", "0h 45m" or "26h 10m". */
export function lengthText(minutes: number): string {
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}

export const sessionCount = (count: number) => `${count} ${count === 1 ? "session" : "sessions"}`;

/** What the work clock says, as plain text. */
export type ClockReading = {
  /** When the running session began, such as "since 13:05", or `null` while none runs. */
  since: string | null;
  /** The whole line, such as "Clocked in since 13:05" or "Clocked out at 17:50". */
  status: string;
  /** The time on the clock, such as "1h 37m", or `null` with no session today. */
  value: string | null;
  /** What the value is, such as "this session · 5h 12m today". */
  label: string;
};

/** What the clock says of today's sessions, of which one with no end is running. */
export function readClock(sessions: WorkSession[], now: Date): ClockReading {
  const workedToday = lengthText(
    sessions.reduce((sum, session) => sum + minutesToday(session, now), 0),
  );
  const running = sessions.find(({ endedAt }) => endedAt === null);

  if (running) {
    const start = new Date(running.startedAt);
    const since = `since ${startText(start, dayOf(now))}`;
    return {
      since,
      status: `Clocked in ${since}`,
      value: lengthText(minutesBetween(start, now)),
      label: `this session · ${workedToday} today`,
    };
  }
  if (sessions.length === 0) {
    return { since: null, status: "Not clocked in", value: null, label: "no sessions today" };
  }
  const ends = sessions.map(({ endedAt }) => (endedAt === null ? 0 : Date.parse(endedAt)));
  return {
    since: null,
    status: `Clocked out at ${timeOf(new Date(Math.max(...ends)))}`,
    value: workedToday,
    label: `worked today, in ${sessionCount(sessions.length)}`,
  };
}
