import { type Day, daysIn, periodOf } from "@enzo/shared";
import { describe, expect, it } from "vitest";
import {
  dayLengthText,
  lengthText,
  minutesBetween,
  minutesToday,
  monthMinutes,
  targetBarEnd,
  targetHistoryText,
  targetText,
  touchesToday,
  weekMinutes,
} from "./workTime.ts";

/** A time on Thu 14 Jan, or on another day of that month. */
const at = (hours: number, minutes: number, seconds = 0, date = 14) =>
  new Date(2027, 0, date, hours, minutes, seconds);

describe("minutesBetween", () => {
  it.each([
    { what: "two whole minutes", start: at(13, 5), end: at(14, 42), minutes: 97 },
    { what: "30 seconds over a new one", start: at(13, 5, 40), end: at(13, 6, 10), minutes: 1 },
    { what: "59 seconds of one minute", start: at(13, 5, 0), end: at(13, 5, 59), minutes: 0 },
    { what: "an end before the start", start: at(13, 5), end: at(13, 3), minutes: 0 },
  ])("is $minutes for $what", ({ start, end, minutes }) => {
    expect(minutesBetween(start, end)).toBe(minutes);
  });
});

describe("minutesToday", () => {
  it.each([
    { what: "a finished session", start: at(8, 2, 50), end: at(11, 37, 10), minutes: 215 },
    { what: "a running session", start: at(13, 5), end: null, minutes: 97 },
    { what: "one that ended at night", start: at(22, 10, 0, 13), end: at(1, 30), minutes: 90 },
    { what: "one that runs since yesterday", start: at(22, 10, 0, 13), end: null, minutes: 882 },
  ])("is $minutes for $what", ({ start, end, minutes }) => {
    const session = { startedAt: start.toISOString(), endedAt: end?.toISOString() ?? null };
    expect(minutesToday(session, at(14, 42, 30))).toBe(minutes);
  });
});

describe("touchesToday", () => {
  it.each([
    { what: "one that ended at today's 00:00", start: at(22, 0, 0, 13), end: at(0, 0), on: false },
    { what: "one that ended a minute later", start: at(22, 0, 0, 13), end: at(0, 1), on: true },
    { what: "one with no length at 00:00", start: at(0, 0), end: at(0, 0), on: true },
  ])("is $on for $what", ({ start, end, on }) => {
    const session = { startedAt: start.toISOString(), endedAt: end.toISOString() };
    expect(touchesToday(session, "2027-01-14")).toBe(on);
  });
});

describe("lengthText", () => {
  it.each([
    { minutes: 0, text: "0h 00m" },
    { minutes: 45, text: "0h 45m" },
    { minutes: 65, text: "1h 05m" },
    { minutes: 1570, text: "26h 10m" },
  ])("writes $minutes minutes as $text", ({ minutes, text }) => {
    expect(lengthText(minutes)).toBe(text);
  });
});

describe("dayLengthText", () => {
  it.each([
    { minutes: 485, text: "8h 05" },
    { minutes: 45, text: "0h 45" },
  ])("writes $minutes minutes as $text", ({ minutes, text }) => {
    expect(dayLengthText(minutes)).toBe(text);
  });
});

describe("weekMinutes", () => {
  // Together they are 12 minutes and 20 seconds, which alone would round to 12.
  const days = [
    { day: "2027-01-11", workedMs: 4 * 60_000 + 40_000 },
    { day: "2027-01-12", workedMs: 2 * 60_000 + 40_000 },
    { day: "2027-01-13", workedMs: 20_000 },
    { day: "2027-01-14", workedMs: 4 * 60_000 + 40_000 },
    { day: "2027-01-15", workedMs: 0 },
    { day: "2027-01-16", workedMs: 0 },
    { day: "2027-01-17", workedMs: 0 },
  ];

  it.each([
    { what: "a week that is over", current: undefined, minutes: [5, 3, 0, 5, 0, 0, 0], total: 13 },
    {
      what: "a week with today's minutes from the clock",
      current: { today: "2027-01-14", minutes: 4 },
      minutes: [5, 3, 0, 4, 0, 0, 0],
      total: 12,
    },
  ])("rounds each day and adds up what it gives, for $what", ({ current, minutes, total }) => {
    expect(weekMinutes({ days }, current)).toEqual({
      days: days.map(({ day }, index) => ({ day, minutes: minutes[index] })),
      total,
    });
  });
});

