import { describe, expect, it } from "vitest";
import { nightDue } from "./backups.ts";

describe("nightDue", () => {
  it.each([
    ["a minute before 02:00", new Date(2027, 2, 10, 1, 59), "2027-03-09"],
    ["02:00 itself", new Date(2027, 2, 10, 2, 0), "2027-03-10"],
    ["early on the 1st of a month", new Date(2027, 2, 1, 1, 0), "2027-02-28"],
    ["early on January 1", new Date(2027, 0, 1, 1, 0), "2026-12-31"],
  ])("gives the night that began last: %s", (_, now, night) => {
    expect(nightDue(now)).toBe(night);
  });
});
