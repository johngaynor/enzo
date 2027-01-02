import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dayAfter, daysIn, freezesAt, periodFreezesAt, periodOf } from "@enzo/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDatabase, type Db, openDatabase } from "../db/open.ts";
import {
  deliverables,
  goals,
  hoursTargets,
  snapshots,
  stressRatingContributors,
  stressRatings,
  taskMoves,
  tasks,
  workSessions,
  workSnapshots,
} from "../db/schema.ts";
import { openTestDatabase } from "../testApp.ts";
import { runCatchUp } from "./catchUp.ts";
import { createJobs } from "./index.ts";
import { runJobs } from "./scheduler.ts";

const title = "Run 5 km";

let db: Db;

beforeEach(() => {
  db = openTestDatabase();
});

afterEach(() => {
  closeDatabase(db);
});

// Three of the contributors that every new database starts with.
const WORK = { id: 1, name: "Work" };
const TRAINING = { id: 2, name: "Training" };
const SLEEP = { id: 3, name: "Sleep" };

/** Names contributors on the first two ratings: two on the first, and one on the second. */
function nameContributors() {
  db.insert(stressRatingContributors)
    .values([
      { ratingId: 1, contributorId: WORK.id, side: "adding" },
      { ratingId: 1, contributorId: SLEEP.id, side: "relieving" },
      { ratingId: 2, contributorId: TRAINING.id, side: "relieving" },
    ])
    .run();
}

/** Every task, task move, snapshot and work part of a snapshot, by id. */
function rows() {
  return {
    tasks: db.select().from(tasks).all(),
    moves: db.select().from(taskMoves).all(),
    snapshots: db.select().from(snapshots).all(),
    workSnapshots: db.select().from(workSnapshots).all(),
  };
}

/** The daily row of a day whose one task was left unfinished. */
function carriedOverRow(id: number, day: string) {
  return {
    id,
    kind: "daily",
    periodStart: day,
    frozenAt: freezesAt(day).toISOString(),
    content: {
      counts: { planned: 1, done: 0, carriedOver: 1, movedByHand: 0, deliverablesFinished: 0 },
      tasks: [{ id: 1, title, deliverable: null, state: "carried_over", toDay: dayAfter(day) }],
      deliverablesFinished: [],
    },
  };
}

const THREE_ROWS = ["2027-03-10", "2027-03-11", "2027-03-12"].map((day, index) =>
  carriedOverRow(index + 1, day),
);

/** The weekly row of a week whose one task was left unfinished from a day on. */
function weekRow(id: number, monday: string, from = monday) {
  const week = periodOf("weekly", monday);
  const days = daysIn(week).map((day) => ({ day, planned: day < from ? 0 : 1, done: 0 }));
  return {
    id,
    kind: "weekly",
    periodStart: monday,
    frozenAt: periodFreezesAt(week).toISOString(),
    content: {
      counts: {
        planned: days.filter(({ planned }) => planned === 1).length,
        done: 0,
        deliverablesFinished: 0,
      },
      days,
      deliverablesFinished: [],
      deliverablesMovedForward: [],
      deliverablesSlipped: [],
    },
  };
}

/** Every row by noon on March 29, for a task left unfinished from March 10, each week after its days. */
const THREE_WEEKS = [
  ...["2027-03-10", "2027-03-11", "2027-03-12", "2027-03-13", "2027-03-14"].map((day, index) =>
    carriedOverRow(index + 1, day),
  ),
  weekRow(6, "2027-03-08", "2027-03-10"),
  ...daysIn(periodOf("weekly", "2027-03-15")).map((day, index) => carriedOverRow(index + 7, day)),
  weekRow(14, "2027-03-15"),
  ...daysIn(periodOf("weekly", "2027-03-22")).map((day, index) => carriedOverRow(index + 15, day)),
  weekRow(22, "2027-03-22"),
];

/** What the monthly snapshot of a month with nothing due and no goals shows. */
const EMPTY_MONTH = {
  counts: { due: 0, delivered: 0 },
  deliverablesDue: [],
  dueDatesMoved: [],
  goals: [],
};

