import { runBackup } from "./backup.ts";
import type { Job } from "./scheduler.ts";

export type JobOptions = {
  /** The folder that holds the nightly copies of the database. */
  backupDir: string;
};

/** Every job the server runs, in the order they run. Add new jobs here. */
export function createJobs({ backupDir }: JobOptions): readonly Job[] {
  return [{ name: "backup", run: (db, now) => runBackup(db, backupDir, now) }];
}
