import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  dayAndTime,
  dayRange,
  momentWithYear,
  quarterOf,
  shortDay,
  slipBetween,
  weekdayDay,
} from "./days.ts";

describe("shortDay", () => {
  it.each([
    { day: "2027-03-28", shown: "28 Mar" },
    { day: "2027-09-01", shown: "1 Sep" },
    { day: "2028-01-14", shown: "14 Jan 2028" },
    { day: "2026-12-31", shown: "31 Dec 2026" },
  ])("writes $day as $shown in 2027", ({ day, shown }) => {
    expect(shortDay(day, "2027-01-01")).toBe(shown);
  });
});

describe("dayRange", () => {
  it.each([
    { start: "2027-01-04", end: "2027-01-04", shown: "4 Jan" },
    { start: "2028-01-04", end: "2028-01-04", shown: "4 Jan 2028" },
    { start: "2027-01-04", end: "2027-01-10", shown: "4 to 10 Jan" },
    { start: "2028-01-04", end: "2028-01-10", shown: "4 to 10 Jan 2028" },
    { start: "2027-01-04", end: "2027-02-14", shown: "4 Jan to 14 Feb" },
    { start: "2026-12-14", end: "2027-01-09", shown: "14 Dec 2026 to 9 Jan" },
    { start: "2028-01-20", end: "2028-02-09", shown: "20 Jan 2028 to 9 Feb 2028" },
    { start: "2027-01-04", end: "2028-01-10", shown: "4 Jan to 10 Jan 2028" },
  ])("writes $start to $end as $shown in 2027", ({ start, end, shown }) => {
    expect(dayRange(start, end, "2027-01-01")).toBe(shown);
  });
});

describe("weekdayDay", () => {
  it.each([
    { day: "2027-01-12", shown: "Tue 12 Jan" },
    { day: "2027-03-14", shown: "Sun 14 Mar" },
    { day: "2026-12-31", shown: "Thu 31 Dec 2026" },
  ])("writes $day as $shown in 2027", ({ day, shown }) => {
    expect(weekdayDay(day, "2027-03-10")).toBe(shown);
  });
});

describe("dayAndTime", () => {
  it.each([
    { moment: new Date(2027, 0, 13, 12, 0), shown: "Wed 13 Jan, 12:00" },
    { moment: new Date(2027, 2, 14, 9, 5), shown: "Sun 14 Mar, 09:05" },
    { moment: new Date(2026, 11, 31, 12, 0), shown: "Thu 31 Dec 2026, 12:00" },
  ])("writes $moment as $shown in 2027", ({ moment, shown }) => {
    expect(dayAndTime(moment, "2027-03-10")).toBe(shown);
  });
});

describe("momentWithYear", () => {
  it.each([
    { moment: new Date(2026, 11, 6, 19, 42), shown: "6 Dec 2026, 19:42" },
    { moment: new Date(2027, 2, 14, 9, 5), shown: "14 Mar 2027, 09:05" },
  ])("writes $moment as $shown", ({ moment, shown }) => {
    expect(momentWithYear(moment)).toBe(shown);
  });
});

describe("slipBetween", () => {
  // Where the clocks go forward on 14 March 2027, so that day has 23 hours.
  beforeEach(() => {
    vi.stubEnv("TZ", "America/New_York");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    { from: "2027-04-14", to: "2027-04-28", slip: "+14 days" },
    { from: "2027-04-14", to: "2027-04-15", slip: "+1 day" },
    { from: "2027-04-14", to: "2027-04-13", slip: "−1 day" },
    { from: "2027-04-14", to: "2027-04-07", slip: "−7 days" },
    { from: "2026-12-31", to: "2027-01-02", slip: "+2 days" },
    { from: "2027-03-14", to: "2027-03-15", slip: "+1 day" },
    { from: "2027-03-21", to: "2027-03-07", slip: "−14 days" },
  ])("is $slip from $from to $to", ({ from, to, slip }) => {
    expect(slipBetween(from, to)).toBe(slip);
  });
});

describe("quarterOf", () => {
  it.each([
    { day: "2027-01-01", quarter: "Quarter 1, 2027" },
    { day: "2027-03-31", quarter: "Quarter 1, 2027" },
    { day: "2027-04-01", quarter: "Quarter 2, 2027" },
    { day: "2027-12-31", quarter: "Quarter 4, 2027" },
  ])("is $quarter on $day", ({ day, quarter }) => {
    expect(quarterOf(day)).toBe(quarter);
  });
});
