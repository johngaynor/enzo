import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import Database from "better-sqlite3";
import { type BetterSQLite3Database, drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema.ts";

/** Enzo's database. Every query function in db/ takes one as its first argument. */
export type Db = BetterSQLite3Database<typeof schema> & { $client: Database.Database };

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
  // A power cut loses nothing that was saved. Enzo's writes are few, so the cost is nothing.
  sqlite.pragma("synchronous = FULL");
  return drizzle(sqlite, { schema });
}

/** Closes the connection, which also finishes writing the WAL file. */
export function closeDatabase(db: Db): void {
  if (db.$client.open) {
    db.$client.close();
  }
}

/** Throws when the database can't answer. */
export function pingDatabase(db: Db): void {
  db.$client.prepare("select 1").get();
}