describe("monthMinutes", () => {
  /** A month with this much worked on some of its days, and a target of 40 for each of its weeks. */
  function monthOf(firstDay: Day, worked: Record<Day, number> = {}) {
    const days = daysIn(periodOf("monthly", firstDay));
    const mondays = new Set(days.map((day) => periodOf("weekly", day).firstDay));
    return {
      days: days.map((day) => ({ day, workedMs: worked[day] ?? 0 })),
      hoursTargets: [...mondays].map((monday) => ({ firstDay: monday, hoursPerWeek: 40 })),
    };
  }

  it("rounds each day, and gives it to its week", () => {
    // 40 seconds round up to a minute, and 20 to none, so the month isn't the 2 of its sum.
    const worked = { "2027-01-03": 40_000, "2027-01-04": 40_000, "2027-01-10": 40_000 };
    const { weeks, total } = monthMinutes(
      monthOf("2027-01-01", { ...worked, "2027-01-11": 20_000 }),
      "2027-03-10",
    );
    expect(weeks.map((week) => week.total)).toEqual([1, 2, 0, 0, 0]);
    expect(total).toBe(3);
    expect(weeks[0]?.days).toEqual([
      { day: "2027-01-01", minutes: 0 },
      { day: "2027-01-02", minutes: 0 },
      { day: "2027-01-03", minutes: 1 },
    ]);
  });

  it.each<{ what: string; month: Day; weeks: [Day, Day, isCut: boolean, number | null][] }>([
    {
      what: "a month that is cut at both ends",
      month: "2026-12-01",
      weeks: [
        ["2026-12-01", "2026-12-06", true, null],
        ["2026-12-07", "2026-12-13", false, 40],
        ["2026-12-14", "2026-12-20", false, 40],
        ["2026-12-21", "2026-12-27", false, 40],
        ["2026-12-28", "2026-12-31", true, null],
      ],
    },
    {
      what: "a month of whole weeks",
      month: "2027-02-01",
      weeks: [
        ["2027-02-01", "2027-02-07", false, 40],
        ["2027-02-08", "2027-02-14", false, 40],
        ["2027-02-15", "2027-02-21", false, 40],
        ["2027-02-22", "2027-02-28", false, 40],
      ],
    },
  ])("gives no target to a week that is cut, in $what", ({ month, weeks }) => {
    const given = monthMinutes(monthOf(month), "2027-03-10").weeks;
    expect(
      given.map(({ firstDay, lastDay, isCut, hoursTarget }) => [
        firstDay,
        lastDay,
        isCut,
        hoursTarget,
      ]),
    ).toEqual(weeks);
  });

  it.each([
    { today: "2027-01-01", begun: 1 },
    { today: "2027-01-17", begun: 3 },
    { today: "2027-01-18", begun: 4 },
  ])("gives the $begun week(s) that have begun by $today", ({ today, begun }) => {
    expect(monthMinutes(monthOf("2027-01-01"), today).weeks).toHaveLength(begun);
  });
});

describe("an hours target", () => {
  it.each([
    { hours: 40, text: "40h", end: 50 },
    { hours: 45, text: "45h", end: 50 },
    { hours: 50, text: "50h", end: 60 },
    { hours: 37.5, text: "37h 30m", end: 40 },
  ])("of $hours reads $text, on a bar that ends at $end", ({ hours, text, end }) => {
    expect(targetText(hours)).toBe(text);
    expect(targetBarEnd(hours)).toBe(end);
  });
});

describe("targetHistoryText", () => {
  it.each<{ what: string; saved: [appliesFrom: string, hours: number | null][]; text: string }>([
    { what: "one target", saved: [["2027-01-11", 40]], text: "40h from Mon 11 Jan" },
    {
      what: "the newest two of three",
      saved: [
        ["2027-01-04", 36],
        ["2027-01-11", 45],
        ["2027-01-18", 40],
      ],
      text: "40h from Mon 18 Jan · 45h before",
    },
    {
      what: "a target that was cleared",
      saved: [
        ["2027-01-04", 40],
        ["2027-01-11", null],
      ],
      text: "No target from Mon 11 Jan · 40h before",
    },
    {
      what: "one that is set again",
      saved: [
        ["2027-01-04", 45],
        ["2027-01-11", null],
        ["2027-01-18", 40],
      ],
      text: "40h from Mon 18 Jan · no target before",
    },
    { what: "none", saved: [], text: "– No target set yet" },
    { what: "only a cleared one", saved: [["2027-01-11", null]], text: "– No target set yet" },
    { what: "another year", saved: [["2026-12-28", 40]], text: "40h from Mon 28 Dec 2026" },
    {
      what: "targets that aren't whole",
      saved: [
        ["2027-01-04", 32.5],
        ["2027-01-11", 37.5],
      ],
      text: "37h 30m from Mon 11 Jan · 32h 30m before",
    },
    {
      what: "the same hours saved twice",
      saved: [
        ["2027-01-04", 45],
        ["2027-01-11", 40],
        ["2027-01-18", 40],
      ],
      text: "40h from Mon 11 Jan · 45h before",
    },
    {
      what: "a first one with no hours",
      saved: [
        ["2027-01-04", null],
        ["2027-01-11", 40],
      ],
      text: "40h from Mon 11 Jan",
    },
  ])("writes $what as '$text'", ({ saved, text }) => {
    const targets = saved.map(([appliesFrom, hoursPerWeek]) => ({ appliesFrom, hoursPerWeek }));
    expect(targetHistoryText(targets, "2027-01-20")).toBe(text);
  });
});
