import { describe, expect, it } from "vitest";
import {
  dayFinished,
  deliverableState,
  dueDateChange,
  refuseDueBeforeStart,
  withState,
} from "./deliverables.ts";
import { ConflictError } from "./errors.ts";

const RACE = {
  id: 1,
  goalId: 1,
  title: "Finish a 10 km race",
  startDate: "2027-03-01",
  dueDate: "2027-04-30",
  finishedOn: null,
  notes: null,
};

describe("deliverableState", () => {
  it.each([
    [
      "upcoming to the last second before its start date",
      RACE,
      new Date(2027, 1, 28, 23, 59, 59),
      "upcoming",
    ],
    ["in progress from midnight of it", RACE, new Date(2027, 2, 1, 0, 0, 0), "in_progress"],
    [
      "in progress to the last second of its due date",
      RACE,
      new Date(2027, 3, 30, 23, 59, 59),
      "in_progress",
    ],
    ["overdue from midnight after it", RACE, new Date(2027, 4, 1, 0, 0, 0), "overdue"],
    [
      "finished, though the due date has passed",
      { ...RACE, finishedOn: "2027-05-02" },
      new Date(2027, 4, 3, 9, 0),
      "finished",
    ],
    [
      "finished, though the start date is still to come",
      { ...RACE, finishedOn: "2027-02-20" },
      new Date(2027, 1, 21, 9, 0),
      "finished",
    ],
  ])("is %s", (_what, deliverable, now, state) => {
    expect(deliverableState(deliverable, now)).toBe(state);
  });
});

describe("dayFinished", () => {
  it.each([
    ["today for an unfinished one", null, "2027-05-03"],
    ["the first day for a finished one", "2027-05-02", "2027-05-02"],
  ])("is %s", (_what, finishedOn, day) => {
    expect(dayFinished({ finishedOn }, new Date(2027, 4, 3, 23, 59, 59))).toBe(day);
  });
});

describe("dueDateChange", () => {
  const now = new Date("2027-03-10T09:00:00.000Z");
  const moved = { oldDate: "2027-04-30", changedAt: "2027-03-10T09:00:00.000Z" };

  it.each([
    ["a later date", { dueDate: "2027-05-07" }, { ...moved, newDate: "2027-05-07" }],
    ["an earlier date", { dueDate: "2027-04-23" }, { ...moved, newDate: "2027-04-23" }],
    ["no change for the same date", { dueDate: "2027-04-30" }, undefined],
    ["no change when no due date is sent", { startDate: "2027-03-08" }, undefined],
  ])("gives %s", (_what, edit, change) => {
    expect(dueDateChange(RACE, edit, now)).toEqual(change);
  });
});

describe("refuseDueBeforeStart", () => {
  it.each([
    ["a due date on the start date", { dueDate: "2027-03-01" }],
    ["a start date on the due date", { startDate: "2027-04-30" }],
    ["both dates past the old due date", { startDate: "2027-05-01", dueDate: "2027-05-07" }],
    ["no dates", {}],
  ])("allows %s", (_what, edit) => {
    expect(() => refuseDueBeforeStart(RACE, edit)).not.toThrow();
  });

  it.each([
    ["a due date the day before the start date", { dueDate: "2027-02-28" }],
    ["a start date the day after the due date", { startDate: "2027-05-01" }],
  ])("refuses %s", (_what, edit) => {
    expect(() => refuseDueBeforeStart(RACE, edit)).toThrow(
      new ConflictError("The due date can't be before the start date", "due_before_start"),
    );
  });
});

describe("withState", () => {
  it.each([
    ["the day before", "2027-05-01", false],
    ["on", "2027-04-30", false],
    ["the day after", "2027-04-29", true],
  ])("adds the state, and whether it is due after the target: due %s", (_what, target, after) => {
    expect(withState(RACE, target, new Date(2027, 2, 10, 9, 0))).toStrictEqual({
      ...RACE,
      state: "in_progress",
      dueAfterGoalTarget: after,
    });
  });
});
