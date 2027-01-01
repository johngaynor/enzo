import { periodOf } from "@enzo/shared";
import { describe, expect, it } from "vitest";
import { weeklyWork } from "./workSnapshots.ts";

describe("weeklyWork", () => {
  it("gives the ratings oldest first, then by id, with only their level and time", () => {
    const now = new Date(2027, 2, 15, 12, 0);
    const early = new Date(2027, 2, 9, 10, 0).toISOString();
    const late = new Date(2027, 2, 12, 17, 0).toISOString();
    // In the order that the database gives them.
    const ratings = [
      { id: 1, level: 5, ratedAt: late, note: "Two deadlines" },
      { id: 3, level: 2, ratedAt: early, note: null },
      { id: 2, level: 4, ratedAt: early, note: "Three calls in a row" },
    ];

    const work = weeklyWork([], [], ratings, periodOf("weekly", "2027-03-08"), now);

    expect(work.ratings).toEqual([
      { level: 4, ratedAt: early },
      { level: 2, ratedAt: early },
      { level: 5, ratedAt: late },
    ]);
  });
});
