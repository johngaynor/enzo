import { describe, expect, it } from "vitest";
import { type ContributorOfRating, countContributors } from "./stressRatings.ts";

const WORK = { id: 1, name: "Work" };
const SLEEP = { id: 3, name: "Sleep" };

describe("countContributors", () => {
  it.each<[string, ContributorOfRating[], ReturnType<typeof countContributors>]>([
    ["no ratings that named one", [], []],
    [
      "one that is on a side of each of two ratings, and comes first by its id",
      [
        { ...SLEEP, ratingId: 1, side: "adding" },
        { ...WORK, ratingId: 1, side: "relieving" },
        { ...WORK, ratingId: 2, side: "adding" },
      ],
      [
        { ...WORK, adding: 1, relieving: 1 },
        { ...SLEEP, adding: 1, relieving: 0 },
      ],
    ],
    [
      "one that two ratings have on the same side",
      [
        { ...WORK, ratingId: 1, side: "relieving" },
        { ...WORK, ratingId: 2, side: "relieving" },
      ],
      [{ ...WORK, adding: 0, relieving: 2 }],
    ],
  ])("is right for %s", (_what, named, counts) => {
    expect(countContributors(named)).toEqual(counts);
  });
});
