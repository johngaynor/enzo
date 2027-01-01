import { describe, expect, it } from "vitest";
import { quarterOf, shortDay, weekdayDay } from "./days.ts";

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

describe("weekdayDay", () => {
  it.each([
    { day: "2027-01-12", shown: "Tue 12 Jan" },
    { day: "2027-03-14", shown: "Sun 14 Mar" },
    { day: "2026-12-31", shown: "Thu 31 Dec 2026" },
  ])("writes $day as $shown in 2027", ({ day, shown }) => {
    expect(weekdayDay(day, "2027-03-10")).toBe(shown);
  });
});

describe("quarterOf", () => {
  it.each([
    { now: new Date(2027, 0, 1, 0, 0), quarter: "Quarter 1, 2027" },
    { now: new Date(2027, 2, 31, 23, 59), quarter: "Quarter 1, 2027" },
    { now: new Date(2027, 3, 1, 0, 0), quarter: "Quarter 2, 2027" },
    { now: new Date(2027, 11, 31, 23, 59), quarter: "Quarter 4, 2027" },
  ])("is $quarter at $now", ({ now, quarter }) => {
    expect(quarterOf(now)).toBe(quarter);
  });
});
