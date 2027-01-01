import { type HoursTarget, periodOf } from "@enzo/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { targetAppliesFrom, targetOfWeek } from "./hoursTargets.ts";

describe("targetAppliesFrom", () => {
  beforeEach(() => {
    vi.stubEnv("TZ", "Pacific/Auckland");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ["the first moment of a Monday", "2027-03-08T00:00:00.000+13:00"],
    ["a Wednesday", "2027-03-10T09:00:00.000+13:00"],
    ["the last moment of a Sunday", "2027-03-14T23:59:59.999+13:00"],
  ])("gives the Monday of the local week on %s", (_what, now) => {
    expect(targetAppliesFrom(new Date(now))).toBe("2027-03-08");
  });
});

describe("targetOfWeek", () => {
  type Target = Pick<HoursTarget, "hoursPerWeek" | "appliesFrom">;

  const MONDAY: Target = { hoursPerWeek: 40, appliesFrom: "2027-03-01" };
  const NEXT_WEDNESDAY: Target = { hoursPerWeek: 32, appliesFrom: "2027-03-10" };
  // Newest first, since the order of the rows must not count.
  const BOTH = [NEXT_WEDNESDAY, MONDAY];

  it.each<[string, Target[], string, number | null]>([
    ["no targets at all", [], "2027-03-01", null],
    ["a week before the first target", BOTH, "2027-02-22", null],
    ["a week whose Monday a target starts on", BOTH, "2027-03-01", 40],
    ["a week that a target starts in the middle of", BOTH, "2027-03-08", 40],
    ["the week after that", BOTH, "2027-03-15", 32],
  ])("is right for %s", (_what, targets, monday, hours) => {
    expect(targetOfWeek(targets, periodOf("weekly", monday))).toBe(hours);
  });
});
