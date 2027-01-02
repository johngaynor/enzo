import { type Day, dayOf, monthNames, parts, periodOf } from "@enzo/shared";

const DAY_LENGTH = 24 * 60 * 60 * 1000;

/** A day's place in a count of calendar days. It is in UTC, where no clock change makes a day shorter. */
function dayCount(day: Day): number {
  const [year, month, date] = parts(day);
  return Date.UTC(year, month - 1, date) / DAY_LENGTH;
}

/** How far a day is from the local day of `now`: "in 79 days", "in 1 day", "today" or "12 days ago". */
export function fromToday(day: Day, now: Date): string {
  const ahead = dayCount(day) - dayCount(dayOf(now));
  if (ahead === 0) {
    return "today";
  }
  const days = Math.abs(ahead);
  const length = `${days} ${days === 1 ? "day" : "days"}`;
  return ahead > 0 ? `in ${length}` : `${length} ago`;
}

/** A day with its month in full, "8 March", with the year only when it isn't today's, as `shortDay` has it. */
function longDay(day: Day, today: Day): string {
  const [year, month, date] = parts(day);
  const shown = `${date} ${monthNames[month - 1]}`;
  return year === parts(today)[0] ? shown : `${shown} ${year}`;
}

/** The sentence that tells the chat's model which days the week of `now` has. */
export function weekInWords(now: Date): string {
  const today = dayOf(now);
  const { firstDay, lastDay } = periodOf("weekly", today);
  return `This week runs from Monday ${longDay(firstDay, today)} to Sunday ${longDay(lastDay, today)}, written ${firstDay} to ${lastDay}.`;
}
