import { existsSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { backupDatabase, listBackups } from "../db/backup.ts";
import type { Db } from "../db/open.ts";
import { BACKUPS_KEPT, isHalfBackup, nightDue } from "../domain/backups.ts";

/**
 * Saves a copy of the database for the latest night, unless there is one for
 * that night or a later one, and keeps the newest 30. Old copies are deleted
 * only right after a new one is in place.
 */
export async function runBackup(db: Db, backupDir: string, now: Date): Promise<void> {
  clearHalfBackups(backupDir);

  const night = nightDue(now);
  const newest = listBackups(backupDir)[0];
  if (newest && newest.night >= night) {
    return;
  }

  await backupDatabase(db, backupDir, night);
  for (const old of listBackups(backupDir).slice(BACKUPS_KEPT)) {
    rmSync(old.path);
  }
}

/** Deletes what a copy that stopped halfway left behind, whichever night it was for. */
function clearHalfBackups(backupDir: string): void {
  if (!existsSync(backupDir)) {
    return;
  }
  for (const entry of readdirSync(backupDir, { withFileTypes: true })) {
    if (entry.isFile() && isHalfBackup(entry.name)) {
      rmSync(join(backupDir, entry.name));
    }
  }
}