/** Every row by noon on March 3, for a task left unfinished from February 26. February ends on a Sunday. */
const END_OF_FEBRUARY = [
  ...["2027-02-26", "2027-02-27", "2027-02-28"].map((day, index) => carriedOverRow(index + 1, day)),
  weekRow(4, "2027-02-22", "2027-02-26"),
  {
    id: 5,
    kind: "monthly",
    periodStart: "2027-02-01",
    frozenAt: new Date(2027, 2, 1, 12, 0).toISOString(),
    content: EMPTY_MONTH,
  },
  carriedOverRow(6, "2027-03-01"),
  carriedOverRow(7, "2027-03-02"),
];

/**
 * Every row by noon on January 3, 2029, for a task left unfinished from December 30. The
 * week, the month and the quarter all end on December 31, 2028, a Sunday.
 */
const END_OF_2028 = [
  carriedOverRow(1, "2028-12-30"),
  carriedOverRow(2, "2028-12-31"),
  weekRow(3, "2028-12-25", "2028-12-30"),
  {
    id: 4,
    kind: "monthly",
    periodStart: "2028-12-01",
    frozenAt: new Date(2029, 0, 1, 12, 0).toISOString(),
    content: EMPTY_MONTH,
  },
  {
    id: 5,
    kind: "quarterly",
    periodStart: "2028-10-01",
    frozenAt: new Date(2029, 0, 1, 12, 0).toISOString(),
    content: {
      counts: { achieved: 0, missed: 0, dropped: 0, active: 0, changed: 0 },
      goals: [],
    },
  },
  carriedOverRow(6, "2029-01-01"),
  carriedOverRow(7, "2029-01-02"),
];

/** What the daily snapshot of a day with nothing on it shows. */
const EMPTY_DAY = {
  counts: { planned: 0, done: 0, carriedOver: 0, movedByHand: 0, deliverablesFinished: 0 },
  tasks: [],
  deliverablesFinished: [],
};

