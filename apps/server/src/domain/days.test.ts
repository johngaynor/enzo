import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dayBounds } from "./days.ts";

describe("dayBounds", () => {
  beforeEach(() => {
    vi.stubEnv("TZ", "Pacific/Auckland");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  // Auckland is 13 hours ahead until April 4, 2027, then 12, and 13 again from September 26.
  it.each([
    ["an ordinary day", "2027-03-10", "2027-03-10T00:00+13:00", "2027-03-11T00:00+13:00"],
    ["a day of 25 hours", "2027-04-04", "2027-04-04T00:00+13:00", "2027-04-05T00:00+12:00"],
    ["a day of 23 hours", "2027-09-26", "2027-09-26T00:00+12:00", "2027-09-27T00:00+13:00"],
  ])("goes from the start of %s to the start of the next day", (_what, day, from, until) => {
    expect(dayBounds(day)).toEqual({ from: new Date(from), until: new Date(until) });
  });
});
