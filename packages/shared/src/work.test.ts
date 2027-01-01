import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  HoursTargetSchema,
  NewWorkSessionSchema,
  StressRatingSchema,
  splitSession,
  type WorkSession,
  WorkSessionSchema,
} from "./work.ts";

const SESSION = {
  id: 1,
  startedAt: "2027-03-10T09:00:00.000Z",
  endedAt: "2027-03-10T12:30:00.000Z",
};
const TARGET = { id: 1, hoursPerWeek: 37.5, appliesFrom: "2027-03-08" };
const RATING = {
  id: 1,
  level: 3,
  ratedAt: "2027-03-10T14:20:00.000Z",
  note: "Three calls in a row",
};

describe("WorkSessionSchema", () => {
  it.each([
    ["a finished session", SESSION],
    ["a running session", { ...SESSION, endedAt: null }],
    ["a session that ends the moment it starts", { ...SESSION, endedAt: SESSION.startedAt }],
    [
      "an end that is later, and sorts first as text",
      { ...SESSION, startedAt: "2027-03-10T09:00:00Z", endedAt: "2027-03-10T09:00:00.500Z" },
    ],
  ])("accepts %s", (_what, input) => {
    expect(WorkSessionSchema.parse(input)).toStrictEqual(input);
  });

  it.each([
    ["an end before the start", { ...SESSION, endedAt: "2027-03-10T08:59:59.999Z" }, "endedAt"],
    ["an end that isn't a moment", { ...SESSION, endedAt: "noon" }, "endedAt"],
    ["an end that is left out", { id: 1, startedAt: SESSION.startedAt }, "endedAt"],
    ["no start", { ...SESSION, startedAt: null }, "startedAt"],
  ])("refuses %s", (_what, input, field) => {
    const result = WorkSessionSchema.safeParse(input);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([[field]]);
  });
});

describe("NewWorkSessionSchema", () => {
  it("gives both times in the form of toISOString()", () => {
    const input = { startedAt: "2027-03-10T09:00:00Z", endedAt: "2027-03-10T12:30:00.5Z" };
    expect(NewWorkSessionSchema.parse(input)).toStrictEqual({
      startedAt: "2027-03-10T09:00:00.000Z",
      endedAt: "2027-03-10T12:30:00.500Z",
    });
  });

  it("says what is wrong with an end before the start", () => {
    const { startedAt } = SESSION;
    const result = NewWorkSessionSchema.safeParse({ startedAt, endedAt: "2027-03-10T08:00:00Z" });
    expect(result.error?.issues[0]?.message).toBe("A session can't end before it starts");
  });
});

describe("HoursTargetSchema", () => {
  it.each([
    ["hours with a decimal", TARGET],
    ["every hour of the week", { ...TARGET, hoursPerWeek: 168 }],
    ["no target from a date on", { ...TARGET, hoursPerWeek: null }],
  ])("accepts %s", (_what, input) => {
    expect(HoursTargetSchema.parse(input)).toStrictEqual(input);
  });

  it.each([
    ["0 hours", { ...TARGET, hoursPerWeek: 0 }, "hoursPerWeek"],
    ["hours below 0", { ...TARGET, hoursPerWeek: -1 }, "hoursPerWeek"],
    ["more hours than a week has", { ...TARGET, hoursPerWeek: 168.5 }, "hoursPerWeek"],
    ["a day that isn't real", { ...TARGET, appliesFrom: "2027-02-31" }, "appliesFrom"],
  ])("refuses %s", (_what, input, field) => {
    const result = HoursTargetSchema.safeParse(input);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([[field]]);
  });
});

describe("StressRatingSchema", () => {
  it.each([
    ["a rating with a note", RATING],
    ["a rating with no note", { ...RATING, note: null }],
    ["the lowest level", { ...RATING, level: 1 }],
    ["the highest level", { ...RATING, level: 5 }],
  ])("accepts %s", (_what, input) => {
    expect(StressRatingSchema.parse(input)).toStrictEqual(input);
  });

  it.each([
    ["a level below 1", { ...RATING, level: 0 }, "level"],
    ["a level above 5", { ...RATING, level: 6 }, "level"],
    ["a level that isn't whole", { ...RATING, level: 2.5 }, "level"],
    ["a time that is only a day", { ...RATING, ratedAt: "2027-03-10" }, "ratedAt"],
  ])("refuses %s", (_what, input, field) => {
    const result = StressRatingSchema.safeParse(input);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([[field]]);
  });
});

