import { type Day, dayAfter, dayBefore, dayOf, freezesAt, localDate, parts } from "./days.ts";

/** What a period longer than a day is, named as its snapshots are. */
export type PeriodKind = "weekly" | "monthly" | "quarterly";

/** A week from Monday to Sunday, a calendar month, or a quarter of the calendar year. */
export type Period = { kind: PeriodKind; firstDay: Day; lastDay: Day };

/** The week, month or quarter that a day is in. */
export function periodOf(kind: PeriodKind, day: Day): Period {
  const [year, month, date] = parts(day);
  if (kind === "weekly") {
    // `getDay` counts from Sunday, and a week starts on Monday.
    const monday = date - ((localDate(year, month - 1, date).getDay() + 6) % 7);
    return between(
      kind,
      localDate(year, month - 1, monday),
      localDate(year, month - 1, monday + 6),
    );
  }
  const months = kind === "monthly" ? 1 : 3;
  const firstMonth = month - 1 - ((month - 1) % months);
  // Day 0 of a month is the last day of the one before.
  return between(kind, localDate(year, firstMonth, 1), localDate(year, firstMonth + months, 0));
}

function between(kind: PeriodKind, first: Date, last: Date): Period {
  return { kind, firstDay: dayOf(first), lastDay: dayOf(last) };
}

/** The period of the same kind just before one. */
export function periodBefore(period: Period): Period {
  return periodOf(period.kind, dayBefore(period.firstDay));
}

/** The period of the same kind just after one. */
export function periodAfter(period: Period): Period {
  return periodOf(period.kind, dayAfter(period.lastDay));
}

/** The moment a period freezes: when its last day does, at noon, local time, on the day after it. */
export function periodFreezesAt(period: Period): Date {
  return freezesAt(period.lastDay);
}

/** The number of the quarter a day is in, from 1 to 4. January to March is 1. */
export function quarterNumber(day: Day): number {
  const [, month] = parts(day);
  return Math.ceil(month / 3);
}

/** Every day of a period, in order. */
export function daysIn(period: Period): Day[] {
  const days: Day[] = [];
  // Days written as YYYY-MM-DD sort as text.
  for (let day = period.firstDay; day <= period.lastDay; day = dayAfter(day)) {
    days.push(day);
  }
  return days;
}
