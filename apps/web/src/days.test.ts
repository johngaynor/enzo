import { describe, expect, it } from "vitest";
import { dayAndTime, dayRange, quarterOf, shortDay, weekdayDay } from "./days.ts";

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
