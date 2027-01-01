import {
  type DailySnapshotContent,
  type DeliverableDateChange,
  periodOf,
  type Task,
  type TaskMove,
} from "@enzo/shared";
import { describe, expect, it } from "vitest";
import { dailyContent, monthlyContent, weeklyContent } from "./snapshots.ts";

const DAY_BEFORE = "2027-03-09";
const DAY = "2027-03-10";
const NEXT_DAY = "2027-03-11";
const LATER = "2027-03-12";

const TASK: Task = {
  id: 1,
  title: "Run 5 km",
  day: DAY,
  deliverableId: null,
  doneOn: null,
  position: 0,
};

/** The moment of a local time in March 2027, as the database gives it. */
function at(date: number, hour: number, minute = 0): string {
  return new Date(2027, 2, date, hour, minute).toISOString();
}

const BY_HAND: TaskMove = {
  id: 1,
  taskId: 1,
  fromDay: DAY,
  toDay: LATER,
  reason: "by_hand",
  movedAt: at(10, 9),
};
const CARRIED: TaskMove = {
  ...BY_HAND,
  toDay: NEXT_DAY,
  reason: "carry_over",
  movedAt: at(11, 0),
};
const BACK: TaskMove = { ...BY_HAND, id: 2, fromDay: LATER, toDay: DAY, movedAt: at(10, 10) };

describe("dailyContent", () => {
  it.each<[string, Partial<Task>, TaskMove[], string | undefined, string | null]>([
    ["done for the day and on it", { doneOn: DAY }, [], "done", null],
    ["done for the day, planned for a later one", { doneOn: DAY, day: LATER }, [], "done", null],
    ["done for the day and unplanned", { doneOn: DAY, day: null }, [], "done", null],
    ["done for the day, then moved", { doneOn: DAY, day: LATER }, [BY_HAND], "done", null],
    ["done for an earlier day", { doneOn: DAY_BEFORE }, [], undefined, null],
    [
      "done for an earlier day, then moved away by hand",
      { doneOn: DAY_BEFORE, day: LATER },
      [BY_HAND],
      undefined,
      null,
    ],
    ["unfinished on the day", {}, [], "open", null],
    ["moved away and put back", {}, [BY_HAND, BACK], "open", null],
    ["carried over", { day: NEXT_DAY }, [CARRIED], "carried_over", NEXT_DAY],
    [
      "carried over and done the next day",
      { day: NEXT_DAY, doneOn: NEXT_DAY },
      [CARRIED],
      "carried_over",
      NEXT_DAY,
    ],
    [
      "carried over and then moved on by hand",
      { day: LATER },
      [CARRIED, { ...BY_HAND, id: 2, fromDay: NEXT_DAY, movedAt: at(11, 9) }],
      "carried_over",
      NEXT_DAY,
    ],
    ["moved by hand to a later day", { day: LATER }, [BY_HAND], "moved_by_hand", LATER],
    [
      "moved by hand to unplanned",
      { day: null },
      [{ ...BY_HAND, toDay: null }],
      "moved_by_hand",
      null,
    ],
    [
      "moved by hand at the first moment of the day",
      { day: LATER },
      [{ ...BY_HAND, movedAt: at(10, 0) }],
      "moved_by_hand",
      LATER,
    ],
    [
      "moved by hand in the last minute before the day",
      { day: LATER },
      [{ ...BY_HAND, movedAt: at(9, 23, 59) }],
      undefined,
      null,
    ],
    [
      "moved away twice at one moment",
      { day: LATER },
      [
        { ...BY_HAND, id: 1, toDay: NEXT_DAY },
        { ...BY_HAND, id: 2 },
      ],
      "moved_by_hand",
      LATER,
    ],
    [
      "moved away twice, the later time with the lower id",
      { day: LATER },
      [
        { ...BY_HAND, id: 1, movedAt: at(10, 11) },
        { ...CARRIED, id: 2, movedAt: at(10, 9) },
      ],
      "moved_by_hand",
      LATER,
    ],
    ["done for a later day and never moved away", { doneOn: NEXT_DAY }, [], undefined, null],
    [
      "only moved to the day and away from another",
      { day: LATER },
      [
        { ...BACK, fromDay: DAY_BEFORE },
        { ...BY_HAND, id: 3, fromDay: NEXT_DAY },
      ],
      undefined,
      null,
    ],
  ])("says how a task stood on the day: %s", (_what, fields, moves, state, toDay) => {
    const task = { ...TASK, ...fields };
    const expected = state ? [{ id: 1, title: TASK.title, deliverable: null, state, toDay }] : [];

    for (const inSomeOrder of [moves, moves.toReversed()]) {
      const content = dailyContent(DAY, [{ task, moves: inSomeOrder }], [], []);
      expect(content.tasks).toEqual(expected);
      expect(content.counts.planned).toBe(expected.length);
    }
  });

  it("counts the tasks by how they stood, and the deliverables finished", () => {
    const found = [
      { task: { ...TASK, id: 1 }, moves: [] },
      { task: { ...TASK, id: 2, doneOn: DAY }, moves: [] },
      { task: { ...TASK, id: 3, doneOn: DAY }, moves: [] },
      { task: { ...TASK, id: 4, doneOn: DAY_BEFORE }, moves: [] },
      ...[5, 6, 7].map((id) => ({ task: { ...TASK, id, day: NEXT_DAY }, moves: [CARRIED] })),
      ...[8, 9, 10, 11].map((id) => ({ task: { ...TASK, id, day: LATER }, moves: [BY_HAND] })),
    ];
    const finished = [
      { id: 1, title: "A 10 km run", dueDate: DAY, goal: { id: 1, title: "Run a marathon" } },
    ];

    expect(dailyContent(DAY, found, [], finished).counts).toEqual({
      planned: 10,
      done: 2,
      carriedOver: 3,
      movedByHand: 4,
      deliverablesFinished: 1,
    });
  });
});

