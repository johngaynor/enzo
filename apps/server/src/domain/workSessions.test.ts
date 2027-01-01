import { periodOf, type WorkSession } from "@enzo/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { workedInPeriod } from "./workSessions.ts";

describe("workedInPeriod", () => {
  beforeEach(() => {
    vi.stubEnv("TZ", "America/New_York");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  /** The ISO string of a local time in New York, which is 5 hours behind until March 14, 2027, at 2:00, and then 4. */
  const at = (local: string, behind = 5) => new Date(`${local}:00-0${behind}:00`).toISOString();

  type Times = Pick<WorkSession, "startedAt" | "endedAt">;

  const HOUR = 3_600_000;
  const LATER = at("2027-03-16T09:00", 4);
  const OVER_MIDNIGHT = { startedAt: at("2027-03-09T22:00"), endedAt: at("2027-03-10T01:30") };
  const OVER_SUNDAY = { startedAt: at("2027-03-14T22:00", 4), endedAt: at("2027-03-15T01:30", 4) };
  const SINCE_FRIDAY = { startedAt: at("2027-03-12T22:00"), endedAt: null };
  const SINCE_WEDNESDAY = { startedAt: at("2027-03-10T09:00"), endedAt: null };
  // In New York this start is on a day before the year 0, which no Day can be.
  const MISTYPED = { startedAt: "0000-01-01T00:00:00.000Z", endedAt: at("2027-03-15T12:00", 4) };

  it.each<[string, Times, string, string, number[], number]>([
    ["one over midnight", OVER_MIDNIGHT, LATER, "2027-03-08", [0, 2, 1.5, 0, 0, 0, 0], 3.5],
    [
      "one from Sunday into Monday, in its first week",
      OVER_SUNDAY,
      LATER,
      "2027-03-08",
      [0, 0, 0, 0, 0, 0, 2],
      2,
    ],
    [
      "one from Sunday into Monday, in its second week",
      OVER_SUNDAY,
      LATER,
      "2027-03-15",
      [1.5, 0, 0, 0, 0, 0, 0],
      1.5,
    ],
    [
      "one with a mistyped year, through a week whose Sunday has 23 hours",
      MISTYPED,
      LATER,
      "2027-03-08",
      [24, 24, 24, 24, 24, 24, 23],
      167,
    ],
    [
      "a running one, in a week that is over",
      SINCE_FRIDAY,
      LATER,
      "2027-03-08",
      [0, 0, 0, 0, 2, 24, 23],
      49,
    ],
    [
      "a running one when the clock has gone back past its start",
      SINCE_WEDNESDAY,
      at("2027-03-10T08:00"),
      "2027-03-08",
      [0, 0, 0, 0, 0, 0, 0],
      0,
    ],
  ])("counts %s", (_what, session, now, monday, hours, total) => {
    const worked = workedInPeriod([session], periodOf("weekly", monday), new Date(now));
    const firstDate = Number(monday.slice(-2));

    expect(worked).toEqual({
      days: hours.map((count, index) => ({
        day: `2027-03-${String(firstDate + index).padStart(2, "0")}`,
        workedMs: count * HOUR,
      })),
      workedMs: total * HOUR,
    });
  });
});
