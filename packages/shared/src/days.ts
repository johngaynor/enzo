/** A calendar day in the Mac Studio's local time, written as YYYY-MM-DD. */
export type Day = string;

const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The year, month and date of a day, with January as month 1. */
export function parts(day: Day): [year: number, month: number, date: number] {
  const match = DAY_PATTERN.exec(day);
  if (!match) {
    throw new Error(`Not a day in YYYY-MM-DD form: ${day}`);
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/**
 * The start of a day in local time, with January as month 0. A date outside the
 * month counts on into the months around it.
 */
export function localDate(year: number, monthIndex: number, date: number): Date {
  // `new Date(year, …)` takes a year below 100 for one in the 1900s.
  const moment = new Date(2000, 0, 1);
  moment.setFullYear(year, monthIndex, date);
  return moment;
}

/** Whether some text is a real calendar day written as YYYY-MM-DD. February 31 is not. */
export function isDay(text: string): text is Day {
  const match = DAY_PATTERN.exec(text);
  if (!match) {
    return false;
  }
  const [year, month, date] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const moment = localDate(year, month - 1, date);
  return (
    moment.getFullYear() === year && moment.getMonth() === month - 1 && moment.getDate() === date
  );
}

/** The day that a moment falls on, in local time. */
export function dayOf(moment: Date): Day {
  const year = String(moment.getFullYear()).padStart(4, "0");
  const month = String(moment.getMonth() + 1).padStart(2, "0");
  const date = String(moment.getDate()).padStart(2, "0");
  return `${year}-${month}-${date}`;
}

/** The day after a day. */
export function dayAfter(day: Day): Day {
  const [year, month, date] = parts(day);
  return dayOf(localDate(year, month - 1, date + 1));
}

/** The day before a day. */
export function dayBefore(day: Day): Day {
  const [year, month, date] = parts(day);
  return dayOf(localDate(year, month - 1, date - 1));
}

/** The moment a day freezes: noon, local time, on the day after it. */
export function freezesAt(day: Day): Date {
  const [year, month, date] = parts(day);
  return new Date(year, month - 1, date + 1, 12, 0, 0, 0);
}

/** Whether a day can still be changed. A day stays open until noon the next day. */
export function isDayOpen(day: Day, now: Date): boolean {
  return now.getTime() < freezesAt(day).getTime();
}
