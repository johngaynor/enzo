import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { openTestDatabase } from "../testApp.ts";
import { getMeta, setMeta } from "./meta.ts";
import { runMigrations } from "./migrate.ts";
import { closeDatabase, inTransaction, openDatabase, pingDatabase } from "./open.ts";

function temporaryPath(): string {
  // A folder that doesn't exist yet, to show that opening makes it.
  return join(mkdtempSync(join(tmpdir(), "enzo-db-")), "data", "enzo.db");
}

describe("openDatabase", () => {
  it("makes the folder and sets the settings Enzo relies on", () => {
    const db = openDatabase(temporaryPath());

    expect(db.$client.pragma("journal_mode", { simple: true })).toBe("wal");
    expect(db.$client.pragma("foreign_keys", { simple: true })).toBe(1);
    expect(db.$client.pragma("busy_timeout", { simple: true })).toBe(5000);
    // 2 is FULL.
    expect(db.$client.pragma("synchronous", { simple: true })).toBe(2);
    closeDatabase(db);
  });

  it("keeps what was saved after closing and opening again", () => {
    const path = temporaryPath();
    const first = openDatabase(path);
    runMigrations(first);
    setMeta(first, "made-up", "kept");
    closeDatabase(first);

    const second = openDatabase(path);
    runMigrations(second);
    expect(getMeta(second, "made-up")).toBe("kept");
    closeDatabase(second);
  });

  it("leaves one file behind after a clean close", () => {
    const path = temporaryPath();
    const db = openDatabase(path);
    runMigrations(db);
    setMeta(db, "made-up", "kept");
    expect(existsSync(`${path}-wal`)).toBe(true);

    closeDatabase(db);
    expect(existsSync(`${path}-wal`)).toBe(false);
  });

  it("enforces foreign keys", () => {
    const db = openTestDatabase();
    db.$client.exec(`
      create table made_up_goal (id integer primary key);
      create table made_up_task (id integer primary key, goal_id integer not null references made_up_goal(id));
    `);

    expect(() => db.$client.exec("insert into made_up_task (id, goal_id) values (1, 99)")).toThrow(
      /FOREIGN KEY/,
    );
    closeDatabase(db);
  });

  it("can be closed twice without harm", () => {
    const db = openTestDatabase();
    closeDatabase(db);
    closeDatabase(db);
    expect(() => pingDatabase(db)).toThrow();
  });
});

describe("app_meta", () => {
  it("saves a value under a name and replaces it", () => {
    const db = openTestDatabase();

    expect(getMeta(db, "carried-over-through")).toBeUndefined();
    setMeta(db, "carried-over-through", "2027-03-09");
    setMeta(db, "carried-over-through", "2027-03-10");
    expect(getMeta(db, "carried-over-through")).toBe("2027-03-10");
    closeDatabase(db);
  });
});

describe("inTransaction", () => {
  it("saves every write when the work finishes", () => {
    const db = openTestDatabase();

    const result = inTransaction(db, (tx) => {
      setMeta(tx, "first", "yes");
      setMeta(tx, "second", "yes");
      return getMeta(tx, "first");
    });

    expect(result).toBe("yes");
    expect(getMeta(db, "second")).toBe("yes");
    closeDatabase(db);
  });

  it("undoes every write when one step fails", () => {
    const db = openTestDatabase();

    expect(() =>
      inTransaction(db, (tx) => {
        setMeta(tx, "half-done", "yes");
        throw new Error("made-up failure");
      }),
    ).toThrow("made-up failure");
    expect(getMeta(db, "half-done")).toBeUndefined();
    closeDatabase(db);
  });

  it("undoes only the inner part when a step inside a step fails", () => {
    const db = openTestDatabase();

    inTransaction(db, (tx) => {
      setMeta(tx, "outer", "yes");
      try {
        inTransaction(tx, (inner) => {
          setMeta(inner, "inner", "yes");
          throw new Error("made-up failure");
        });
      } catch {
        // The outer work carries on.
      }
    });

    expect(getMeta(db, "outer")).toBe("yes");
    expect(getMeta(db, "inner")).toBeUndefined();
    closeDatabase(db);
  });

  it("refuses work that is async, in the types", () => {
    const db = openTestDatabase();
    // @ts-expect-error An async function can't be one transaction.
    expect(() => inTransaction(db, async () => {})).toThrow();
    closeDatabase(db);
  });
});
