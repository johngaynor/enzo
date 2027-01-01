import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { openTestDatabase } from "../testApp.ts";
import { getMeta, setMeta } from "./meta.ts";
import { runMigrations } from "./migrate.ts";
import { closeDatabase, openDatabase, pingDatabase } from "./open.ts";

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

  it("can be closed twice without harm", () => {
    const db = openTestDatabase();
    closeDatabase(db);
    closeDatabase(db);
    expect(() => pingDatabase(db)).toThrow();
  });
});

describe("runMigrations", () => {
  it("can run again on a database that is up to date", () => {
    const db = openTestDatabase();
    expect(() => runMigrations(db)).not.toThrow();
    closeDatabase(db);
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

  it("undoes every write in a transaction when one fails", () => {
    const db = openTestDatabase();

    expect(() =>
      db.transaction((tx) => {
        setMeta(tx as never, "half-done", "yes");
        throw new Error("made-up failure");
      }),
    ).toThrow("made-up failure");
    expect(getMeta(db, "half-done")).toBeUndefined();
    closeDatabase(db);
  });
});
