import { periodOf } from "@enzo/shared";
import { describe, expect, it } from "vitest";
import { monthlyWork, weeklyWork } from "./workSnapshots.ts";

describe("weeklyWork", () => {
  it("gives the ratings oldest first, then by id, with only their level, time and contributors", () => {
    const now = new Date(2027, 2, 15, 12, 0);
    const early = new Date(2027, 2, 9, 10, 0).toISOString();
    const late = new Date(2027, 2, 12, 17, 0).toISOString();
    const both = { adding: [{ id: 1, name: "Work" }], relieving: [{ id: 3, name: "Sleep" }] };
    const none = { adding: [], relieving: [] };
    const relieved = { adding: [], relieving: [{ id: 1, name: "Work" }] };
    // In the order that the database gives them.
    const ratings = [
      { id: 1, level: 5, ratedAt: late, note: "Two deadlines", ...both },
      { id: 3, level: 2, ratedAt: early, note: null, ...none },
      { id: 2, level: 4, ratedAt: early, note: "Three calls in a row", ...relieved },
    ];

    const work = weeklyWork([], [], ratings, periodOf("weekly", "2027-03-08"), now);

    expect(work.ratings).toEqual([
      { level: 4, ratedAt: early, ...relieved },
      { level: 2, ratedAt: early, ...none },
      { level: 5, ratedAt: late, ...both },
    ]);
  });
});

describe("monthlyWork", () => {
  it.each<[string, string, [monday: string, hoursPerWeek: number | null][]]>([
    [
      "from a Monday to a Sunday",
      "2027-02-01",
      [
        ["2027-02-01", null],
        ["2027-02-08", null],
        ["2027-02-15", null],
        ["2027-02-22", null],
      ],
    ],
    [
      "from a Thursday to a Friday",
      "2027-04-01",
      [
        ["2027-03-29", 36],
        ["2027-04-05", 36],
        ["2027-04-12", 40],
        ["2027-04-19", 40],
        ["2027-04-26", 40],
      ],
    ],
    [
      "from a Sunday to a Tuesday",
      "2027-08-01",
      [
        ["2027-07-26", 40],
        ["2027-08-02", 40],
        ["2027-08-09", 40],
        ["2027-08-16", 40],
        ["2027-08-23", 40],
        ["2027-08-30", 30],
      ],
    ],
  ])("gives the target of each week with a day in a month %s", (_what, firstDay, expected) => {
    const targets = [
      { hoursPerWeek: 36, appliesFrom: "2027-03-29" },
      { hoursPerWeek: 40, appliesFrom: "2027-04-12" },
      { hoursPerWeek: 30, appliesFrom: "2027-08-30" },
    ];
    const now = new Date(2027, 8, 1, 12, 0);

    const work = monthlyWork([], targets, [], periodOf("monthly", firstDay), now);

    expect(work.hoursTargets).toEqual(
      expected.map(([monday, hoursPerWeek]) => ({ firstDay: monday, hoursPerWeek })),
    );
  });
});
