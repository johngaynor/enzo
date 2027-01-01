import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDatabase, type Db, openDatabase } from "../db/open.ts";
import { taskMoves, tasks } from "../db/schema.ts";
import { findTask } from "../db/tasks.ts";
import { withHistory } from "../domain/tasks.ts";
import { openTestDatabase } from "../testApp.ts";
import { runCarryOver } from "./carryOver.ts";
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

/** Every task and every task move, by id. */
function rows() {
  return { tasks: db.select().from(tasks).all(), moves: db.select().from(taskMoves).all() };
}

describe("runCarryOver", () => {
  it("moves the unfinished tasks of a day at the midnight that ends it, and no others", () => {
    db.insert(tasks)
      .values([
        { id: 1, title, day: "2027-03-10", position: 2 },
        { id: 2, title, day: "2027-03-10", position: 0 },
        { id: 3, title, day: "2027-03-10", position: 1, doneOn: "2027-03-10" },
        { id: 4, title, position: 0 },
        { id: 5, title, day: "2027-03-11", position: 4 },
        { id: 6, title, day: "2027-03-12", position: 0 },
      ])
      .run();
    const before = rows();

    runCarryOver(db, new Date(2027, 2, 10, 23, 59, 59));
    expect(rows()).toEqual(before);

    const midnight = new Date(2027, 2, 11, 0, 0);
    runCarryOver(db, midnight);

    const [first, second, ...others] = before.tasks;
    const move = {
      fromDay: "2027-03-10",
      toDay: "2027-03-11",
      reason: "carry_over",
      movedAt: midnight.toISOString(),
    };
    expect(rows()).toEqual({
      tasks: [
        { ...first, day: "2027-03-11", position: 6 },
        { ...second, day: "2027-03-11", position: 5 },
        ...others,
      ],
      moves: [
        { ...move, id: 1, taskId: 2 },
        { ...move, id: 2, taskId: 1 },
      ],
    });
  });

  it.each([
    ["later the same day", new Date(2027, 2, 13, 23, 59)],
    ["after the clock went back", new Date(2027, 2, 11, 9, 0)],
  ])("catches up a day at a time, and changes nothing on a second run %s", (_what, secondRun) => {
    db.insert(tasks).values({ title, day: "2027-03-10", position: 0 }).run();
    const now = new Date(2027, 2, 13, 9, 0);

    runCarryOver(db, now);

    const move = { taskId: 1, reason: "carry_over", movedAt: now.toISOString() };
    const after = rows();
    expect(after.moves).toEqual([
      { ...move, id: 1, fromDay: "2027-03-10", toDay: "2027-03-11" },
      { ...move, id: 2, fromDay: "2027-03-11", toDay: "2027-03-12" },
      { ...move, id: 3, fromDay: "2027-03-12", toDay: "2027-03-13" },
    ]);
    const found = findTask(db, 1);
    expect(found && withHistory(found.task, found.moves)).toEqual(
      expect.objectContaining({ day: "2027-03-13", carryOverCount: 3 }),
    );

    runCarryOver(db, secondRun);
    expect(rows()).toEqual(after);
  });

  it("is one of the server's jobs, and runs before the backup", async () => {
    const backupDir = mkdtempSync(join(tmpdir(), "enzo-carry-over-"));
    db.insert(tasks).values({ title, day: "2027-03-10", position: 0 }).run();
    const log = { error: vi.fn() };

    await runJobs(createJobs({ backupDir }), db, new Date(2027, 2, 11, 3, 0), log);

    expect(log.error).not.toHaveBeenCalled();
    const copy = openDatabase(join(backupDir, "enzo-2027-03-11.db"));
    expect(copy.select().from(tasks).all()).toEqual([
      expect.objectContaining({ day: "2027-03-11" }),
    ]);
    closeDatabase(copy);
  });
});
