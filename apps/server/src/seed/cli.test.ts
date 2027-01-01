import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readEveryTable } from "../db/export.ts";
import { addGoal, listGoals } from "../db/goals.ts";
import { runMigrations } from "../db/migrate.ts";
import { closeDatabase, type Db, openDatabase } from "../db/open.ts";

// Each case starts a Node of its own, which takes longer than most tests.
const TIMEOUT_MS = 30_000;

const serverDir = fileURLToPath(new URL("../..", import.meta.url));

function makeFolder(): string {
  return mkdtempSync(join(tmpdir(), "enzo-seed-"));
}

/** Runs the real file as `just seed` does, with a made-up home folder. */
function runCli(home: string, settings: Record<string, string> = {}) {
  const { PATH, TMPDIR } = process.env;
  return spawnSync(process.execPath, ["--import", "tsx", "src/seed/cli.ts"], {
    cwd: serverDir,
    encoding: "utf8",
    env: { PATH, TMPDIR, HOME: home, ...settings },
  });
}

function withDatabase<T>(home: string, work: (db: Db) => T): T {
  const db = openDatabase(join(home, ".enzo-dev", "enzo.db"));
  try {
    return work(db);
  } finally {
    closeDatabase(db);
  }
}

describe("the command-line file of the seed", () => {
  it(
    "fills only the development database in the home folder, whatever the shell has set",
    () => {
      const [home, dataDir, backupDir] = [makeFolder(), makeFolder(), makeFolder()];
      const ran = runCli(home, { ENZO_DATA_DIR: dataDir, ENZO_BACKUP_DIR: backupDir });

      expect(ran.stderr).toBe("");
      expect(ran.status).toBe(0);
      expect(readdirSync(home)).toEqual([".enzo-dev"]);
      expect(readdirSync(join(home, ".enzo-dev"))).toEqual(["enzo.db"]);
      expect(readdirSync(dataDir)).toEqual([]);
      expect(readdirSync(backupDir)).toEqual([]);

      const { goals, deliverables, tasks, snapshots } = withDatabase(home, readEveryTable);
      expect(goals).not.toEqual([]);
      expect(ran.stdout).toBe(
        `Filled ${join(home, ".enzo-dev", "enzo.db")} with ${goals.length} goals, ${deliverables.length} deliverables, ${tasks.length} tasks and ${snapshots.length} snapshots.\n`,
      );
    },
    TIMEOUT_MS,
  );

  it.each([
    {
      what: "the folder can't be made",
      prepare: (home: string) => writeFileSync(join(home, ".enzo-dev"), ""),
      reason: /^EEXIST[^\n]*\n$/,
      goalsAfter: undefined,
    },
    {
      what: "the database refuses a row, and leaves the old rows",
      prepare: (home: string) =>
        withDatabase(home, (db) => {
          runMigrations(db);
          addGoal(db, { title: "Learn to sail", targetDate: "2027-08-01" });
          db.$client.exec(
            "create trigger refuse before insert on goals begin select raise(abort, 'made up\nreason'); end",
          );
        }),
      reason: /^made up reason\n$/,
      goalsAfter: ["Learn to sail"],
    },
  ])(
    "says why on one line when $what",
    ({ prepare, reason, goalsAfter }) => {
      const home = makeFolder();
      prepare(home);
      const ran = runCli(home);

      expect(ran.stderr).toMatch(reason);
      expect(ran.stdout).toBe("");
      expect(ran.status).toBe(1);
      if (goalsAfter) {
        const titles = withDatabase(home, (db) => listGoals(db).map(({ title }) => title));
        expect(titles).toEqual(goalsAfter);
      }
    },
    TIMEOUT_MS,
  );
});
