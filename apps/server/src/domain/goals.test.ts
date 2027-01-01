import type { DeliverableState, GoalPace, GoalProgress } from "@enzo/shared";
import { describe, expect, it } from "vitest";
import { dayAchieved, goalPace, goalProgress, goalStatus, momentDropped } from "./goals.ts";

const GOAL = { targetDate: "2027-10-17", droppedAt: null, achievedOn: null };
const DROPPED_AT = "2027-05-01T09:00:00.000Z";
const LONG_AFTER = new Date(2027, 11, 1, 9, 0);

describe("goalStatus", () => {
  it.each([
    ["active before its target date", GOAL, new Date(2027, 2, 10, 9, 0), "active"],
    [
      "active to the last second of its target date",
      GOAL,
      new Date(2027, 9, 17, 23, 59, 59),
      "active",
    ],
    ["missed from midnight after it", GOAL, new Date(2027, 9, 18, 0, 0, 0), "missed"],
    [
      "achieved before its target date",
      { ...GOAL, achievedOn: "2027-03-09" },
      new Date(2027, 2, 10, 9, 0),
      "achieved",
    ],
    [
      "achieved, though the date has passed",
      { ...GOAL, achievedOn: "2027-10-20" },
      LONG_AFTER,
      "achieved",
    ],
    [
      "dropped, though the date has passed",
      { ...GOAL, droppedAt: DROPPED_AT },
      LONG_AFTER,
      "dropped",
    ],
    [
      "dropped, though it was achieved",
      { ...GOAL, droppedAt: DROPPED_AT, achievedOn: "2027-04-30" },
      LONG_AFTER,
      "dropped",
    ],
  ])("is %s", (_what, goal, now, status) => {
    expect(goalStatus(goal, now)).toBe(status);
  });
});

describe("goalProgress and goalPace", () => {
  it.each<[string, DeliverableState[], GoalProgress, GoalPace | null]>([
    ["no deliverables", [], { finished: 0, total: 0 }, null],
    [
      "all upcoming or in progress",
      ["in_progress", "upcoming"],
      { finished: 0, total: 2 },
      "on_pace",
    ],
    [
      "one overdue among others",
      ["finished", "overdue", "upcoming"],
      { finished: 1, total: 3 },
      "off_pace",
    ],
    [
      "one finished and none overdue",
      ["finished", "in_progress"],
      { finished: 1, total: 2 },
      "on_pace",
    ],
  ])("with %s", (_what, states, progress, pace) => {
    const deliverables = states.map((state) => ({ state }));
    expect(goalProgress(deliverables)).toStrictEqual(progress);
    expect(goalPace(deliverables)).toBe(pace);
  });
});

describe("dayAchieved", () => {
  it.each([
    ["empty with no deliverables", null, [], null],
    ["emptied with no deliverables left", "2027-04-30", [], null],
    ["empty while one is unfinished", null, ["2027-04-30", null], null],
    ["emptied once one is unfinished", "2027-04-30", ["2027-04-30", null], null],
    ["today once all are finished", null, ["2027-04-30", "2027-12-01"], "2027-12-01"],
    ["the first day while all stay finished", "2027-04-30", ["2027-04-30"], "2027-04-30"],
  ])("is %s", (_what, achievedOn, finishedDays, day) => {
    const deliverables = finishedDays.map((finishedOn) => ({ finishedOn }));
    expect(dayAchieved({ achievedOn }, deliverables, LONG_AFTER)).toBe(day);
  });
});

describe("momentDropped", () => {
  it.each([
    ["now for a goal that isn't dropped", null, LONG_AFTER.toISOString()],
    ["the first moment for one that is", DROPPED_AT, DROPPED_AT],
  ])("is %s", (_what, droppedAt, moment) => {
    expect(momentDropped({ droppedAt }, LONG_AFTER)).toBe(moment);
  });
});
