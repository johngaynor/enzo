import { describe, expect, it } from "vitest";
import {
  daysBetween,
  isDay,
  monthsIn,
  moveDay,
  openingDay,
  showDay,
  showMonth,
  weeksIn,
  weeksOf,
} from "./days.ts";

describe("isDay", () => {
  it.each([
    { text: "2027-03-10", real: true },
    { text: "2028-02-29", real: true },
    { text: "0001-01-01", real: true },
    { text: "9999-12-31", real: true },
    { text: "2027-02-29", real: false },
    { text: "2027-04-31", real: false },
    { text: "2027-13-01", real: false },
    { text: "2027-00-10", real: false },
    { text: "2027-01-00", real: false },
    { text: "0000-01-01", real: false },
    { text: "", real: false },
    { text: "2027-3-10", real: false },
    { text: "2027-03-10T09:00", real: false },
    { text: "Thu 14 Jan", real: false },
  ])("says that '$text' is a real day: $real", ({ text, real }) => {
    expect(isDay(text)).toBe(real);
  });
});

describe("showDay", () => {
  it.each([
    { day: "2027-01-14", today: "2027-01-12", shown: "Thu 14 Jan" },
    { day: "2027-01-01", today: "2027-12-31", shown: "Fri 1 Jan" },
    { day: "2027-03-28", today: "2027-01-12", shown: "Sun 28 Mar" },
    { day: "2028-01-14", today: "2027-01-12", shown: "Fri 14 Jan 2028" },
    { day: "2026-12-31", today: "2027-01-01", shown: "Thu 31 Dec 2026" },
    { day: "2028-02-29", today: "2028-03-01", shown: "Tue 29 Feb" },
  ])("shows $day as $shown when today is $today", ({ day, today, shown }) => {
    expect(showDay(day, today)).toBe(shown);
  });

  it("throws on text that isn't a real day", () => {
    expect(() => showDay("2027-02-29", "2027-01-12")).toThrow("2027-02-29");
  });
});

describe("showMonth", () => {
  it.each([
    { day: "2027-01-14", shown: "January 2027" },
    { day: "2026-12-31", shown: "December 2026" },
  ])("names the month of $day $shown", ({ day, shown }) => {
    expect(showMonth(day)).toBe(shown);
  });
});

describe("daysBetween", () => {
  it.each([
    { from: "2027-01-14", to: "2027-01-14", days: 0 },
    { from: "2027-01-14", to: "2027-01-13", days: -1 },
    { from: "2026-12-31", to: "2027-01-01", days: 1 },
    { from: "2027-02-28", to: "2027-03-01", days: 1 },
    { from: "2028-02-28", to: "2028-03-01", days: 2 },
    // Over the day that the clocks change.
    { from: "2027-03-01", to: "2027-04-01", days: 31 },
  ])("counts $days from $from to $to", ({ from, to, days }) => {
    expect(daysBetween(from, to)).toBe(days);
  });
});

describe("monthsIn", () => {
  it.each([
    {
      from: "2026-12-30",
      to: "2027-02-01",
      months: [
        { month: "2026-12", name: "December", days: 2 },
        { month: "2027-01", name: "January", days: 31 },
        { month: "2027-02", name: "February", days: 1 },
      ],
    },
    {
      from: "2028-02-01",
      to: "2028-03-31",
      months: [
        { month: "2028-02", name: "February", days: 29 },
        { month: "2028-03", name: "March", days: 31 },
      ],
    },
    {
      from: "2027-01-10",
      to: "2027-01-12",
      months: [{ month: "2027-01", name: "January", days: 3 }],
    },
  ])("gives the months from $from to $to", ({ from, to, months }) => {
    expect(monthsIn(from, to)).toEqual(months);
  });
});

describe("weeksIn", () => {
  it.each([
    {
      // From a Saturday to a Monday.
      from: "2027-05-01",
      to: "2027-05-31",
      weeks: [
        { start: "2027-05-01", name: "1 May", days: 2 },
        { start: "2027-05-03", name: "3 May", days: 7 },
        { start: "2027-05-10", name: "10 May", days: 7 },
        { start: "2027-05-17", name: "17 May", days: 7 },
        { start: "2027-05-24", name: "24 May", days: 7 },
        { start: "2027-05-31", name: "31 May", days: 1 },
      ],
    },
    {
      // Over 29 February.
      from: "2028-02-28",
      to: "2028-03-06",
      weeks: [
        { start: "2028-02-28", name: "28 Feb", days: 7 },
        { start: "2028-03-06", name: "6 Mar", days: 1 },
      ],
    },
    {
      from: "2027-01-03",
      to: "2027-01-03",
      weeks: [{ start: "2027-01-03", name: "3 Jan", days: 1 }],
    },
  ])("gives the weeks from $from to $to", ({ from, to, weeks }) => {
    expect(weeksIn(from, to)).toEqual(weeks);
  });
});