describe("weeklyContent", () => {
  it("gives the planned and done counts of each day and their sums, with 0 for a day with no content, and what slipped", () => {
    const open = { task: TASK, moves: [] };
    const done = { task: { ...TASK, id: 2, doneOn: DAY }, moves: [] };
    const slipped = [
      { id: 1, title: "A 10 km run", dueDateMoved: null, becameOverdueOn: NEXT_DAY },
    ];

    expect(
      weeklyContent(
        [
          { day: DAY_BEFORE, content: undefined },
          { day: DAY, content: dailyContent(DAY, [open, done], [], []) },
          {
            day: NEXT_DAY,
            content: dailyContent(
              NEXT_DAY,
              [{ task: { ...TASK, day: NEXT_DAY, doneOn: NEXT_DAY }, moves: [CARRIED] }],
              [],
              [],
            ),
          },
        ],
        [],
        slipped,
      ),
    ).toEqual({
      counts: { planned: 3, done: 2, deliverablesFinished: 0 },
      days: [
        { day: DAY_BEFORE, planned: 0, done: 0 },
        { day: DAY, planned: 2, done: 1 },
        { day: NEXT_DAY, planned: 1, done: 1 },
      ],
      deliverablesFinished: [],
      deliverablesMovedForward: [],
      deliverablesSlipped: slipped,
    });
  });

  type Titled = { id: number; title: string };
  type State = DailySnapshotContent["tasks"][number]["state"];

  /** A day with a task for each state and deliverable given, and these deliverables finished. */
  function dayWith(
    day: string,
    tasks: [State, Titled | null][],
    finished: Titled[],
  ): { day: string; content: DailySnapshotContent } {
    const goal = { id: 1, title: "Run a marathon" };
    return {
      day,
      content: {
        counts: {
          planned: tasks.length,
          done: tasks.filter(([state]) => state === "done").length,
          carriedOver: tasks.filter(([state]) => state === "carried_over").length,
          movedByHand: tasks.filter(([state]) => state === "moved_by_hand").length,
          deliverablesFinished: finished.length,
        },
        tasks: tasks.map(([state, deliverable], index) => ({
          id: index + 1,
          title: TASK.title,
          deliverable,
          state,
          toDay: null,
        })),
        deliverablesFinished: finished.map((titled) => ({ ...titled, dueDate: LATER, goal })),
      },
    };
  }

  it("lists the deliverables finished for each day, and those moved forward once each as they come up", () => {
    const run = { id: 1, title: "A 10 km run" };
    const shoes = { id: 2, title: "New shoes" };
    const course = { id: 3, title: "Finish the first course" };
    const half = { id: 4, title: "A half marathon" };
    const plan = { id: 5, title: "A training plan" };
    const week = [
      dayWith(
        DAY_BEFORE,
        [
          ["open", half],
          ["done", run],
        ],
        [course, shoes],
      ),
      dayWith(
        DAY,
        [
          ["carried_over", half],
          ["done", null],
          ["done", run],
          ["done", plan],
        ],
        [plan],
      ),
      dayWith(NEXT_DAY, [["moved_by_hand", half]], [course]),
    ];

    const content = weeklyContent(week, [run, shoes, course, half, plan], []);
    expect(content.counts).toEqual({ planned: 7, done: 4, deliverablesFinished: 4 });
    expect(content.deliverablesFinished).toEqual([
      { ...course, finishedOn: DAY_BEFORE },
      { ...shoes, finishedOn: DAY_BEFORE },
      { ...plan, finishedOn: DAY },
      { ...course, finishedOn: NEXT_DAY },
    ]);
    expect(content.deliverablesMovedForward).toEqual([
      { ...run, tasksDone: 2 },
      { ...course, tasksDone: 0 },
      { ...shoes, tasksDone: 0 },
      { ...plan, tasksDone: 1 },
    ]);
  });

  it("gives a deleted deliverable the title of the latest day that names it, done or not", () => {
    const week = [
      dayWith(DAY_BEFORE, [["done", { id: 1, title: "A 10 km run" }]], [{ id: 2, title: "Shoes" }]),
      dayWith(DAY, [["open", { id: 1, title: "A 12 km run" }]], [{ id: 2, title: "New shoes" }]),
    ];

    const content = weeklyContent(week, [], []);
    expect(content.deliverablesFinished).toEqual([
      { id: 2, title: "New shoes", finishedOn: DAY_BEFORE },
      { id: 2, title: "New shoes", finishedOn: DAY },
    ]);
    expect(content.deliverablesMovedForward).toEqual([
      { id: 1, title: "A 12 km run", tasksDone: 1 },
      { id: 2, title: "New shoes", tasksDone: 0 },
    ]);
  });
});

