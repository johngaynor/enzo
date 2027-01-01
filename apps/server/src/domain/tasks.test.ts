import type { EditTask, TaskMove } from "@enzo/shared";
import { describe, expect, it } from "vitest";
import { ConflictError } from "./errors.ts";
import {
  dayCompleted,
  moveByHand,
  movesSinceCarriedOver,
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
    ["today with no day sent", null, "2027-03-10"],
    ["yesterday on yesterday's list", "2027-03-09", "2027-03-09"],
    ["today on today's list", "2027-03-10", "2027-03-10"],
    ["today on a later day's list", "2027-03-11", "2027-03-10"],
  ])("is %s", (_what, listDay, day) => {
    expect(dayCompleted(listDay, new Date(2027, 2, 10, 9, 0))).toBe(day);
  });
});

describe("movesSinceCarriedOver", () => {
  // A catch-up of three days saves all of its moves at one moment.
  const CAUGHT_UP: TaskMove[] = [
    { ...CARRIED, id: 1, fromDay: "2027-03-08", toDay: "2027-03-09" },
    { ...CARRIED, id: 2, fromDay: "2027-03-09", toDay: "2027-03-10" },
    { ...CARRIED, id: 3, fromDay: "2027-03-10", toDay: "2027-03-11" },
  ];
  const LATER = { ...MOVE, id: 4, fromDay: "2027-03-11", movedAt: "2027-03-11T09:00:00.000Z" };
  const AGAIN = { ...CARRIED, id: 5, fromDay: "2027-03-09", movedAt: "2027-03-11T10:00:00.000Z" };

  it.each<[string, TaskMove[], number[]]>([
    ["several at one moment", CAUGHT_UP, [2, 3]],
    ["the same in another order", CAUGHT_UP.toReversed(), [3, 2]],
    ["a later move by hand and a second carry-over", [AGAIN, LATER, ...CAUGHT_UP], [5, 4, 2, 3]],
    ["only a move by hand from that day", [{ ...MOVE, fromDay: "2027-03-09" }], []],
    ["none", [], []],
  ])("gives the first carry-over from a day and what came after: %s", (_what, moves, ids) => {
    expect(movesSinceCarriedOver(moves, "2027-03-09").map(({ id }) => id)).toEqual(ids);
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
