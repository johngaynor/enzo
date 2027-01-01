import type { EditTask, TaskMove } from "@enzo/shared";
import { describe, expect, it } from "vitest";
import { ConflictError } from "./errors.ts";
import {
  asDaySees,
  dayCompleted,
  moveByHand,
  refuseChangedDay,
  refuseFrozenDay,
  withHistory,
} from "./tasks.ts";

const TASK = {
  id: 1,
  title: "Run 5 km",
  day: "2027-03-10",
  deliverableId: null,
  doneOn: null,
  position: 0,
};

const MOVE: TaskMove = {
  id: 1,
  taskId: 1,
  fromDay: "2027-03-01",
  toDay: "2027-03-10",
  reason: "by_hand",
  movedAt: "2027-03-01T09:00:00.000Z",
};
const CARRIED: TaskMove = { ...MOVE, reason: "carry_over" };

const LATER_WITH_LOWER_ID: TaskMove[] = [
  { ...MOVE, id: 1, fromDay: "2027-03-03", movedAt: "2027-03-03T09:00:00.000Z" },
  { ...MOVE, id: 2, fromDay: "2027-03-02", movedAt: "2027-03-02T09:00:00.000Z" },
];
const AT_ONE_MOMENT: TaskMove[] = [
  { ...MOVE, id: 1, fromDay: "2027-03-03" },
  { ...MOVE, id: 2, fromDay: "2027-03-02" },
];

describe("dayCompleted", () => {
  it.each([
    ["today for one that isn't done", null, "2027-03-10"],
    ["the first day for one that is done", "2027-03-09", "2027-03-09"],
  ])("is %s", (_what, doneOn, day) => {
    expect(dayCompleted({ doneOn }, new Date(2027, 2, 10, 23, 59, 59))).toBe(day);
  });
});

describe("withHistory", () => {
  it.each<[string, TaskMove[], number, string | null]>([
    ["no moves", [], 0, null],
    [
      "two carry-overs",
      [CARRIED, { ...CARRIED, id: 2, movedAt: "2027-03-02T00:00:00.000Z" }],
      2,
      null,
    ],
    [
      "a move by hand and a later carry-over",
      [MOVE, { ...CARRIED, id: 2, fromDay: "2027-03-02", movedAt: "2027-03-03T00:00:00.000Z" }],
      1,
      "2027-03-01",
    ],
    ["the later move by hand first, with the lower id", LATER_WITH_LOWER_ID, 0, "2027-03-03"],
    [
      "the later move by hand last, with the lower id",
      LATER_WITH_LOWER_ID.toReversed(),
      0,
      "2027-03-03",
    ],
    ["two moves by hand at one moment", AT_ONE_MOMENT, 0, "2027-03-02"],
    ["the same two the other way round", AT_ONE_MOMENT.toReversed(), 0, "2027-03-02"],
    [
      "a newest move by hand that left no day",
      [MOVE, { ...MOVE, id: 2, fromDay: null, movedAt: "2027-03-02T09:00:00.000Z" }],
      0,
      "2027-03-01",
    ],
    ["only a move by hand that left no day", [{ ...MOVE, fromDay: null }], 0, null],
  ])("adds the carry-overs and the day last left by hand: %s", (_what, moves, count, from) => {
    expect(withHistory(TASK, moves)).toStrictEqual({
      ...TASK,
      carryOverCount: count,
      movedFrom: from,
    });
  });
});

