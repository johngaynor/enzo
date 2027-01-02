import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { openTestDatabase } from "../testApp.ts";
import { runMigrations, withForeignKeysOff } from "./migrate.ts";
import { closeDatabase, type Db, openDatabase } from "./open.ts";

/** A made-up goal with two tasks that are deleted if the goal is. */
function addGoalWithTasks(db: Db): void {
  db.$client.exec(`
    create table made_up_goal (id integer primary key, title text not null);
    create table made_up_task (
      id integer primary key,
      goal_id integer not null references made_up_goal(id) on delete cascade
    );
    insert into made_up_goal (id, title) values (1, 'Run a marathon');
    insert into made_up_task (id, goal_id) values (1, 1), (2, 1);
  `);
}

/** What drizzle-kit writes to change a column: copy the table, drop the old one, rename. */
const REBUILD_GOAL = `
  create table __new_made_up_goal (id integer primary key, title text);
  insert into __new_made_up_goal select id, title from made_up_goal;
  drop table made_up_goal;
  alter table __new_made_up_goal rename to made_up_goal;
`;

function countTasks(db: Db): number {
  return (db.$client.prepare("select count(*) as n from made_up_task").get() as { n: number }).n;
}

describe("runMigrations", () => {
  it("can run again on a database that is up to date", () => {
    const db = openTestDatabase();
    expect(() => runMigrations(db)).not.toThrow();
    expect(db.$client.pragma("foreign_keys", { simple: true })).toBe(1);
    closeDatabase(db);
  });

  it("refuses to start when a migration was merged out of order and skipped", () => {
    const db = openTestDatabase();
    const real = fileURLToPath(new URL("./migrations", import.meta.url));
    const folder = join(mkdtempSync(join(tmpdir(), "enzo-migrations-")), "migrations");
    cpSync(real, folder, { recursive: true });

    // A second migration whose timestamp is older than the one already applied.
    const journalPath = join(folder, "meta", "_journal.json");
    const journal = JSON.parse(readFileSync(journalPath, "utf8"));
    journal.entries.push({ ...journal.entries[0], idx: 1, when: 1, tag: "0001_made_up_late" });
    writeFileSync(journalPath, JSON.stringify(journal));
    writeFileSync(join(folder, "0001_made_up_late.sql"), "create table made_up_late (id integer);");

    expect(() => runMigrations(db, folder)).toThrow(/out of order/);
    closeDatabase(db);
  });

  it("gives an older database the starting contributors, and its stress ratings none", () => {
    const real = fileURLToPath(new URL("./migrations", import.meta.url));
    const folder = join(mkdtempSync(join(tmpdir(), "enzo-migrations-")), "migrations");
    cpSync(real, folder, { recursive: true });
    // The migrations as they were before the contributors.
    const journalPath = join(folder, "meta", "_journal.json");
    const journal = JSON.parse(readFileSync(journalPath, "utf8"));
    journal.entries = journal.entries.slice(0, 5);
    writeFileSync(journalPath, JSON.stringify(journal));
    const db = openDatabase(":memory:");
    runMigrations(db, folder);
    const rows = (table: string) => db.$client.prepare(`select * from ${table} order by id`).all();
    db.$client.exec(
      "insert into stress_ratings (level, rated_at, note) values (4, 1741597200000, 'Tired')",
    );
    const before = rows("stress_ratings");

    runMigrations(db);

    expect(rows("stress_ratings")).toEqual(before);
    expect(rows("stress_rating_contributors")).toEqual([]);
    const names = ["Work", "Training", "Sleep", "Food", "Family", "Friends", "Money", "Health"];
    expect(rows("stress_contributors")).toEqual(
      names.map((name, index) => ({ id: index + 1, name, removed_at: null })),
    );
    closeDatabase(db);
  });
});

describe("withForeignKeysOff", () => {
  it("shows the problem: with foreign keys on, rebuilding a table deletes the rows that point at it", () => {
    const db = openTestDatabase();
    addGoalWithTasks(db);

    db.$client.exec(REBUILD_GOAL);

    expect(countTasks(db)).toBe(0);
    closeDatabase(db);
  });

  it("keeps those rows, and turns foreign keys on again", () => {
    const db = openTestDatabase();
    addGoalWithTasks(db);

    withForeignKeysOff(db, () => db.$client.exec(REBUILD_GOAL));

    expect(countTasks(db)).toBe(2);
    expect(db.$client.pragma("foreign_keys", { simple: true })).toBe(1);
    closeDatabase(db);
  });

  it("stops when a change leaves a row pointing at nothing, and still turns foreign keys on", () => {
    const db = openTestDatabase();
    addGoalWithTasks(db);

    expect(() =>
      withForeignKeysOff(db, () => db.$client.exec("delete from made_up_goal where id = 1")),
    ).toThrow(/pointing at rows that don't exist/);
    expect(db.$client.pragma("foreign_keys", { simple: true })).toBe(1);
    closeDatabase(db);
  });
});
