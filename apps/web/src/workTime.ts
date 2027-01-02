import {
  type Day,
  dayOf,
  type HoursTarget,
  localDate,
  type MonthlySnapshotWork,
  type NewWorkSession,
  type Period,
  periodBefore,
  periodOf,
  type WorkSession,
  type WorkWeek,
  weekdayDay,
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
 * them, in place of the server's. Leave it out for a week that is over, and where the
 * server's hours as of the last read are shown, as in a snapshot of the open week.
 * It takes the days of a month too, for `monthMinutes`.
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

/** The days of one week that are in a month, and what was worked on them. */
export type MonthWeek = {
  /** The week's first day in the month, which isn't a Monday when the month's edge cuts it. */
  firstDay: Day;
  /** Its last day in the month. */
  lastDay: Day;
  days: { day: Day; minutes: number }[];
  total: number;
  /** Whether some of its days are in another month. */
  isCut: boolean;
  /** The target that applied, or `null` for none. A cut week has none, since it is for seven days. */
  hoursTarget: number | null;
};

/**
 * The whole minutes worked in a month, and in each of its weeks that has begun by today,
 * oldest first. Each day is rounded by itself, so that the weeks add up to the total.
 */
export function monthMinutes(
  { days: worked, hoursTargets }: Pick<MonthlySnapshotWork, "days" | "hoursTargets">,
  today: Day,
): { weeks: MonthWeek[]; total: number } {
  const { days, total } = weekMinutes({ days: worked });
  const byMonday = new Map<Day, Omit<MonthWeek, "isCut" | "hoursTarget">>();
  for (const each of days) {
    const { day, minutes } = each;
    const monday = periodOf("weekly", day).firstDay;
    const week = byMonday.get(monday) ?? { firstDay: day, lastDay: day, days: [], total: 0 };
    week.lastDay = day;
    week.days.push(each);
    week.total += minutes;
    byMonday.set(monday, week);
  }
  const weeks = [...byMonday]
    // Days are text with the year first, so they compare as they are.
    .filter(([, { firstDay }]) => firstDay <= today)
    .map(([monday, week]) => {
      const isCut = week.days.length < 7;
      const target = hoursTargets.find(({ firstDay }) => firstDay === monday);
      return { ...week, isCut, hoursTarget: isCut ? null : (target?.hoursPerWeek ?? null) };
    });
  return { weeks, total };
}

/** An hours target as Enzo writes it, such as "40h", or "37h 30m" when it isn't whole. */
export function targetText(hours: number): string {
  const minutes = Math.round(hours * 60);
  return minutes % 60 === 0 ? `${minutes / 60}h` : lengthText(minutes);
}

/**
 * Since when the newest hours target applies and what it was before, such as "40h from
 * Mon 11 Jan · 45h before". The targets are in order of the day they apply from. One with
 * the same hours as the one before it changed nothing, and neither did a first one with none.
 */
export function targetHistoryText(
  targets: readonly Pick<HoursTarget, "hoursPerWeek" | "appliesFrom">[],
  today: Day,
): string {
  const changes: Pick<HoursTarget, "hoursPerWeek" | "appliesFrom">[] = [];
  for (const target of targets) {
    if (target.hoursPerWeek !== (changes.at(-1)?.hoursPerWeek ?? null)) {
      changes.push(target);
    }
  }
  const current = changes.at(-1);
  if (!current) {
    return "– No target set yet";
  }
  const hoursOr = (hours: number | null, none: string) =>
    hours === null ? none : targetText(hours);
  const since = `${hoursOr(current.hoursPerWeek, "No target")} from ${weekdayDay(current.appliesFrom, today)}`;
  const before = changes.at(-2);
  return before ? `${since} · ${hoursOr(before.hoursPerWeek, "no target")} before` : since;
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

/** How much of these sessions is on the day of `now`, as the clock counts it. */
export const workedMinutes = (sessions: WorkSession[], now: Date) =>
  sessions.reduce((sum, session) => sum + minutesToday(session, now), 0);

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
  const workedToday = lengthText(workedMinutes(sessions, now));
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
