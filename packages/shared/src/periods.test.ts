import { describe, expect, it } from "vitest";
import {
  type PeriodKind,
  periodAfter,
  periodBefore,
  periodFreezesAt,
  periodOf,
  quarterNumber,
} from "./periods.ts";

type Days = [firstDay: string, lastDay: string];

describe("the period a day is in, with the ones before and after it", () => {
  it.each<[string, PeriodKind, string, Days, Days, Days]>([
    [
      "a week across a year end",
      "weekly",
      "2027-01-01",
      ["2026-12-21", "2026-12-27"],
      ["2026-12-28", "2027-01-03"],
      ["2027-01-04", "2027-01-10"],
    ],
    [
      "a week by its Monday",
      "weekly",
      "2027-03-08",
      ["2027-03-01", "2027-03-07"],
      ["2027-03-08", "2027-03-14"],
      ["2027-03-15", "2027-03-21"],
    ],
    [
      "a week by its Sunday",
      "weekly",
      "2027-03-14",
      ["2027-03-01", "2027-03-07"],
      ["2027-03-08", "2027-03-14"],
      ["2027-03-15", "2027-03-21"],
    ],
    [
      "the week of February 29",
      "weekly",
      "2028-02-29",
      ["2028-02-21", "2028-02-27"],
      ["2028-02-28", "2028-03-05"],
      ["2028-03-06", "2028-03-12"],
    ],
    [
      "the last month of a year",
      "monthly",
      "2027-12-31",
      ["2027-11-01", "2027-11-30"],
      ["2027-12-01", "2027-12-31"],
      ["2028-01-01", "2028-01-31"],
    ],
    [
      "the first month of a year",
      "monthly",
      "2028-01-01",
      ["2027-12-01", "2027-12-31"],
      ["2028-01-01", "2028-01-31"],
      ["2028-02-01", "2028-02-29"],
    ],
    [
      "the month of February 29",
      "monthly",
      "2028-02-29",
      ["2028-01-01", "2028-01-31"],
      ["2028-02-01", "2028-02-29"],
      ["2028-03-01", "2028-03-31"],
    ],
    [
      "the last quarter of a year",
      "quarterly",
      "2027-11-15",
      ["2027-07-01", "2027-09-30"],
      ["2027-10-01", "2027-12-31"],
      ["2028-01-01", "2028-03-31"],
    ],
    [
      "the first quarter of a year",
      "quarterly",
      "2028-01-01",
      ["2027-10-01", "2027-12-31"],
      ["2028-01-01", "2028-03-31"],
      ["2028-04-01", "2028-06-30"],
    ],
    [
      "the quarter of February 29",
      "quarterly",
      "2028-02-29",
      ["2027-10-01", "2027-12-31"],
      ["2028-01-01", "2028-03-31"],
      ["2028-04-01", "2028-06-30"],
    ],
  ])("gives %s", (_what, kind, day, before, its, after) => {
    const period = periodOf(kind, day);

    expect(period).toEqual({ kind, firstDay: its[0], lastDay: its[1] });
    expect(periodBefore(period)).toEqual({ kind, firstDay: before[0], lastDay: before[1] });
    expect(periodAfter(period)).toEqual({ kind, firstDay: after[0], lastDay: after[1] });
  });
});

describe("quarterNumber", () => {
  it.each([
    ["2027-01-01", 1],
    ["2027-03-31", 1],
    ["2027-04-01", 2],
    ["2027-06-30", 2],
    ["2027-07-01", 3],
    ["2027-09-30", 3],
    ["2027-10-01", 4],
    ["2027-12-31", 4],
  ])("gives the quarter of %s", (day, number) => {
    expect(quarterNumber(day)).toBe(number);
  });
});

describe("periodFreezesAt", () => {
  it.each<[PeriodKind, string, Date]>([
    ["weekly", "2027-01-01", new Date(2027, 0, 4, 12, 0)],
    ["monthly", "2028-02-10", new Date(2028, 2, 1, 12, 0)],
    ["quarterly", "2027-10-01", new Date(2028, 0, 1, 12, 0)],
  ])("is noon on the day after the last day: %s", (kind, day, moment) => {
    expect(periodFreezesAt(periodOf(kind, day))).toEqual(moment);
  });
});