describe("runCatchUp", () => {
  it.each([
    ["later the same day", new Date(2027, 2, 13, 23, 59)],
    ["after the clock went back", new Date(2027, 2, 11, 9, 0)],
  ])("saves three missed days in order, and nothing on a second run %s", (_what, secondRun) => {
    db.insert(tasks).values({ title, day: "2027-03-10", position: 0 }).run();

    runCatchUp(db, new Date(2027, 2, 13, 12, 0));

    const after = rows();
    expect(after.snapshots).toEqual(THREE_ROWS);
    expect(after.tasks).toEqual([expect.objectContaining({ day: "2027-03-13" })]);

    runCatchUp(db, secondRun);
    expect(rows()).toEqual(after);
  });

  it("carries a day over and saves it before it goes on to the next day", () => {
    db.insert(tasks).values({ title, day: "2027-03-10", position: 0 }).run();
    db.$client.exec(`
      create trigger made_up_failure before insert on snapshots
      when new.period_start = '2027-03-11'
      begin select raise(abort, 'made-up failure'); end
    `);
    const now = new Date(2027, 2, 13, 12, 0);

    expect(() => runCatchUp(db, now)).toThrow();
    expect(rows().snapshots).toEqual(THREE_ROWS.slice(0, 1));
    expect(rows().tasks).toEqual([expect.objectContaining({ day: "2027-03-12" })]);

    db.$client.exec("drop trigger made_up_failure");
    runCatchUp(db, now);
    expect(rows().snapshots.map(({ periodStart, content }) => ({ periodStart, content }))).toEqual(
      THREE_ROWS.map(({ periodStart, content }) => ({ periodStart, content })),
    );
    expect(rows().tasks).toEqual([expect.objectContaining({ day: "2027-03-13" })]);
  });

  it("saves a day with nothing on it too", () => {
    db.insert(tasks).values({ title, day: "2027-03-10", position: 0, doneOn: "2027-03-10" }).run();

    runCatchUp(db, new Date(2027, 2, 13, 12, 0));

    expect(rows().snapshots.slice(1)).toEqual([
      expect.objectContaining({ periodStart: "2027-03-11", content: EMPTY_DAY }),
      expect.objectContaining({ periodStart: "2027-03-12", content: EMPTY_DAY }),
    ]);
  });

  it.each([
    ["later the same day", new Date(2027, 2, 29, 23, 59)],
    ["after the clock went back", new Date(2027, 2, 16, 9, 0)],
  ])(
    "saves each missed week once its Sunday is saved, with its work, and nothing on a second run %s",
    (_what, secondRun) => {
      const at = (date: number, hour: number) => new Date(2027, 2, date, hour, 0).toISOString();
      db.insert(tasks).values({ title, day: "2027-03-10", position: 0 }).run();
      db.insert(workSessions)
        .values([
          { startedAt: at(10, 9), endedAt: at(10, 12) },
          { startedAt: at(16, 9), endedAt: at(16, 11) },
          { startedAt: at(22, 9), endedAt: at(22, 10) },
        ])
        .run();
      db.insert(hoursTargets)
        .values([
          { hoursPerWeek: 40, appliesFrom: "2027-03-08" },
          { hoursPerWeek: 32, appliesFrom: "2027-03-15" },
          { hoursPerWeek: null, appliesFrom: "2027-03-22" },
        ])
        .run();
      db.insert(stressRatings)
        .values([
          { level: 4, ratedAt: at(10, 12), note: "Two deadlines" },
          { level: 2, ratedAt: at(22, 10), note: null },
        ])
        .run();
      nameContributors();

      runCatchUp(db, new Date(2027, 2, 29, 12, 0));

      const after = rows();
      expect(after.snapshots).toEqual(THREE_WEEKS);
      /** The work row of a week with work on one day only. */
      const workRow = (
        id: number,
        workedOn: string,
        hours: number,
        hoursTarget: number | null,
        ratings: object[],
      ) => {
        const week = periodOf("weekly", workedOn);
        const workedMs = hours * 3_600_000;
        return {
          id,
          kind: "weekly",
          periodStart: week.firstDay,
          frozenAt: periodFreezesAt(week).toISOString(),
          content: {
            days: daysIn(week).map((day) => ({ day, workedMs: day === workedOn ? workedMs : 0 })),
            workedMs,
            hoursTarget,
            ratings,
          },
        };
      };
      expect(after.workSnapshots).toEqual([
        workRow(1, "2027-03-10", 3, 40, [
          { level: 4, ratedAt: at(10, 12), adding: [WORK], relieving: [SLEEP] },
        ]),
        workRow(2, "2027-03-16", 2, 32, []),
        workRow(3, "2027-03-22", 1, null, [
          { level: 2, ratedAt: at(22, 10), adding: [], relieving: [TRAINING] },
        ]),
      ]);

      runCatchUp(db, secondRun);
      expect(rows()).toEqual(after);
    },
  );

  it.each([
    ["later the same day", new Date(2027, 4, 1, 23, 59)],
    ["after the clock went back", new Date(2027, 2, 16, 9, 0)],
  ])(
    "saves each missed month once its last day is saved, as it ended, and nothing on a second run %s",
    (_what, secondRun) => {
      const marathon = { id: 1, title: "Run a marathon", targetDate: "2027-03-20" };
      const run = { id: 1, title: "A 10 km run", dueDate: "2027-03-10" };
      db.insert(goals).values(marathon).run();
      db.insert(deliverables)
        .values({ ...run, goalId: 1, startDate: "2027-02-10" })
        .run();
      db.insert(tasks).values({ title, day: "2027-02-26", position: 0 }).run();
      const at = (day: string, hour: number) => new Date(`${day}T${hour}:00:00`).toISOString();
      db.insert(workSessions)
        .values([
          { startedAt: at("2027-02-10", 10), endedAt: at("2027-02-10", 13) },
          { startedAt: at("2027-03-31", 10), endedAt: at("2027-03-31", 12) },
          { startedAt: at("2027-04-01", 10), endedAt: at("2027-04-01", 11) },
        ])
        .run();
      db.insert(hoursTargets)
        .values([
          { hoursPerWeek: 40, appliesFrom: "2027-02-08" },
          { hoursPerWeek: 32, appliesFrom: "2027-03-29" },
          { hoursPerWeek: null, appliesFrom: "2027-04-12" },
        ])
        .run();
      db.insert(stressRatings)
        .values([
          { level: 4, ratedAt: at("2027-02-10", 13), note: "Two deadlines" },
          { level: 2, ratedAt: at("2027-04-01", 11), note: null },
        ])
        .run();
      nameContributors();

      runCatchUp(db, new Date(2027, 4, 1, 12, 0));

      const after = rows();
      const order = after.snapshots.map(({ kind, periodStart }) => `${kind} ${periodStart}`);
      /** The rows from that of a day to the first that is saved after its month. */
      const from = (day: string, count: number) => {
        const start = order.indexOf(`daily ${day}`);
        return order.slice(start, start + count);
      };
      expect(from("2027-02-28", 4)).toEqual([
        "daily 2027-02-28",
        "weekly 2027-02-22",
        "monthly 2027-02-01",
        "daily 2027-03-01",
      ]);
      expect(from("2027-03-31", 4)).toEqual([
        "daily 2027-03-31",
        "monthly 2027-03-01",
        "quarterly 2027-01-01",
        "daily 2027-04-01",
      ]);
      expect(order.slice(-2)).toEqual(["daily 2027-04-30", "monthly 2027-04-01"]);

      const progress = { finished: 0, total: 1 };
      expect(after.snapshots.filter(({ kind }) => kind === "monthly")).toEqual([
        expect.objectContaining({
          periodStart: "2027-02-01",
          frozenAt: new Date(2027, 2, 1, 12, 0).toISOString(),
          content: {
            ...EMPTY_MONTH,
            goals: [{ ...marathon, status: "active", progress, pace: "on_pace" }],
          },
        }),
        expect.objectContaining({
          periodStart: "2027-03-01",
          frozenAt: new Date(2027, 3, 1, 12, 0).toISOString(),
          content: {
            counts: { due: 1, delivered: 0 },
            deliverablesDue: [{ ...run, finishedOn: null }],
            dueDatesMoved: [],
            goals: [{ ...marathon, status: "missed", progress, pace: "off_pace" }],
          },
        }),
        expect.objectContaining({
          periodStart: "2027-04-01",
          frozenAt: new Date(2027, 4, 1, 12, 0).toISOString(),
          content: EMPTY_MONTH,
        }),
      ]);

      /** The work row of a month with work on one day only, and a target for each of its weeks. */
      const workRow = (
        workedOn: string,
        hours: number,
        targets: [monday: string, hoursPerWeek: number | null][],
        ratings: object[],
      ) => {
        const month = periodOf("monthly", workedOn);
        const workedMs = hours * 3_600_000;
        return {
          id: expect.any(Number),
          kind: "monthly",
          periodStart: month.firstDay,
          frozenAt: periodFreezesAt(month).toISOString(),
          content: {
            days: daysIn(month).map((day) => ({ day, workedMs: day === workedOn ? workedMs : 0 })),
            workedMs,
            hoursTargets: targets.map(([firstDay, hoursPerWeek]) => ({ firstDay, hoursPerWeek })),
            ratings,
          },
        };
      };
      expect(after.workSnapshots.filter(({ kind }) => kind === "monthly")).toEqual([
        workRow(
          "2027-02-10",
          3,
          [
            ["2027-02-01", null],
            ["2027-02-08", 40],
            ["2027-02-15", 40],
            ["2027-02-22", 40],
          ],
          [{ level: 4, ratedAt: at("2027-02-10", 13), adding: [WORK], relieving: [SLEEP] }],
        ),
        workRow(
          "2027-03-31",
          2,
          [
            ["2027-03-01", 40],
            ["2027-03-08", 40],
            ["2027-03-15", 40],
            ["2027-03-22", 40],
            ["2027-03-29", 32],
          ],
          [],
        ),
        workRow(
          "2027-04-01",
          1,
          [
            ["2027-03-29", 32],
            ["2027-04-05", 32],
            ["2027-04-12", null],
            ["2027-04-19", null],
            ["2027-04-26", null],
          ],
          [{ level: 2, ratedAt: at("2027-04-01", 11), adding: [], relieving: [TRAINING] }],
        ),
      ]);

      runCatchUp(db, secondRun);
      expect(rows()).toEqual(after);
    },
  );

  it.each([
    ["later the same day", new Date(2029, 3, 1, 23, 59)],
    ["after the clock went back", new Date(2028, 11, 31, 9, 0)],
  ])(
    "saves each missed quarter after the day, week and month that end with it, as it ended, and nothing on a second run %s",
    (_what, secondRun) => {
      const swim = { id: 1, title: "Swim 1 km", targetDate: "2029-01-20" };
      const marathon = { id: 2, title: "Run a marathon", targetDate: "2029-06-01" };
      db.insert(goals)
        .values([swim, { ...marathon, achievedOn: "2029-02-10" }])
        .run();
      db.insert(deliverables)
        .values({
          goalId: 2,
          title: "A 10 km run",
          startDate: "2028-12-01",
          dueDate: "2029-03-01",
          finishedOn: "2029-02-10",
        })
        .run();
      db.insert(tasks).values({ title, day: "2028-12-30", position: 0 }).run();

      runCatchUp(db, new Date(2029, 3, 1, 12, 0));

      const after = rows();
      const order = after.snapshots.map(({ kind, periodStart }) => `${kind} ${periodStart}`);
      expect(order.slice(0, 6)).toEqual([
        "daily 2028-12-30",
        "daily 2028-12-31",
        "weekly 2028-12-25",
        "monthly 2028-12-01",
        "quarterly 2028-10-01",
        "daily 2029-01-01",
      ]);
      expect(order.slice(-3)).toEqual([
        "daily 2029-03-31",
        "monthly 2029-03-01",
        "quarterly 2029-01-01",
      ]);

      const none = { finished: 0, total: 0 };
      const unfinished = { finished: 0, total: 1 };
      const active = { status: "active", endedOn: null, targetDateChanged: null };
      expect(after.snapshots.filter(({ kind }) => kind === "quarterly")).toEqual([
        expect.objectContaining({
          periodStart: "2028-10-01",
          frozenAt: new Date(2029, 0, 1, 12, 0).toISOString(),
          content: {
            counts: { achieved: 0, missed: 0, dropped: 0, active: 2, changed: 0 },
            goals: [
              { ...swim, ...active, progressAtStart: none, progressAtEnd: none },
              { ...marathon, ...active, progressAtStart: unfinished, progressAtEnd: unfinished },
            ],
          },
        }),
        expect.objectContaining({
          periodStart: "2029-01-01",
          frozenAt: new Date(2029, 3, 1, 12, 0).toISOString(),
          content: {
            counts: { achieved: 1, missed: 1, dropped: 0, active: 0, changed: 0 },
            goals: [
              {
                ...swim,
                status: "missed",
                endedOn: "2029-01-20",
                targetDateChanged: null,
                progressAtStart: none,
                progressAtEnd: none,
              },
              {
                ...marathon,
                status: "achieved",
                endedOn: "2029-02-10",
                targetDateChanged: null,
                progressAtStart: unfinished,
                progressAtEnd: { finished: 1, total: 1 },
              },
            ],
          },
        }),
      ]);

      runCatchUp(db, secondRun);
      expect(rows()).toEqual(after);
    },
  );

  it.each([
    {
      kind: "weekly",
      table: "snapshots",
      from: "2027-03-10",
      now: new Date(2027, 2, 29, 12, 0),
      all: THREE_WEEKS,
      savedBefore: 5,
      nextDay: "2027-03-15",
    },
    {
      // The plans part is undone with the work part that fails.
      kind: "weekly",
      table: "work_snapshots",
      from: "2027-03-10",
      now: new Date(2027, 2, 29, 12, 0),
      all: THREE_WEEKS,
      savedBefore: 5,
      nextDay: "2027-03-15",
    },
    {
      kind: "monthly",
      table: "snapshots",
      from: "2027-02-26",
      now: new Date(2027, 2, 3, 12, 0),
      all: END_OF_FEBRUARY,
      savedBefore: 4,
      nextDay: "2027-03-01",
    },
    {
      kind: "monthly",
      table: "work_snapshots",
      from: "2027-02-26",
      now: new Date(2027, 2, 3, 12, 0),
      all: END_OF_FEBRUARY,
      savedBefore: 4,
      nextDay: "2027-03-01",
    },
    {
      kind: "quarterly",
      table: "snapshots",
      from: "2028-12-30",
      now: new Date(2029, 0, 3, 12, 0),
      all: END_OF_2028,
      savedBefore: 4,
      nextDay: "2029-01-01",
    },
  ])(
    "saves a $kind snapshot, all of it or none, before it carries over or saves the next day: $table fails",
    ({ kind, table, from, now, all, savedBefore, nextDay }) => {
      /** The kind and first day of each week and month that is saved, by its plans and by its work. */
      const savedPeriods = () => {
        const { snapshots: plans, workSnapshots: work } = rows();
        const nameOf = (row: { kind: string; periodStart: string }) =>
          `${row.kind} ${row.periodStart}`;
        return {
          plans: plans.filter((row) => ["weekly", "monthly"].includes(row.kind)).map(nameOf),
          work: work.map(nameOf),
        };
      };
      db.insert(tasks).values({ title, day: from, position: 0 }).run();
      db.$client.exec(`
        create trigger made_up_failure before insert on ${table}
        when new.kind = '${kind}'
        begin select raise(abort, 'made-up failure'); end
      `);

      expect(() => runCatchUp(db, now)).toThrow();
      expect(rows().snapshots).toEqual(all.slice(0, savedBefore));
      expect(savedPeriods().work).toEqual(savedPeriods().plans);
      expect(rows().tasks).toEqual([expect.objectContaining({ day: nextDay })]);

      db.$client.exec("drop trigger made_up_failure");
      runCatchUp(db, now);
      expect(rows().snapshots.map(({ id: _id, ...row }) => row)).toEqual(
        all.map(({ id: _id, ...row }) => row),
      );
      expect(savedPeriods().work).toEqual(savedPeriods().plans);
    },
  );

  it.each([
    {
      what: "week",
      firstDay: "2027-03-05",
      lastDay: "2027-03-14",
      onRecord: "2027-02-24",
      now: new Date(2027, 2, 16, 9, 0),
      added: ["weekly 2027-03-01", "weekly 2027-03-08"],
    },
    {
      what: "month",
      firstDay: "2027-01-20",
      lastDay: "2027-03-02",
      onRecord: "2026-12-30",
      now: new Date(2027, 2, 3, 9, 0),
      added: [
        "weekly 2027-01-18",
        "weekly 2027-01-25",
        "weekly 2027-02-01",
        "weekly 2027-02-08",
        "weekly 2027-02-15",
        "weekly 2027-02-22",
        "monthly 2027-01-01",
        "monthly 2027-02-01",
      ],
    },
    {
      what: "quarter",
      firstDay: "2026-12-30",
      lastDay: "2027-01-01",
      onRecord: "2026-09-30",
      now: new Date(2027, 0, 2, 9, 0),
      added: ["monthly 2026-12-01", "quarterly 2026-10-01"],
    },
  ])(
    "starts at the $what of the earliest saved day when no $what is saved",
    ({ firstDay, lastDay, onRecord, now, added }) => {
      const saved = daysIn({ ...periodOf("monthly", firstDay), firstDay, lastDay }).map(
        (periodStart) => ({
          kind: "daily" as const,
          periodStart,
          frozenAt: freezesAt(periodStart).toISOString(),
          content: EMPTY_DAY,
        }),
      );
      db.insert(snapshots).values(saved).run();
      // A day on record that is earlier than any that was saved.
      db.insert(tasks).values({ title, day: onRecord, position: 0, doneOn: onRecord }).run();

      runCatchUp(db, now);

      const rest = rows().snapshots.slice(saved.length);
      expect(rest.map(({ kind, periodStart }) => `${kind} ${periodStart}`)).toEqual(added);
    },
  );

  it("leaves the days that are saved as they are when a task is still on one", () => {
    db.insert(tasks).values({ title, day: "2027-03-10", position: 0 }).run();
    const saved = ["2027-03-10", "2027-03-11", "2027-03-12"].map((periodStart) => ({
      kind: "daily" as const,
      periodStart,
      frozenAt: freezesAt(periodStart).toISOString(),
      content: "made up",
    }));
    db.insert(snapshots).values(saved).run();
    const before = rows();

    runCatchUp(db, new Date(2027, 2, 13, 9, 0));

    expect(rows().snapshots).toEqual(before.snapshots);
    expect(rows().tasks).toEqual([expect.objectContaining({ day: "2027-03-13" })]);
  });

  const DONE_ON_11 = { title, day: "2027-03-11", position: 0, doneOn: "2027-03-11" };
  const ON_20 = { title, day: "2027-03-20", position: 0 };

  it.each<
    [string, (typeof tasks.$inferInsert)[], string | undefined, string | undefined, string[]]
  >([
    [
      "the day of a task",
      [DONE_ON_11, { ...DONE_ON_11, day: "2027-03-10" }],
      undefined,
      undefined,
      ["2027-03-10", "2027-03-11"],
    ],
    [
      "the day a task was done",
      [DONE_ON_11, { ...ON_20, doneOn: "2027-03-10" }],
      undefined,
      undefined,
      ["2027-03-10", "2027-03-11"],
    ],
    [
      "a day a task was moved from",
      [DONE_ON_11, ON_20],
      "2027-03-10",
      undefined,
      ["2027-03-10", "2027-03-11"],
    ],
    [
      "the day a deliverable was finished",
      [DONE_ON_11],
      undefined,
      "2027-03-10",
      ["2027-03-10", "2027-03-11"],
    ],
    ["nothing", [{ title, position: 0 }], undefined, undefined, []],
  ])("starts at the earliest day on record: %s", (_what, saved, movedFrom, finishedOn, days) => {
    db.insert(goals).values({ title: "Run a marathon", targetDate: "2027-03-05" }).run();
    db.insert(deliverables)
      .values({
        goalId: 1,
        title: "A 10 km run",
        startDate: "2027-03-01",
        dueDate: "2027-03-04",
        finishedOn,
      })
      .run();
    db.insert(tasks).values(saved).run();
    if (movedFrom) {
      db.insert(taskMoves)
        .values({
          taskId: 2,
          fromDay: movedFrom,
          toDay: "2027-03-20",
          reason: "by_hand",
          movedAt: new Date(2027, 2, 10, 9, 0).toISOString(),
        })
        .run();
    }

    runCatchUp(db, new Date(2027, 2, 12, 12, 0));

    expect(rows().snapshots.map(({ periodStart }) => periodStart)).toEqual(days);
  });

  it("is one of the server's jobs, and runs before the backup", async () => {
    const backupDir = mkdtempSync(join(tmpdir(), "enzo-catch-up-"));
    db.insert(tasks).values({ title, day: "2027-03-10", position: 0 }).run();
    const log = { error: vi.fn() };

    await runJobs(createJobs({ backupDir }), db, new Date(2027, 2, 11, 12, 0), log);

    expect(log.error).not.toHaveBeenCalled();
    const copy = openDatabase(join(backupDir, "enzo-2027-03-11.db"));
    expect(copy.select().from(tasks).all()).toEqual([
      expect.objectContaining({ day: "2027-03-11" }),
    ]);
    expect(copy.select().from(snapshots).all()).toEqual([carriedOverRow(1, "2027-03-10")]);
    closeDatabase(copy);
  });
});
