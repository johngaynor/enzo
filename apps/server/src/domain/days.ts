import { type Day, localDate, parts } from "@enzo/shared";

/** The first moment of a day, local time, and the first moment of the next, which is no longer in it. */
export function dayBounds(day: Day): { from: Date; until: Date } {
  const [year, month, date] = parts(day);
  return {
    from: localDate(year, month - 1, date),
    // The start of the next day, and not 24 hours on, since a day can have 23 or 25.
    until: localDate(year, month - 1, date + 1),
  };
}
