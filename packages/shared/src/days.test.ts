import { describe, expect, it } from "vitest";
import { dayOf, freezesAt, isDayOpen } from "./days.ts";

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

describe("freezesAt", () => {
  it("refuses text that isn't a day", () => {
    expect(() => freezesAt("March 10")).toThrow("Not a day");
  });
});
