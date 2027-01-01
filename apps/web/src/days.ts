import {
  type Day,
  dayOf,
  localDate,
  monthNames,
  type Period,
  type PeriodKind,
  parts,
  periodOf,
  quarterNumber,
  shortDay,
  shortMonthNames,
  weekdayDay,
} from "@enzo/shared";

export { shortDay, weekdayDay };

/** The first and the last day that the timeline in `@enzo/ui` can draw. */
export const firstTimelineDay: Day = "0001-01-01";
export const lastTimelineDay: Day = "9999-12-31";

/** A day with its weekday, "Tue 12 Jan", or "Today". */
export function dayOrToday(day: Day, today: Day): string {
  return day === today ? "Today" : weekdayDay(day, today);
}

/** The days from one to another, such as "4 to 10 Jan" or "15 Feb to 7 Mar", and "4 Jan" for one day. */
export function dayRange(start: Day, end: Day, today: Day): string {
  const last = shortDay(end, today);
  if (start === end) {
    return last;
  }
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  return `${sameMonth ? Number(start.slice(8)) : shortDay(start, today)} to ${last}`;
}

/** A moment's local time on the 24-hour clock, such as 09:41. */
export function timeOf(moment: Date): string {
  const hours = String(moment.getHours()).padStart(2, "0");
  const minutes = String(moment.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

/** The moment of a local time such as "13:05" on a day, as `timeOf` writes it. */
export function momentAt(day: Day, time: string): Date {
  const [year, month, date] = parts(day);
  const moment = localDate(year, month - 1, date);
  // Set on the clock, and not added to midnight, since a day can have 23 or 25 hours.
  moment.setHours(Number(time.slice(0, 2)), Number(time.slice(3, 5)));
  return moment;
}

/** A moment's day and time, "Wed 13 Jan, 12:00", with the year only when it isn't today's. */
export function dayAndTime(moment: Date, today: Day): string {
  return `${weekdayDay(dayOf(moment), today)}, ${timeOf(moment)}`;
}

/** A moment's day and time, always with the year, such as "6 Dec 2026, 19:42". */
export function momentWithYear(moment: Date): string {
  const day = dayOf(moment);
  const month = shortMonthNames[monthIndex(day)];
  return `${Number(day.slice(8))} ${month} ${yearOf(day)}, ${timeOf(moment)}`;
}

/** How far a date moved from one day to another, signed: "+14 days", "+1 day" or "−7 days". */
export function slipBetween(from: Day, to: Day): string {
  // A day alone is read as midnight in UTC, where every day has 24 hours.
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
  const count = Math.abs(days);
  return `${days < 0 ? "−" : "+"}${count} ${count === 1 ? "day" : "days"}`;
}

/** The calendar quarter that a day is in, such as "Quarter 1, 2027". */
export function quarterOf(day: Day): string {
  return `Quarter ${quarterNumber(day)}, ${yearOf(day)}`;
}

/** The months from one day to another in the same year, such as "Apr to Jun 2027". */
export function monthRange(start: Day, end: Day): string {
  const [first, last] = [shortMonthNames[monthIndex(start)], shortMonthNames[monthIndex(end)]];
  return `${first} to ${last} ${yearOf(end)}`;
}

/** The same months as `monthRange`, in full, such as "April to June 2027". */
export function fullMonthRange(start: Day, end: Day): string {
  return `${monthNames[monthIndex(start)]} to ${monthAndYear(end)}`;
}

/** The calendar month that a day is in, such as "January 2027". */
export function monthAndYear(day: Day): string {
  return `${monthNames[monthIndex(day)]} ${yearOf(day)}`;
}

/** The last day of the last week whose days can all be written. */
const lastWeekEnd: Day = "9999-12-26";

/**
 * The week, month or quarter that holds the day in the address, or the current one
 * when there is none, or when it is in a week with days that can't be written.
 */
export function periodShown(kind: PeriodKind, day: Day | undefined, today: Day): Period {
  const canShow = day !== undefined && (kind !== "weekly" || day <= lastWeekEnd);
  return periodOf(kind, canShow ? day : today);
}

/** A period as Enzo writes it: "4 to 10 Jan", "January 2027" or "Jan to Mar 2027". */
export function periodName({ kind, firstDay, lastDay }: Period, today: Day): string {
  if (kind === "weekly") {
    return dayRange(firstDay, lastDay, today);
  }
  return kind === "monthly" ? monthAndYear(firstDay) : monthRange(firstDay, lastDay);
}

const yearOf = (day: Day) => Number(day.slice(0, 4));
const monthIndex = (day: Day) => Number(day.slice(5, 7)) - 1;