describe("openingDay", () => {
  it.each([
    { value: "2028-01-14", opens: "2028-01-14" },
    { value: "", opens: "2027-01-12" },
    { value: "2027-02-29", opens: "2027-01-12" },
  ])("with '$value' picked opens at $opens", ({ value, opens }) => {
    expect(openingDay(value, "2027-01-12")).toBe(opens);
  });
});

describe("weeksOf", () => {
  it.each([
    { month: "2027-01", starts: "Friday", before: 4, days: 31, after: 0 },
    { month: "2027-02", starts: "Monday", before: 0, days: 28, after: 0 },
    { month: "2027-08", starts: "Sunday", before: 6, days: 31, after: 5 },
    { month: "2028-02", starts: "Tuesday", before: 1, days: 29, after: 5 },
  ])("lays out $month, which starts on a $starts", ({ month, before, days, after }) => {
    const weeks = weeksOf(`${month}-14`);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    expect(weeks.flat()).toEqual([
      ...Array(before).fill(null),
      ...Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`),
      ...Array(after).fill(null),
    ]);
  });
});

describe("moveDay", () => {
  it.each([
    // From the middle of a month, a Thursday.
    { from: "2027-01-14", key: "ArrowLeft", to: "2027-01-13" },
    { from: "2027-01-14", key: "ArrowRight", to: "2027-01-15" },
    { from: "2027-01-14", key: "ArrowUp", to: "2027-01-07" },
    { from: "2027-01-14", key: "ArrowDown", to: "2027-01-21" },
    { from: "2027-01-14", key: "Home", to: "2027-01-11" },
    { from: "2027-01-14", key: "End", to: "2027-01-17" },
    { from: "2027-01-14", key: "PageUp", to: "2026-12-14" },
    { from: "2027-01-14", key: "PageDown", to: "2027-02-14" },
    // Past a month's edge.
    { from: "2027-01-31", key: "ArrowRight", to: "2027-02-01" },
    { from: "2027-02-01", key: "ArrowLeft", to: "2027-01-31" },
    { from: "2027-01-28", key: "ArrowDown", to: "2027-02-04" },
    { from: "2027-03-31", key: "End", to: "2027-04-04" },
    // Past a year's edge.
    { from: "2026-12-31", key: "ArrowRight", to: "2027-01-01" },
    { from: "2027-01-01", key: "ArrowLeft", to: "2026-12-31" },
    { from: "2027-01-03", key: "ArrowUp", to: "2026-12-27" },
    { from: "2027-01-01", key: "Home", to: "2026-12-28" },
    { from: "2026-12-31", key: "PageDown", to: "2027-01-31" },
    // Around 29 February.
    { from: "2028-02-28", key: "ArrowRight", to: "2028-02-29" },
    { from: "2027-02-28", key: "ArrowRight", to: "2027-03-01" },
    { from: "2028-02-29", key: "PageDown", to: "2028-03-29" },
    // To a month with no such date.
    { from: "2027-01-31", key: "PageDown", to: "2027-02-28" },
    { from: "2028-01-31", key: "PageDown", to: "2028-02-29" },
    { from: "2027-03-31", key: "PageUp", to: "2027-02-28" },
    // Already at the week's first or last day, and from one to the other.
    { from: "2027-01-11", key: "Home", to: "2027-01-11" },
    { from: "2027-01-11", key: "End", to: "2027-01-17" },
    { from: "2027-01-17", key: "End", to: "2027-01-17" },
    { from: "2027-01-17", key: "Home", to: "2027-01-11" },
    // At the first and the last day there is.
    { from: "0001-01-01", key: "ArrowLeft", to: "0001-01-01" },
    { from: "0001-01-01", key: "PageUp", to: "0001-01-01" },
    { from: "9999-12-31", key: "ArrowDown", to: "9999-12-31" },
    { from: "9999-12-31", key: "PageDown", to: "9999-12-31" },
    // Keys that move nothing.
    { from: "2027-01-14", key: "Enter", to: undefined },
    { from: "2027-01-14", key: " ", to: undefined },
    { from: "2027-01-14", key: "Tab", to: undefined },
  ])("moves $from by '$key' to $to", ({ from, key, to }) => {
    expect(moveDay(from, key)).toBe(to);
  });
});
