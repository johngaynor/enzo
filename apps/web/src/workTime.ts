import {
  type Day,
  dayOf,
  localDate,
  type NewWorkSession,
  type Period,
  periodBefore,
  periodOf,
  type WorkSession,
  type WorkWeek,
} from "@enzo/shared";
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

/** A length as it stands under a day's bar, where there is little room, such as "8h 05". */
export const dayLengthText = (minutes: number) => lengthText(minutes).slice(0, -1);

/**
 * The whole minutes worked on each day of a week, and their sum, so that the total
 * always fits the days beside it. `current` gives today's minutes as the clock counts
 * them, in place of the server's. Leave it out for a week that is over.
 */
export function weekMinutes(
  week: Pick<WorkWeek, "days">,
  current?: { today: Day; minutes: number },
): { days: { day: Day; minutes: number }[]; total: number } {
  const days = week.days.map(({ day, workedMs }) => ({
    day,
    minutes: day === current?.today ? current.minutes : Math.round(workedMs / 60_000),
  }));
  return { days, total: days.reduce((sum, { minutes }) => sum + minutes, 0) };
}

/** An hours target as Enzo writes it, such as "40h", or "37h 30m" when it isn't whole. */
export function targetText(hours: number): string {
  const minutes = Math.round(hours * 60);
  return minutes % 60 === 0 ? `${minutes / 60}h` : lengthText(minutes);
}

/** What was worked in a week, such as "29h 35m of 40h". With no target it is "29h 35m", or "–" for nothing. */
export function workedText(minutes: number, hoursTarget: number | null): string {
  if (hoursTarget !== null) {
    return `${lengthText(minutes)} of ${targetText(hoursTarget)}`;
  }
  return minutes === 0 ? "–" : lengthText(minutes);
}

/** The three weeks before the one that holds today, newest first. */
export function pastWeeks(today: Day): Period[] {
  const last = periodBefore(periodOf("weekly", today));
  const secondLast = periodBefore(last);
  return [last, secondLast, periodBefore(secondLast)];
}

/** The hours where the bar of a target ends: the next 10 above it, so that there is room past the mark. */
export const targetBarEnd = (hours: number) => (Math.floor(hours / 10) + 1) * 10;
