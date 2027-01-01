import type { Day } from "@enzo/shared";

// Not `Intl`, which writes "Sept" in some browsers. The date picker writes "Sep".
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A day as Enzo writes it, "28 Mar", with the year only when it isn't today's. */
export function shortDay(day: Day, today: Day): string {
  // At noon, so that no clock change moves the day.
  const date = new Date(`${day}T12:00`);
  const shown = `${date.getDate()} ${months[date.getMonth()]}`;
  return day.slice(0, 4) === today.slice(0, 4) ? shown : `${shown} ${date.getFullYear()}`;
}

/** The calendar quarter that a moment is in, in local time, such as "Quarter 1, 2027". */
export function quarterOf(now: Date): string {
  return `Quarter ${Math.floor(now.getMonth() / 3) + 1}, ${now.getFullYear()}`;
}
