import type { RecordedRow } from "@enzo/shared";
import { describe, expect, it } from "vitest";
import {
  addDeliverable,
  deleteDeliverable,
  findDeliverable,
  updateDeliverable,
} from "../db/deliverables.ts";
import { readEveryTable } from "../db/export.ts";
import { addGoal, addGoalDateChange, deleteGoal } from "../db/goals.ts";
import { type Db, inTransaction, type Queryable } from "../db/open.ts";
import { addTask, deleteTask, updateTask } from "../db/tasks.ts";
import { seed } from "../seed/seed.ts";
import { openTestDatabase, TEST_NOW } from "../testApp.ts";
import { editDeliverable } from "./deliverables.ts";
import { editGoal } from "./goals.ts";
import { recordWrite, undoWrite } from "./recordWrite.ts";

const TODAY = "2027-03-10";

/** Finds something that the test can't go on without. */
function found<T>(thing: T | undefined): T {
  if (thing === undefined) {
    throw new Error("The made-up data has no such row");
  }
  return thing;
}

const undo = (db: Db, rows: RecordedRow[]) =>
  inTransaction(db, (tx) => undoWrite(tx, rows, { writtenAt: TEST_NOW, now: TEST_NOW }));

describe("undoing a recorded write", () => {
  it.each<{ write: string; touches: string[]; run: (tx: Queryable) => void }>([
    {
      write: "deletes a goal with all that is under it",
      touches: ["deliverableDateChanges", "deliverables", "goalDateChanges", "goals", "tasks"],
      run: (tx) => {
        const { goals } = readEveryTable(tx);
        deleteGoal(tx, found(goals.find(({ title }) => title === "Run a half marathon")).id);
      },
    },
    {
      write: "deletes a task with its moves",
      touches: ["taskMoves", "tasks"],
      run: (tx) => {
        deleteTask(tx, found(readEveryTable(tx).taskMoves[0]).taskId);
      },
    },
    {
      write: "edits a target date that was changed before",
      touches: ["goalDateChanges", "goals"],
      run: (tx) => {
        const { goalId } = found(readEveryTable(tx).goalDateChanges[0]);
        editGoal(tx, goalId, { targetDate: "2028-01-01" }, TEST_NOW);
      },
    },
    {
      write: "moves what is there under things that it adds",
      touches: ["deliverables", "goals", "tasks"],
      run: (tx) => {
        const { deliverables, tasks } = readEveryTable(tx);
        const goalId = addGoal(tx, { title: "Learn to sail", targetDate: "2027-08-01" }).id;
        updateDeliverable(tx, found(deliverables[0]).id, { goalId });
        const dates = { startDate: TODAY, dueDate: TODAY };
        const added = addDeliverable(tx, { title: "Join a club", goalId, ...dates });
        updateTask(tx, found(tasks[0]).id, { deliverableId: added.id });
      },
    },
  ])("puts back every row and id when it $write", ({ touches, run }) => {
    const db = openTestDatabase();
    seed(db, TEST_NOW);
    const before = readEveryTable(db);
    const rows = inTransaction(db, (tx) => recordWrite(tx, () => run(tx)));

    expect([...new Set(rows.map(({ table }) => table))].sort()).toEqual(touches);
    expect(readEveryTable(db)).not.toEqual(before);

    undo(db, rows);
    expect(readEveryTable(db)).toEqual(before);
  });

  /** A goal and a deliverable, and a task under it. Each has the id 1. */
  function smallDatabase(): Db {
    const db = openTestDatabase();
    addGoal(db, { title: "Run a half marathon", targetDate: "2027-06-01" });
    const dates = { startDate: "2027-03-01", dueDate: "2027-04-15" };
    addDeliverable(db, { title: "Run 10 km", goalId: 1, ...dates });
    addTask(db, { title: "Book the physio", day: TODAY, deliverableId: 1 });
    return db;
  }
  const dates = { startDate: TODAY, dueDate: TODAY };

  it.each<{
    after: string;
    write: (tx: Queryable) => unknown;
    later: (db: Db) => unknown;
    says: string;
  }>([
    {
      after: "a deliverable was added under a new goal",
      write: (tx) => addGoal(tx, { title: "Learn to sail", targetDate: "2027-08-01" }),
      later: (db) => addDeliverable(db, { title: "Join a club", goalId: 2, ...dates }),
      says: 'the goal "Learn to sail" has something new under it.',
    },
    {
      after: "a task was put under a new deliverable",
      write: (tx) => addDeliverable(tx, { title: "Join a club", goalId: 1, ...dates }),
      later: (db) => updateTask(db, 1, { deliverableId: 2 }),
      says: 'the deliverable "Join a club" has something new under it.',
    },
    {
      after: "a new goal's target date went to another day and back",
      write: (tx) => addGoal(tx, { title: "Learn to sail", targetDate: "2027-08-01" }),
      later: (db) =>
        addGoalDateChange(db, 2, {
          oldDate: "2027-08-02",
          newDate: "2027-08-01",
          changedAt: TEST_NOW.toISOString(),
        }),
      says: 'the goal "Learn to sail" has changed since.',
    },
    {
      after: "a moved target date went to another day and back",
      write: (tx) => editGoal(tx, 1, { targetDate: "2027-07-01" }, TEST_NOW),
      later: (db) => {
        editGoal(db, 1, { targetDate: "2027-08-01" }, TEST_NOW);
        editGoal(db, 1, { targetDate: "2027-07-01" }, TEST_NOW);
      },
      says: 'the goal "Run a half marathon" has changed since.',
    },
    {
      after: "a moved due date went to another day and back",
      write: (tx) => editDeliverable(tx, 1, { dueDate: "2027-04-30" }, TEST_NOW),
      later: (db) => {
        editDeliverable(db, 1, { dueDate: "2027-05-15" }, TEST_NOW);
        editDeliverable(db, 1, { dueDate: "2027-04-30" }, TEST_NOW);
      },
      says: 'the deliverable "Run 10 km" has changed since.',
    },
    {
      after: "the deliverable of a deleted task was deleted",
      write: (tx) => deleteTask(tx, 1),
      later: (db) => deleteDeliverable(db, 1),
      says: 'the deliverable that the task "Book the physio" was under is gone.',
    },
    {
      after: "the goal of a deleted deliverable was deleted",
      write: (tx) => {
        // It has no task, which would lose it and so be recorded too.
        deleteTask(tx, 1);
        deleteDeliverable(tx, 1);
      },
      later: (db) => deleteGoal(db, 1),
      says: 'the goal that the deliverable "Run 10 km" was under is gone.',
    },
    {
      after: "a deleted deliverable was there again",
      write: (tx) => deleteDeliverable(tx, 1),
      later: (db) =>
        db.$client.exec(
          "insert into deliverables (id, goal_id, title, start_date, due_date) values (1, 1, 'Run 10 km', '2027-03-01', '2027-04-15')",
        ),
      says: 'the deliverable "Run 10 km" has changed since.',
    },
  ])("is refused and writes nothing once $after", ({ write, later, says }) => {
    const db = smallDatabase();
    const rows = inTransaction(db, (tx) => recordWrite(tx, () => write(tx)));
    later(db);
    const before = readEveryTable(db);

    expect(() => undo(db, rows)).toThrow(
      expect.objectContaining({ statusCode: 409, message: `Can't undo: ${says}` }),
    );
    expect(readEveryTable(db)).toEqual(before);
  });

  it("goes by the columns that the record has, so that one added later doesn't block it", () => {
    const db = smallDatabase();
    const recorded = inTransaction(db, (tx) =>
      recordWrite(tx, () => updateDeliverable(tx, 1, { title: "Run 12 km" })),
    );
    // As a record from before `notes` was added would be.
    const rows = recorded.map((row) => {
      const { notes: _before, ...before } = row.before ?? {};
      const { notes: _after, ...after } = row.after ?? {};
      return { ...row, before, after };
    });
    updateDeliverable(db, 1, { notes: "Keep the pace easy." });
    undo(db, rows);

    expect(findDeliverable(db, 1)?.deliverable).toMatchObject({
      title: "Run 10 km",
      notes: "Keep the pace easy.",
    });
  });
});
