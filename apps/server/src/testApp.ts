import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { createStandIn } from "./ai/model/choose.ts";
import { type AppOptions, buildApp } from "./app.ts";
import { runMigrations } from "./db/migrate.ts";
import { type Db, openDatabase } from "./db/open.ts";

/** A throwaway database in memory, with the real migrations applied. For tests. */
export function openTestDatabase(): Db {
  const db = openDatabase(":memory:");
  runMigrations(db);
  return db;
}

/** The time in a test that doesn't pass its own: 9 in the morning on March 10, 2027. */
export const TEST_NOW = new Date(2027, 2, 10, 9, 0);

/**
 * The real app on a throwaway database, with an empty temporary backup folder,
 * the stand-in for a model that the server uses with no key, and a clock that
 * stands still at TEST_NOW, unless the test passes its own. It looks for no key
 * file, so no test can call a real model by accident.
 * For tests. Close the app at the end of the test, which closes the database
 * too.
 */
export async function buildTestApp(
  options: Partial<AppOptions> = {},
): Promise<{ app: FastifyInstance; db: Db }> {
  const db = options.db ?? openTestDatabase();
  const backupDir = options.backupDir ?? mkdtempSync(join(tmpdir(), "enzo-backups-"));
  const model = options.model ?? createStandIn({ pauseMs: 0 });
  const app = await buildApp({ now: () => TEST_NOW, ...options, db, backupDir, model });
  return { app, db };
}
