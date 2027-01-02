import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildTestApp } from "../testApp.ts";

let dataDir: string;
let backupDir: string;

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), "enzo-backups-"));
  backupDir = join(dataDir, "backups");
});

afterEach(() => {
  rmSync(dataDir, { recursive: true, force: true });
});

/** Puts a made-up file in the backup folder, last changed at a moment. */
function addFile(name: string, changed: Date): void {
  mkdirSync(backupDir, { recursive: true });
  const path = join(backupDir, name);
  writeFileSync(path, "made up");
  utimesSync(path, changed, changed);
}

async function getBackups() {
  const { app } = await buildTestApp({ backupDir });
  const response = await app.inject({ method: "GET", url: "/api/backups" });
  await app.close();
  return response;
}

describe("GET /api/backups", () => {
  it("says when the newest copy was made", async () => {
    const newest = new Date(2027, 2, 10, 2, 0, 5);
    addFile("enzo-2027-03-09.db", new Date(2027, 2, 9, 2, 0, 7));
    addFile("enzo-2027-03-10.db", newest);

    const response = await getBackups();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ lastBackupAt: newest.toISOString() });
  });

  it.each([
    { what: "the folder is empty", folderIsThere: true },
    { what: "there is no folder", folderIsThere: false },
  ])("gives null when $what", async ({ folderIsThere }) => {
    if (folderIsThere) {
      mkdirSync(backupDir);
    }

    const response = await getBackups();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ lastBackupAt: null });
  });

  it("doesn't count an unfinished copy or another file", async () => {
    const whole = new Date(2027, 2, 10, 2, 0, 5);
    const later = new Date(2027, 2, 11, 2, 0, 5);
    addFile("enzo-2027-03-10.db", whole);
    addFile("enzo-2027-03-11.db.partial", later);
    addFile("enzo-2027-03-11.db.partial-journal", later);
    addFile("notes.txt", later);

    const response = await getBackups();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ lastBackupAt: whole.toISOString() });
  });
});
