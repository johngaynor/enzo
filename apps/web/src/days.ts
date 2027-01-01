import type { Day } from "@enzo/shared";

// Not `Intl`, which writes "Sept" in some browsers. The date picker writes "Sep".
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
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

/** The calendar quarter that a moment is in, in local time, such as "Quarter 1, 2027". */
export function quarterOf(now: Date): string {
  return `Quarter ${Math.floor(now.getMonth() / 3) + 1}, ${now.getFullYear()}`;
}
