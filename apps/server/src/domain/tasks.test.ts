import type { TaskMove } from "@enzo/shared";
import { describe, expect, it } from "vitest";
import { ConflictError } from "./errors.ts";
import { dayCompleted, refuseChangedDay, withHistory } from "./tasks.ts";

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
