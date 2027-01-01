import { localDate, type WorkSession } from "@enzo/shared";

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

/** A length as Enzo writes it, such as "1h 05m", "0h 45m" or "26h 10m". */
export function lengthText(minutes: number): string {
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}
