import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fromToday, weekInWords } from "./dayWords.ts";

describe("fromToday", () => {
  beforeEach(() => {
    // Its clocks go forward on 28 March 2027, between today and the day that is 79 days on.
    vi.stubEnv("TZ", "Europe/London");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ["2027-05-28", "in 79 days"],
    ["2027-03-11", "in 1 day"],
    ["2027-03-10", "today"],
    ["2027-03-09", "1 day ago"],
    ["2027-02-26", "12 days ago"],
  ])("says how far %s is from Wed 10 March 2027: %s", (day, words) => {
    expect(fromToday(day, new Date(2027, 2, 10, 9, 0))).toBe(words);
    expect(fromToday(day, new Date(2027, 2, 10, 23, 59))).toBe(words);
  });
});

describe("weekInWords", () => {
  it.each([
    [
      "a Monday",
      new Date(2027, 2, 8, 0, 0),
      "This week runs from Monday 8 March to Sunday 14 March, written 2027-03-08 to 2027-03-14.",
    ],
    [
      "a Sunday",
      new Date(2027, 2, 14, 23, 59),
      "This week runs from Monday 8 March to Sunday 14 March, written 2027-03-08 to 2027-03-14.",
    ],
    [
      "a day before a new year in the same week",
      new Date(2026, 11, 30, 9, 0),
      "This week runs from Monday 28 December to Sunday 3 January 2027, written 2026-12-28 to 2027-01-03.",
    ],
    [
      "a day after a new year in the same week",
      new Date(2027, 0, 1, 9, 0),
      "This week runs from Monday 28 December 2026 to Sunday 3 January, written 2026-12-28 to 2027-01-03.",
    ],
  ])("names the week on %s", (_what, now, words) => {
    expect(weekInWords(now)).toBe(words);
  });
});
