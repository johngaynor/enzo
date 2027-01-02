import { describe, expect, it } from "vitest";
import {
  dayLengthText,
  lengthText,
  minutesBetween,
  minutesToday,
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
