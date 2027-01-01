import { runBackup } from "./backup.ts";
import { runCarryOver } from "./carryOver.ts";
import type { Job } from "./scheduler.ts";

export type JobOptions = {
  /** The folder that holds the nightly copies of the database. */
  backupDir: string;
};

/** Every job the server runs, in the order they run. Add new jobs here. */
export function createJobs({ backupDir }: JobOptions): readonly Job[] {
  return [
    // Before the backup, so that a night's copy has its tasks carried over.
    { name: "carry-over", run: runCarryOver },
    { name: "backup", run: (db, now) => runBackup(db, backupDir, now) },
  ];
}
