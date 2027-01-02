import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { createStandIn } from "./ai/model/choose.ts";
import { type AppOptions, buildApp } from "./app.ts";
import { MODEL_PRICES } from "./config.ts";
import { runMigrations } from "./db/migrate.ts";
import { type Db, openDatabase } from "./db/open.ts";

/** A throwaway database in memory, with the real migrations applied. For tests. */
export function openTestDatabase(): Db {
  const db = openDatabase(":memory:");
  runMigrations(db);
  return db;
}

/**
 * The name of every table of Enzo's, read from the database itself, so that a
 * new one is there by itself. SQLite's own tables and the one that notes the
 * migrations aren't Enzo's. For tests.
 */
export function listTables(db: Db): string[] {
  const tables = db.$client
    .prepare("select name from sqlite_master where type = 'table'")
    .pluck()
    .all() as string[];
  return tables.filter((table) => !table.startsWith("sqlite_") && table !== "__drizzle_migrations");
}

/** The time in a test that doesn't pass its own: 9 in the morning on March 10, 2027. */
export const TEST_NOW = new Date(2027, 2, 10, 9, 0);

/**
 * The real app on a throwaway database, with an empty temporary backup folder,
 * the stand-in for a model that the server uses with no key, the server's own
 * prices, and a clock that stands still at TEST_NOW, unless the test passes its
 * own. It looks for no key file, so no test can call a real model by accident.
 * The path that it shows for one is made up.
 * For tests. Close the app at the end of the test, which closes the database
 * too.
 */
export async function buildTestApp(
  options: Partial<AppOptions> = {},
): Promise<{ app: FastifyInstance; db: Db }> {
  const db = options.db ?? openTestDatabase();
  const backupDir = options.backupDir ?? mkdtempSync(join(tmpdir(), "enzo-backups-"));
  const model = options.model ?? createStandIn({ pauseMs: 0 });
  const prices = options.prices ?? MODEL_PRICES;
  const app = await buildApp({
    now: () => TEST_NOW,
    keyState: "missing",
    keyFile: "/made-up/enzo/anthropic-key",
    ...options,
    db,
    backupDir,
    model,
    prices,
  });
  return { app, db };
}
