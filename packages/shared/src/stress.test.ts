import { describe, expect, it } from "vitest";
import { StressRatingSchema } from "./stress.ts";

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
