import { homedir } from "node:os";
import { join } from "node:path";
import { runMigrations } from "../db/migrate.ts";
import { closeDatabase, type Db, openDatabase } from "../db/open.ts";
import { seed } from "./seed.ts";

// What `just seed` runs. Like index.ts, agent/cli.ts and ai/askTests/cli.ts, it reads
// the real computer and prints. It reads only the home folder, and no ENZO_* setting
// or argument, so that it always fills the database of `just dev` and can never reach
// real data.

/** Why it failed, on one line. Drizzle puts its SQL in the message and the real reason in the cause. */
function reasonFor(error: unknown): string {
  const reason = error instanceof Error && error.cause instanceof Error ? error.cause : error;
  const message = reason instanceof Error ? reason.message : String(reason);
  return message.replace(/\s+/g, " ").trim();
}

const path = join(homedir(), ".enzo-dev", "enzo.db");
let db: Db | undefined;
try {
  db = openDatabase(path);
  runMigrations(db);
  const { goals, deliverables, tasks, snapshots } = seed(db, new Date());
  console.log(
    `Filled ${path} with ${goals} goals, ${deliverables} deliverables, ${tasks} tasks and ${snapshots} snapshots.`,
  );
} catch (error) {
  console.error(reasonFor(error));
  process.exitCode = 1;
} finally {
  if (db) {
    closeDatabase(db);
  }
}
