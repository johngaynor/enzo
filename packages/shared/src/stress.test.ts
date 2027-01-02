import { describe, expect, it } from "vitest";
import { countContributors, StressRatingSchema } from "./stress.ts";

const RATING = {
  id: 1,
  level: 3,
  ratedAt: "2027-03-10T14:20:00.000Z",
  note: "Three calls in a row",
};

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

describe("countContributors", () => {
  const WORK = { id: 1, name: "Work" };
  const SLEEP = { id: 3, name: "Sleep" };

  it.each<[string, Parameters<typeof countContributors>[0], ReturnType<typeof countContributors>]>([
    ["no ratings that named one", [{ adding: [], relieving: [] }], []],
    [
      "one that is on a side of each of two ratings, and comes first by its id",
      [
        { adding: [SLEEP], relieving: [WORK] },
        { adding: [WORK], relieving: [] },
      ],
      [
        { ...WORK, adding: 1, relieving: 1 },
        { ...SLEEP, adding: 1, relieving: 0 },
      ],
    ],
    [
      "one that two ratings have on the same side",
      [
        { adding: [], relieving: [WORK] },
        { adding: [], relieving: [WORK] },
      ],
      [{ ...WORK, adding: 0, relieving: 2 }],
    ],
  ])("is right for %s", (_what, ratings, counts) => {
    expect(countContributors(ratings)).toEqual(counts);
  });
});
