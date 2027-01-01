import type { FastifyInstance } from "fastify";
import { type AppOptions, buildApp } from "./app.ts";
import { runMigrations } from "./db/migrate.ts";
import { type Db, openDatabase } from "./db/open.ts";

/** A throwaway database in memory, with the real migrations applied. For tests. */
export function openTestDatabase(): Db {
  const db = openDatabase(":memory:");
  runMigrations(db);
  return db;
}

/**
 * The real app on a throwaway database. For tests. Close the app at the end
 * of the test, which closes the database too.
 */
export async function buildTestApp(
  options: Partial<AppOptions> = {},
): Promise<{ app: FastifyInstance; db: Db }> {
  const db = options.db ?? openTestDatabase();
  const app = await buildApp({ ...options, db });
  return { app, db };
}
