import { type Deliverable, type DeliverableDateChange, periodOf } from "@enzo/shared";
import { describe, expect, it } from "vitest";
import {
  dayFinished,
  deliverableState,
  dueDateChange,
  refuseDueBeforeStart,
  slipOf,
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

describe("slipOf", () => {
  // The week runs from Monday, March 8 to Sunday, March 14, 2027.
  const LAST_SUNDAY = "2027-03-07";
  const MONDAY = "2027-03-08";
  const WEDNESDAY = "2027-03-10";
  const THURSDAY = "2027-03-11";
  const FRIDAY = "2027-03-12";
  const SUNDAY = "2027-03-14";
  const NEXT_MONDAY = "2027-03-15";

  /** One change of the due date, made at a local time in March 2027. */
  function change(
    [date, hour, minute]: [date: number, hour: number, minute?: number],
    oldDate: string,
    newDate: string,
  ): DeliverableDateChange {
    const changedAt = new Date(2027, 2, date, hour, minute ?? 0).toISOString();
    return { id: date, deliverableId: 1, oldDate, newDate, changedAt };
  }

  const [APRIL_1, APRIL_8, APRIL_15] = ["2027-04-01", "2027-04-08", "2027-04-15"];

  it.each<
    [string, Partial<Deliverable>, DeliverableDateChange[], { from: string; to: string } | null]
  >([
    [
      "moved later once",
      { dueDate: APRIL_8 },
      [change([10, 9], APRIL_1, APRIL_8)],
      { from: APRIL_1, to: APRIL_8 },
    ],
    [
      "moved later twice",
      { dueDate: APRIL_15 },
      [change([9, 9], APRIL_1, APRIL_8), change([10, 9], APRIL_8, APRIL_15)],
      { from: APRIL_1, to: APRIL_15 },
    ],
    [
      "moved later and put back",
      { dueDate: APRIL_1 },
      [change([9, 9], APRIL_1, APRIL_8), change([10, 9], APRIL_8, APRIL_1)],
      null,
    ],
    ["moved earlier", { dueDate: APRIL_1 }, [change([10, 9], APRIL_8, APRIL_1)], null],
    [
      "moved in the last minute of the Sunday before",
      { dueDate: APRIL_8 },
      [change([7, 23, 59], APRIL_1, APRIL_8)],
      null,
    ],
    [
      "moved at the first moment of Monday",
      { dueDate: APRIL_8 },
      [change([8, 0], APRIL_1, APRIL_8)],
      { from: APRIL_1, to: APRIL_8 },
    ],
    [
      "moved in the week and again on the next Monday",
      { dueDate: APRIL_15 },
      [change([10, 9], APRIL_1, APRIL_8), change([15, 9], APRIL_8, APRIL_15)],
      { from: APRIL_1, to: APRIL_8 },
    ],
    [
      "moved only on the next Monday",
      { dueDate: APRIL_8 },
      [change([15, 9], APRIL_1, APRIL_8)],
      null,
    ],
    [
      "moved later though finished before the week",
      { dueDate: APRIL_8, finishedOn: "2027-03-05" },
      [change([10, 9], APRIL_1, APRIL_8)],
      { from: APRIL_1, to: APRIL_8 },
    ],
  ])(
    "compares the due date as the week began with the one as it ended: %s",
    (_what, fields, changes, dueDateMoved) => {
      const slip = slipOf({ ...RACE, ...fields }, changes, periodOf("weekly", MONDAY), NEXT_MONDAY);

      expect(slip).toEqual(
        dueDateMoved
          ? { id: 1, title: RACE.title, dueDateMoved, becameOverdueOn: null }
          : undefined,
      );
    },
  );

  it.each<[string, Partial<Deliverable>, DeliverableDateChange[], string, string | null]>([
    ["due Wednesday and not finished", { dueDate: WEDNESDAY }, [], SUNDAY, THURSDAY],
    [
      "due Wednesday and finished on Thursday",
      { dueDate: WEDNESDAY, finishedOn: THURSDAY },
      [],
      SUNDAY,
      THURSDAY,
    ],
    [
      "due Wednesday and finished on Friday",
      { dueDate: WEDNESDAY, finishedOn: FRIDAY },
      [],
      SUNDAY,
      THURSDAY,
    ],
    [
      "due and finished on Wednesday",
      { dueDate: WEDNESDAY, finishedOn: WEDNESDAY },
      [],
      SUNDAY,
      null,
    ],
    ["due Sunday, in its own week", { dueDate: SUNDAY }, [], SUNDAY, null],
    ["due Sunday, in the next week", { dueDate: SUNDAY }, [], NEXT_MONDAY, NEXT_MONDAY],
    ["overdue since last week and left alone", { dueDate: "2027-03-05" }, [], SUNDAY, null],
    [
      "overdue since last week and moved on Monday to Wednesday",
      { dueDate: WEDNESDAY },
      [change([8, 9], "2027-03-05", WEDNESDAY)],
      SUNDAY,
      THURSDAY,
    ],
    [
      "due Friday and moved on Thursday back to Monday",
      { dueDate: MONDAY },
      [change([11, 9], FRIDAY, MONDAY)],
      SUNDAY,
      THURSDAY,
    ],
    [
      "due Wednesday and moved on Thursday past the week",
      { dueDate: APRIL_1 },
      [change([11, 9], WEDNESDAY, APRIL_1)],
      SUNDAY,
      THURSDAY,
    ],
    [
      "due Monday and moved on Wednesday to Thursday",
      { dueDate: THURSDAY },
      [change([10, 9], MONDAY, THURSDAY)],
      SUNDAY,
      FRIDAY,
    ],
    ["due Wednesday, which is today", { dueDate: WEDNESDAY }, [], WEDNESDAY, null],
    ["due Wednesday, which was yesterday", { dueDate: WEDNESDAY }, [], THURSDAY, THURSDAY],
    ["due the Sunday before", { dueDate: LAST_SUNDAY }, [], SUNDAY, MONDAY],
  ])(
    "gives the latest day it became overdue in the week of today: %s",
    (_what, fields, changes, today, day) => {
      const slip = slipOf({ ...RACE, ...fields }, changes, periodOf("weekly", today), today);

      expect(slip?.becameOverdueOn ?? null).toBe(day);
    },
  );
});

describe("withState", () => {
  it.each([
    ["the day before", "2027-05-01", false],
    ["on", "2027-04-30", false],
    ["the day after", "2027-04-29", true],
  ])("adds the state, and whether it is due after the target: due %s", (_what, target, after) => {
    expect(withState(RACE, target, [], new Date(2027, 2, 10, 9, 0))).toStrictEqual({
      ...RACE,
      state: "in_progress",
      dueAfterGoalTarget: after,
      movedFrom: null,
    });
  });

  const change = { deliverableId: 1, changedAt: "2027-03-09T09:00:00.000Z" };

  it.each([
    ["null when it never changed", [], null],
    [
      "the old day of the last change",
      [
        { ...change, id: 1, oldDate: "2027-04-16", newDate: "2027-04-23" },
        { ...change, id: 2, oldDate: "2027-04-23", newDate: "2027-04-30" },
      ],
      "2027-04-23",
    ],
  ])("adds the day it was due before its due date last changed: %s", (_what, changes, day) => {
    const given = withState(RACE, "2027-04-30", changes, new Date(2027, 2, 10, 9, 0));

    expect(given.movedFrom).toBe(day);
  });
});