describe("splitSession", () => {
  beforeEach(() => {
    vi.stubEnv("TZ", "Pacific/Auckland");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  /** The ISO string of a local time in Auckland, which is 13 hours ahead until April 4, 2027, and then 12. */
  const at = (local: string, ahead = 13) => new Date(`${local}:00+${ahead}:00`).toISOString();

  type Times = Pick<WorkSession, "startedAt" | "endedAt">;
  type Part = [
    day: string,
    monday: string,
    sunday: string,
    startedAt: string,
    endedAt: string,
    hours: number,
  ];

  const LATER = at("2027-04-20T09:00", 12);

  it.each<[string, Times, string, Part[]]>([
    [
      "a session within one day",
      { startedAt: at("2027-03-10T08:00"), endedAt: at("2027-03-10T11:30") },
      LATER,
      [
        [
          "2027-03-10",
          "2027-03-08",
          "2027-03-14",
          at("2027-03-10T08:00"),
          at("2027-03-10T11:30"),
          3.5,
        ],
      ],
    ],
    [
      "a session that crosses midnight",
      { startedAt: at("2027-03-10T22:00"), endedAt: at("2027-03-11T01:30") },
      LATER,
      [
        [
          "2027-03-10",
          "2027-03-08",
          "2027-03-14",
          at("2027-03-10T22:00"),
          at("2027-03-11T00:00"),
          2,
        ],
        [
          "2027-03-11",
          "2027-03-08",
          "2027-03-14",
          at("2027-03-11T00:00"),
          at("2027-03-11T01:30"),
          1.5,
        ],
      ],
    ],
    [
      "a session that crosses from Sunday into Monday",
      { startedAt: at("2027-03-14T23:00"), endedAt: at("2027-03-15T02:00") },
      LATER,
      [
        [
          "2027-03-14",
          "2027-03-08",
          "2027-03-14",
          at("2027-03-14T23:00"),
          at("2027-03-15T00:00"),
          1,
        ],
        [
          "2027-03-15",
          "2027-03-15",
          "2027-03-21",
          at("2027-03-15T00:00"),
          at("2027-03-15T02:00"),
          2,
        ],
      ],
    ],
    [
      "a session over the 25 hours of the day the clocks go back",
      { startedAt: at("2027-04-03T23:00"), endedAt: at("2027-04-05T01:00", 12) },
      LATER,
      [
        [
          "2027-04-03",
          "2027-03-29",
          "2027-04-04",
          at("2027-04-03T23:00"),
          at("2027-04-04T00:00"),
          1,
        ],
        [
          "2027-04-04",
          "2027-03-29",
          "2027-04-04",
          at("2027-04-04T00:00"),
          at("2027-04-05T00:00", 12),
          25,
        ],
        [
          "2027-04-05",
          "2027-04-05",
          "2027-04-11",
          at("2027-04-05T00:00", 12),
          at("2027-04-05T01:00", 12),
          1,
        ],
      ],
    ],
    [
      "a running session, up to now",
      { startedAt: at("2027-03-10T22:00"), endedAt: null },
      at("2027-03-11T00:30"),
      [
        [
          "2027-03-10",
          "2027-03-08",
          "2027-03-14",
          at("2027-03-10T22:00"),
          at("2027-03-11T00:00"),
          2,
        ],
        [
          "2027-03-11",
          "2027-03-08",
          "2027-03-14",
          at("2027-03-11T00:00"),
          at("2027-03-11T00:30"),
          0.5,
        ],
      ],
    ],
    [
      "a session that ends at midnight, with no part on the next day",
      { startedAt: at("2027-03-10T22:00"), endedAt: at("2027-03-11T00:00") },
      LATER,
      [
        [
          "2027-03-10",
          "2027-03-08",
          "2027-03-14",
          at("2027-03-10T22:00"),
          at("2027-03-11T00:00"),
          2,
        ],
      ],
    ],
    [
      "a session that has just started",
      { startedAt: at("2027-03-11T00:00"), endedAt: null },
      at("2027-03-11T00:00"),
      [
        [
          "2027-03-11",
          "2027-03-08",
          "2027-03-14",
          at("2027-03-11T00:00"),
          at("2027-03-11T00:00"),
          0,
        ],
      ],
    ],
    [
      "a running session when the clock has gone back past its start",
      { startedAt: at("2027-03-11T09:00"), endedAt: null },
      at("2027-03-10T09:00"),
      [
        [
          "2027-03-11",
          "2027-03-08",
          "2027-03-14",
          at("2027-03-11T09:00"),
          at("2027-03-11T09:00"),
          0,
        ],
      ],
    ],
  ])("splits %s", (_what, session, now, parts) => {
    const split = splitSession(session, new Date(now));

    expect(split).toEqual(
      parts.map(([day, firstDay, lastDay, startedAt, endedAt]) => ({
        day,
        week: { kind: "weekly", firstDay, lastDay },
        startedAt,
        endedAt,
      })),
    );
    expect(
      split.map((part) => (Date.parse(part.endedAt) - Date.parse(part.startedAt)) / 3_600_000),
    ).toEqual(parts.map(([, , , , , hours]) => hours));
  });
});
