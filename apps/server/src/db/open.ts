import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import Database from "better-sqlite3";
import { type BetterSQLite3Database, drizzle } from "drizzle-orm/better-sqlite3";
import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
import * as schema from "./schema.ts";

/**
 * Enzo's one database connection. Only opening, closing, migrating and the
 * app's wiring need this type. A query function takes a `Queryable`.
 */
export type Db = BetterSQLite3Database<typeof schema> & { $client: Database.Database };

/**
 * What a query function in db/ takes as its first argument: the database, or
 * the transaction handed to the function inside `inTransaction`. Both fit, so
 * the same query works alone and as one step of a larger change.
 */
export type Queryable = BaseSQLiteDatabase<"sync", Database.RunResult, typeof schema>;

/**
 * Opens the one connection the server uses. Pass ":memory:" in tests.
 * The settings are per connection, so they are set on every open.
 */
export function openDatabase(path: string): Db {
  if (path !== ":memory:") {
    mkdirSync(dirname(path), { recursive: true });
  }
  const sqlite = new Database(path);
  // Reads don't wait for writes.
  sqlite.pragma("journal_mode = WAL");
  // SQLite leaves foreign keys off unless told each time.
  sqlite.pragma("foreign_keys = ON");
  // A write waits for the nightly backup and doesn't fail.
  sqlite.pragma("busy_timeout = 5000");
  // Each save reaches the disk before it counts as saved. Enzo's writes are
  // few, so the cost is nothing. On macOS only the two fullfsync settings make
  // the drive itself flush, and they do nothing elsewhere.
  sqlite.pragma("synchronous = FULL");
  sqlite.pragma("fullfsync = ON");
  sqlite.pragma("checkpoint_fullfsync = ON");
  return drizzle(sqlite, { schema });
}

/** Closes the connection, which also folds the WAL file back into the database. */
export function closeDatabase(db: Db): void {
  if (db.$client.open) {
    db.$client.close();
  }
}

/** Throws when the database can't answer. */
export function pingDatabase(db: Db): void {
  db.$client.prepare("select 1").get();
}

/**
 * Runs a change that touches more than one row or table as one transaction:
 * all of it is saved, or none of it. Call the query functions with `tx`.
 *
 * The function must not be `async`. The types refuse one, because the driver
 * would throw, undo what ran before the first `await`, and then let the rest
 * run and be saved outside any transaction.
 */
export function inTransaction<T>(
  db: Queryable,
  work: (tx: Queryable) => T extends PromiseLike<unknown> ? never : T,
): T {
  // "immediate" takes the write lock at the start, so the busy timeout applies.
  return db.transaction((tx) => work(tx), { behavior: "immediate" });
}
