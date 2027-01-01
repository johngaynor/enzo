import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import type { Db } from "./open.ts";

const defaultFolder = fileURLToPath(new URL("./migrations", import.meta.url));

/**
 * Applies every migration that this database hasn't had yet, in order.
 * The server calls this at start, before it listens.
 */
export function runMigrations(db: Db, migrationsFolder: string = defaultFolder): void {
  withForeignKeysOff(db, () => migrate(db, { migrationsFolder }));
  checkEveryMigrationApplied(db, migrationsFolder);
}

/**
 * Runs schema changes the way SQLite says to. To change a column, Drizzle
 * rebuilds the table: it copies the rows to a new table and drops the old one.
 * With foreign keys on, that drop deletes the rows that point at the table, or
 * fails. So foreign keys are off while the change runs, every reference is
 * checked after it, and they are turned on again whatever happens.
 */
export function withForeignKeysOff(db: Db, change: () => void): void {
  const sqlite = db.$client;
  sqlite.pragma("foreign_keys = OFF");
  try {
    change();
    const broken = sqlite.pragma("foreign_key_check") as unknown[];
    if (broken.length > 0) {
      throw new Error(
        `A migration left ${broken.length} row(s) pointing at rows that don't exist. Restore the database from a backup and fix the migration.`,
      );
    }
  } finally {
    sqlite.pragma("foreign_keys = ON");
  }
}

/**
 * Drizzle applies only the migrations that are newer than the last one it
 * applied. One that was merged late with an older timestamp would be skipped
 * without a word, so the count is checked and the server refuses to start.
 */
function checkEveryMigrationApplied(db: Db, migrationsFolder: string): void {
  const journal = JSON.parse(
    readFileSync(join(migrationsFolder, "meta", "_journal.json"), "utf8"),
  ) as { entries: unknown[] };
  const applied = db.$client.prepare("select count(*) as n from __drizzle_migrations").get() as {
    n: number;
  };
  if (applied.n !== journal.entries.length) {
    throw new Error(
      `The database has had ${applied.n} migration(s) and the repo has ${journal.entries.length}. A migration was probably merged out of order. Make it again so that it is the newest.`,
    );
  }
}
