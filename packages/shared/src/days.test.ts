import { describe, expect, it } from "vitest";
import { dayAfter, dayBefore, dayOf, freezesAt, isDayOpen, shortDay, weekdayDay } from "./days.ts";

describe("a day stays open until noon the next day", () => {
  it("is open during the day itself", () => {
    expect(isDayOpen("2027-03-10", new Date(2027, 2, 10, 21, 30))).toBe(true);
  });

  it("is still open the next morning", () => {
    expect(isDayOpen("2027-03-10", new Date(2027, 2, 11, 11, 59, 59))).toBe(true);
  });

  it("is frozen from noon the next day", () => {
    expect(isDayOpen("2027-03-10", new Date(2027, 2, 11, 12, 0, 0))).toBe(false);
  });

  it("freezes the last day of a month on the 1st of the next", () => {
    expect(freezesAt("2027-01-31")).toEqual(new Date(2027, 1, 1, 12, 0, 0));
  });
});

describe("dayOf", () => {
  it("gives the local day of a moment", () => {
    expect(dayOf(new Date(2027, 0, 5, 0, 0, 1))).toBe("2027-01-05");
  });
});

describe("dayAfter", () => {
  it.each([
    ["the end of a month", "2027-03-31", "2027-04-01"],
    ["the end of a year", "2027-12-31", "2028-01-01"],
    ["February 28 in a leap year", "2028-02-28", "2028-02-29"],
    ["February 29", "2028-02-29", "2028-03-01"],
    ["a year below 100", "0099-12-31", "0100-01-01"],
  ])("gives the next day after %s", (_what, day, next) => {
    expect(dayAfter(day)).toBe(next);
  });
});

describe("dayBefore", () => {
  it.each([
    ["the start of a month", "2027-04-01", "2027-03-31"],
    ["the start of a year", "2028-01-01", "2027-12-31"],
    ["March 1", "2027-03-01", "2027-02-28"],
    ["March 1 in a leap year", "2028-03-01", "2028-02-29"],
    ["a year below 100", "0100-01-01", "0099-12-31"],
  ])("gives the day before %s", (_what, day, before) => {
    expect(dayBefore(day)).toBe(before);
  });
});

describe("freezesAt", () => {
  it("refuses text that isn't a day", () => {
    expect(() => freezesAt("March 10")).toThrow("Not a day");
  });
});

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
