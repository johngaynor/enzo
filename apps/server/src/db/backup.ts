import { existsSync, readdirSync, statSync } from "node:fs";
import { mkdir, open, rename } from "node:fs/promises";
import { join } from "node:path";
import type { Day } from "@enzo/shared";
import { backupFileName, halfBackupFileName, nightOfBackup } from "../domain/backups.ts";
import type { Db } from "./open.ts";

export type Backup = { night: Day; path: string };

/**
 * Saves a copy of the database as a night's backup, and makes the folder if
 * there is none. The copy gets its real name only once it is whole and on the
 * disk, so a copy that stopped halfway never has a name that counts.
 */
export async function backupDatabase(db: Db, backupDir: string, night: Day): Promise<void> {
  await mkdir(backupDir, { recursive: true });
  const halfPath = join(backupDir, halfBackupFileName(night));
  await db.$client.backup(halfPath);
  // A power cut after the rename must not leave a broken file under the real name.
  const file = await open(halfPath, "r+");
  try {
    await file.sync();
  } finally {
    await file.close();
  }
  await rename(halfPath, join(backupDir, backupFileName(night)));
}

/** The whole copies in the folder, newest first by the date in the name. None when there is no folder. */
export function listBackups(backupDir: string): Backup[] {
  if (!existsSync(backupDir)) {
    return [];
  }
  return readdirSync(backupDir, { withFileTypes: true })
    .flatMap((entry) => {
      const night = entry.isFile() ? nightOfBackup(entry.name) : undefined;
      return night === undefined ? [] : [{ night, path: join(backupDir, entry.name) }];
    })
    .sort((a, b) => (a.night < b.night ? 1 : -1));
}

/**
 * When the copy for the latest night was made, or null when there is no copy.
 * Nothing writes to a copy once it is whole, so that is when its file last changed.
 */
export function lastBackupAt(backupDir: string): string | null {
  const newest = listBackups(backupDir)[0];
  return newest ? statSync(newest.path).mtime.toISOString() : null;
}