describe("monthlyContent", () => {
  const [MARCH_20, MARCH_25, MARCH_31] = ["2027-03-20", "2027-03-25", "2027-03-31"];
  const [APRIL_1, APRIL_8] = ["2027-04-01", "2027-04-08"];
  const APRIL_1_MIDNIGHT = new Date(2027, 3, 1, 0, 0).toISOString();

  /** The changes that take a due date through these days, each made at the moment beside it. */
  function changes(from: string, ...to: [day: string, at: string][]): DeliverableDateChange[] {
    return to.map(([newDate, changedAt], index) => ({
      id: index + 1,
      deliverableId: 1,
      oldDate: to[index - 1]?.[0] ?? from,
      newDate,
      changedAt,
    }));
  }

  type Due = { dueDate: string; finishedOn: string | null };

  type Moved = { from: string; to: string };

  it.each<[string, Due, DeliverableDateChange[], Due | null, Moved | null]>([
    [
      "finished on the last day",
      { dueDate: MARCH_20, finishedOn: MARCH_31 },
      [],
      { dueDate: MARCH_20, finishedOn: MARCH_31 },
      null,
    ],
    [
      "finished on the day after",
      { dueDate: MARCH_20, finishedOn: APRIL_1 },
      [],
      { dueDate: MARCH_20, finishedOn: null },
      null,
    ],
    [
      "moved out of the month in its last minute",
      { dueDate: APRIL_8, finishedOn: null },
      changes(MARCH_20, [APRIL_8, at(31, 23, 59)]),
      null,
      { from: MARCH_20, to: APRIL_8 },
    ],
    [
      "moved out of the month at the first moment after it",
      { dueDate: APRIL_8, finishedOn: null },
      changes(MARCH_20, [APRIL_8, APRIL_1_MIDNIGHT]),
      { dueDate: MARCH_20, finishedOn: null },
      null,
    ],
    [
      "moved into the month after it",
      { dueDate: MARCH_20, finishedOn: null },
      changes(APRIL_8, [MARCH_20, APRIL_1_MIDNIGHT]),
      null,
      null,
    ],
    [
      "moved within the month after it",
      { dueDate: MARCH_25, finishedOn: null },
      changes(MARCH_20, [MARCH_25, APRIL_1_MIDNIGHT]),
      { dueDate: MARCH_20, finishedOn: null },
      null,
    ],
    [
      "moved in the month and again after it",
      { dueDate: APRIL_8, finishedOn: null },
      changes(MARCH_20, [MARCH_25, at(10, 9)], [APRIL_8, APRIL_1_MIDNIGHT]),
      { dueDate: MARCH_25, finishedOn: null },
      { from: MARCH_20, to: MARCH_25 },
    ],
    [
      "moved earlier, and due after the month both times",
      { dueDate: APRIL_1, finishedOn: null },
      changes(APRIL_8, [APRIL_1, at(10, 9)]),
      null,
      { from: APRIL_8, to: APRIL_1 },
    ],
    [
      "moved in the last minute before the month and at its first moment",
      { dueDate: APRIL_8, finishedOn: null },
      changes(
        MARCH_20,
        [MARCH_25, new Date(2027, 1, 28, 23, 59).toISOString()],
        [APRIL_8, at(1, 0)],
      ),
      null,
      { from: MARCH_25, to: APRIL_8 },
    ],
    [
      "moved twice in the month",
      { dueDate: MARCH_25, finishedOn: null },
      changes(MARCH_20, [APRIL_8, at(10, 9)], [MARCH_25, at(11, 9)]),
      { dueDate: MARCH_25, finishedOn: null },
      { from: MARCH_20, to: MARCH_25 },
    ],
    [
      "moved in the month and put back",
      { dueDate: MARCH_20, finishedOn: null },
      changes(MARCH_20, [APRIL_8, at(10, 9)], [MARCH_20, at(11, 9)]),
      { dueDate: MARCH_20, finishedOn: null },
      null,
    ],
  ])(
    "judges a deliverable as the month's last day ended: %s",
    (_what, now, dateChanges, then, moved) => {
      const run = { id: 1, title: "A 10 km run" };

      expect(
        monthlyContent(
          [{ deliverable: { ...run, ...now }, dateChanges }],
          periodOf("monthly", DAY),
        ),
      ).toEqual({
        counts: { due: then ? 1 : 0, delivered: then?.finishedOn ? 1 : 0 },
        deliverablesDue: then ? [{ ...run, ...then }] : [],
        dueDatesMoved: moved ? [{ ...run, ...moved }] : [],
      });
    },
  );
});
