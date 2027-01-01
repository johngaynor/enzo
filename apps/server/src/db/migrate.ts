import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import type { Db } from "./open.ts";

const migrationsFolder = fileURLToPath(new URL("./migrations", import.meta.url));

/** Applies every migration that this database hasn't had yet, in order. */
export function runMigrations(db: Db): void {
  migrate(db, { migrationsFolder });
}
