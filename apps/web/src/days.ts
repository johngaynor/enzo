import {
  type Day,
  dayOf,
  type Period,
  type PeriodKind,
  periodOf,
  quarterNumber,
} from "@enzo/shared";

/** The first and the last day that the timeline in `@enzo/ui` can draw. */
export const firstTimelineDay: Day = "0001-01-01";
export const lastTimelineDay: Day = "9999-12-31";

// Not `Intl`, which writes "Sept" in some browsers. The date picker writes "Sep".
const monthNames = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const months = monthNames.map((name) => name.slice(0, 3));
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** A day as Enzo writes it, "28 Mar", with the year only when it isn't today's. */
export function shortDay(day: Day, today: Day): string {
  // At noon, so that no clock change moves the day.
  const date = new Date(`${day}T12:00`);
  const shown = `${date.getDate()} ${months[date.getMonth()]}`;
  return day.slice(0, 4) === today.slice(0, 4) ? shown : `${shown} ${date.getFullYear()}`;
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

/** A day with its weekday, "Tue 12 Jan", with the year only when it isn't today's. */
export function weekdayDay(day: Day, today: Day): string {
  const date = new Date(`${day}T12:00`);
  return `${weekdays[date.getDay()]} ${shortDay(day, today)}`;
}

/** A moment's local time on the 24-hour clock, such as 09:41. */
export function timeOf(moment: Date): string {
  const hours = String(moment.getHours()).padStart(2, "0");
  const minutes = String(moment.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

/** A moment's day and time, "Wed 13 Jan, 12:00", with the year only when it isn't today's. */
export function dayAndTime(moment: Date, today: Day): string {
  return `${weekdayDay(dayOf(moment), today)}, ${timeOf(moment)}`;
}

/** A moment's day and time, always with the year, such as "6 Dec 2026, 19:42". */
export function momentWithYear(moment: Date): string {
  const day = dayOf(moment);
  return `${Number(day.slice(8))} ${months[monthIndex(day)]} ${yearOf(day)}, ${timeOf(moment)}`;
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
  return `${months[monthIndex(start)]} to ${months[monthIndex(end)]} ${yearOf(end)}`;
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
