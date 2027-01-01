import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dayAfter, freezesAt } from "@enzo/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDatabase, type Db, openDatabase } from "../db/open.ts";
import { deliverables, goals, snapshots, taskMoves, tasks } from "../db/schema.ts";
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

/** Every task, task move and snapshot, by id. */
function rows() {
  return {
    tasks: db.select().from(tasks).all(),
    moves: db.select().from(taskMoves).all(),
    snapshots: db.select().from(snapshots).all(),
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

    const empty = {
      counts: { planned: 0, done: 0, carriedOver: 0, movedByHand: 0, deliverablesFinished: 0 },
      tasks: [],
      deliverablesFinished: [],
    };
    expect(rows().snapshots.slice(1)).toEqual([
      expect.objectContaining({ periodStart: "2027-03-11", content: empty }),
      expect.objectContaining({ periodStart: "2027-03-12", content: empty }),
    ]);
  });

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
