/*
 * What the date picker and the timeline know about days. A day is text, such as
 * 2027-03-10, from 0001-01-01 to 9999-12-31. The dates inside are in UTC, so that
 * no clock change moves a day. Nothing here asks what the time is.
 */

const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The days of a week, in the order the picker shows them. */
export const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

const months = [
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

/** A date by its year, month from 0, and day. One past a month's edge rolls on, as in `Date`. */
function dateAt(year: number, month: number, date: number): Date {
  const moment = new Date(0);
  // Date.UTC would take a year under 100 to be in the 1900s.
  moment.setUTCFullYear(year, month, date);
  return moment;
}

function dayOf(date: Date): string {
  const year = String(date.getUTCFullYear()).padStart(4, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

function read(text: string): Date | undefined {
  const match = DAY_PATTERN.exec(text);
  if (!match) {
    return undefined;
  }
  const date = dateAt(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  // February 31 rolls on to March, so it doesn't read back as the same text.
  return date.getUTCFullYear() > 0 && dayOf(date) === text ? date : undefined;
}

function parse(day: string): Date {
  const date = read(day);
  if (!date) {
    throw new Error(`Not a real day in YYYY-MM-DD form: ${day}`);
  }
  return date;
}

/** How many days a date is after the Monday of its week. */
const daysAfterMonday = (date: Date) => (date.getUTCDay() + 6) % 7;

/** How many days a month has, by its year and month from 0. */
const lengthOf = (year: number, month: number) => dateAt(year, month + 1, 0).getUTCDate();

/** A date without its weekday and year, such as "14 Jan". */
const dayAndMonth = (date: Date) =>
  `${date.getUTCDate()} ${months[date.getUTCMonth()]?.slice(0, 3)}`;

/** Whether some text is a real day written as YYYY-MM-DD. */
export function isDay(text: string): boolean {
  return read(text) !== undefined;
}

/** A day as Enzo writes it, "Thu 14 Jan", with the year only when it isn't today's. */
export function showDay(day: string, today: string): string {
  const date = parse(day);
  const year = date.getUTCFullYear();
  const shown = [weekdays[daysAfterMonday(date)], dayAndMonth(date)];
  return [...shown, ...(year === parse(today).getUTCFullYear() ? [] : [year])].join(" ");
}

/** The name of the month that a day is in, such as "January 2027". */
export function showMonth(day: string): string {
  const date = parse(day);
  return `${months[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** How many days one day is after another: 0 for the same day, and below 0 for one before it. */
export function daysBetween(from: string, to: string): number {
  return (parse(to).getTime() - parse(from).getTime()) / 86_400_000;
}

/**
 * Each calendar month from one day to another, both included: the month, such as
 * "2027-01", its name without the year, and how many of its days are among them.
 */
export function monthsIn(
  from: string,
  to: string,
): { month: string; name: string; days: number }[] {
  const [first, last] = [parse(from), parse(to)];
  const year = first.getUTCFullYear();
  const start = first.getUTCMonth();
  const count = (last.getUTCFullYear() - year) * 12 + last.getUTCMonth() - start + 1;

  return Array.from({ length: count }, (_, place) => {
    const date = dateAt(year, start + place, 1);
    const firstDay = place === 0 ? first.getUTCDate() : 1;
    const lastDay =
      place === count - 1 ? last.getUTCDate() : lengthOf(date.getUTCFullYear(), date.getUTCMonth());
    return {
      month: dayOf(date).slice(0, 7),
      name: months[date.getUTCMonth()] ?? "",
      days: lastDay - firstDay + 1,
    };
  });
}

/**
 * Each week, from Monday to Sunday, from one day to another, both included: the
 * first of its days among them, that day without the year, such as "4 Jan", and
 * how many of its days are among them.
 */
export function weeksIn(from: string, to: string): { start: string; name: string; days: number }[] {
  const first = parse(from);
  const [year, month, date] = [first.getUTCFullYear(), first.getUTCMonth(), first.getUTCDate()];
  const length = daysBetween(from, to) + 1;
  // The days of the first week that come before `from`.
  const before = daysAfterMonday(first);

  return Array.from({ length: Math.ceil((before + length) / 7) }, (_, week) => {
    // Both count days from `from`, and `end` is the day after the week's last.
    const begin = Math.max(week * 7 - before, 0);
    const end = Math.min((week + 1) * 7 - before, length);
    const start = dateAt(year, month, date + begin);
    return { start: dayOf(start), name: dayAndMonth(start), days: end - begin };
  });
}

/** The day to open at: the picked one, or today when there is none. */
export function openingDay(value: string, today: string): string {
  return isDay(value) ? value : today;
}

/** The month that a day is in, as weeks from Monday to Sunday, with `null` for a blank place. */
export function weeksOf(day: string): (string | null)[][] {
  const date = parse(day);
  const [year, month] = [date.getUTCFullYear(), date.getUTCMonth()];
  const blanks = daysAfterMonday(dateAt(year, month, 1));
  const length = lengthOf(year, month);

  return Array.from({ length: Math.ceil((blanks + length) / 7) }, (_, week) =>
    weekdays.map((_, place) => {
      const number = week * 7 + place - blanks + 1;
      return number >= 1 && number <= length ? dayOf(dateAt(year, month, number)) : null;
    }),
  );
}

/**
 * The day that a key moves to, or `undefined` for a key that moves nothing. A
 * move past the first or last day there is stays where it was.
 */
export function moveDay(day: string, key: string): string | undefined {
  const date = parse(day);
  const [year, month, number] = [date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()];

  const byDays = (days: number) => dateAt(year, month, number + days);
  const byMonths = (by: number) =>
    dateAt(year, month + by, Math.min(number, lengthOf(year, month + by)));

  const moves: Record<string, () => Date> = {
    ArrowLeft: () => byDays(-1),
    ArrowRight: () => byDays(1),
    ArrowUp: () => byDays(-7),
    ArrowDown: () => byDays(7),
    Home: () => byDays(-daysAfterMonday(date)),
    End: () => byDays(6 - daysAfterMonday(date)),
    PageUp: () => byMonths(-1),
    PageDown: () => byMonths(1),
  };

  const moved = moves[key]?.();
  if (!moved) {
    return undefined;
  }
  const inRange = moved.getUTCFullYear() >= 1 && moved.getUTCFullYear() <= 9999;
  return inRange ? dayOf(moved) : day;
}