describe("asDaySees", () => {
  const DAY = "2027-03-10";
  const NEXT_DAY = "2027-03-11";
  const morning = new Date(2027, 2, 11, 11, 59, 59);
  const noon = new Date(2027, 2, 11, 12, 0);
  const OVER: TaskMove = {
    ...CARRIED,
    fromDay: DAY,
    toDay: NEXT_DAY,
    movedAt: "2027-03-12T09:00:00.000Z",
  };
  const OVER_AGAIN: TaskMove = { ...OVER, id: 2, fromDay: NEXT_DAY, toDay: "2027-03-12" };
  const BACK_BY_HAND: TaskMove = {
    ...OVER,
    id: 2,
    fromDay: NEXT_DAY,
    toDay: DAY,
    reason: "by_hand",
  };

  it.each<[string, string, string | null, TaskMove[], Date, string]>([
    ["planned and unfinished", DAY, null, [], noon, "open"],
    ["planned and done", DAY, DAY, [], noon, "done"],
    ["carried over and unfinished just before noon", NEXT_DAY, null, [OVER], morning, "open"],
    ["carried over and unfinished at noon", NEXT_DAY, null, [OVER], noon, "moved"],
    ["carried over and done before noon", NEXT_DAY, NEXT_DAY, [OVER], morning, "moved"],
    ["carried over, done and put back", DAY, NEXT_DAY, [OVER, BACK_BY_HAND], morning, "done"],
  ])("gives the state of a task: %s", (_what, day, doneOn, moves, now, state) => {
    expect(asDaySees({ ...TASK, day, doneOn }, moves, DAY, now).state).toBe(state);
  });

  const FIRST_BY_HAND: TaskMove = { ...MOVE, toDay: DAY };
  const LATER_BY_HAND: TaskMove = { ...OVER_AGAIN, id: 3, reason: "by_hand" };

  it.each<[string, TaskMove[], string, number, string | null]>([
    ["the first of two days it was carried over from", [OVER, OVER_AGAIN], DAY, 0, null],
    ["the second of them", [OVER, OVER_AGAIN], NEXT_DAY, 1, null],
    ["the day it is on now", [OVER, OVER_AGAIN], "2027-03-12", 2, null],
    [
      "a day it was moved to by hand before, and from by hand after",
      [FIRST_BY_HAND, { ...OVER, id: 2 }, LATER_BY_HAND],
      DAY,
      0,
      "2027-03-01",
    ],
  ])("gives the history as of %s", (_what, moves, day, carryOverCount, movedFrom) => {
    const task = { ...TASK, day: "2027-03-12" };
    const now = new Date(2027, 2, 12, 9, 0);

    for (const inSomeOrder of [moves, moves.toReversed()]) {
      expect(asDaySees(task, inSomeOrder, day, now)).toStrictEqual({
        ...task,
        carryOverCount,
        movedFrom,
        state: expect.any(String),
      });
    }
  });
});

describe("moveByHand", () => {
  const now = new Date("2027-03-10T09:00:00.000Z");
  const left = {
    fromDay: "2027-03-10",
    reason: "by_hand",
    movedAt: "2027-03-10T09:00:00.000Z",
  };

  it.each<[string, string | null, EditTask, object | undefined]>([
    ["a move to a later day", TASK.day, { day: "2027-03-11" }, { ...left, toDay: "2027-03-11" }],
    ["a move to an earlier day", TASK.day, { day: "2027-03-09" }, { ...left, toDay: "2027-03-09" }],
    ["a move to unplanned", TASK.day, { day: null }, { ...left, toDay: null }],
    ["no move for an unplanned task given a day", null, { day: "2027-03-11" }, undefined],
    ["no move for the same day", TASK.day, { day: TASK.day }, undefined],
    ["no move for an unplanned task that stays so", null, { day: null }, undefined],
    ["no move when no day is sent", TASK.day, { title: "Run 6 km" }, undefined],
  ])("gives %s", (_what, day, edit, move) => {
    expect(moveByHand({ day }, edit, now)).toEqual(move);
  });
});

describe("refuseFrozenDay", () => {
  const noon = new Date(2027, 2, 11, 12, 0);

  it.each([
    ["yesterday just before noon", "2027-03-10", new Date(2027, 2, 11, 11, 59, 59, 999)],
    ["no day", null, noon],
  ])("allows %s", (_what, day, now) => {
    expect(() => refuseFrozenDay(day, now)).not.toThrow();
  });

  it("refuses yesterday from noon", () => {
    expect(() => refuseFrozenDay("2027-03-10", noon)).toThrow(
      new ConflictError("That day is frozen.", "day_frozen"),
    );
  });
});

describe("refuseChangedDay", () => {
  const SAVED = [{ id: 1 }, { id: 2 }, { id: 3 }];

  it.each([
    ["the day's tasks in another order", SAVED, [3, 1, 2]],
    ["an empty list for a day with no tasks", [], []],
  ])("allows %s", (_what, tasks, taskIds) => {
    expect(() => refuseChangedDay(tasks, taskIds)).not.toThrow();
  });

  it.each([
    ["one missing", [3, 1]],
    ["one too many", [3, 1, 2, 4]],
    ["one swapped for another", [3, 1, 4]],
  ])("refuses a list with %s", (_what, taskIds) => {
    expect(() => refuseChangedDay(SAVED, taskIds)).toThrow(
      new ConflictError(
        "The tasks of that day have changed. Load them again.",
        "day_tasks_changed",
      ),
    );
  });
});
