import { type Day, dayOf, isDay } from "@enzo/shared";

/** How many nights of copies are kept. */
export const BACKUPS_KEPT = 30;

/** The local hour at which a night begins. */
const NIGHT_BEGINS_AT = 2;

const BACKUP_NAME = /^enzo-(\d{4}-\d{2}-\d{2})\.db$/;

// SQLite keeps files of its own beside the one it writes, and a stop can leave them there.
const HALF_BACKUP_NAME = /^enzo-\d{4}-\d{2}-\d{2}\.db\.partial(-journal|-wal|-shm)?$/;

/** The latest night that has begun. Before 02:00 it is still the night of the day before. */
export function nightDue(now: Date): Day {
  if (now.getHours() >= NIGHT_BEGINS_AT) {
    return dayOf(now);
  }
  return dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12));
}

/** The name of a night's whole copy. */
export function backupFileName(night: Day): string {
  return `enzo-${night}.db`;
}

/** The name a night's copy has while it is being written. */
export function halfBackupFileName(night: Day): string {
  return `${backupFileName(night)}.partial`;
}

/** The night a file is the whole copy of, or undefined when its name isn't a copy's. */
export function nightOfBackup(name: string): Day | undefined {
  const night = BACKUP_NAME.exec(name)?.[1];
  return night !== undefined && isDay(night) ? night : undefined;
}

/** Whether a file is a copy that was never finished, or one that SQLite kept beside it. */
export function isHalfBackup(name: string): boolean {
  return HALF_BACKUP_NAME.test(name);
}
