import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listBackups } from "../db/backup.ts";
import { addConversation, addQuestion, listConversations } from "../db/conversations.ts";
import { readEveryTable } from "../db/export.ts";
import { getMeta, setMeta } from "../db/meta.ts";
import { runMigrations } from "../db/migrate.ts";
import { closeDatabase, type Db, openDatabase } from "../db/open.ts";
import { addTokenUse } from "../db/tokenUses.ts";
import { runBackup } from "./backup.ts";

let backupDir: string;
let db: Db;

beforeEach(() => {
  const dataDir = mkdtempSync(join(tmpdir(), "enzo-backup-"));
  backupDir = join(dataDir, "backups");
  db = openDatabase(join(dataDir, "enzo.db"));
  runMigrations(db);
});

afterEach(() => {
  closeDatabase(db);
});

/** 3 in the morning on a day in March 2027. */
function marchNight(date: number): Date {
  return new Date(2027, 2, date, 3, 0);
}

function marchName(date: number): string {
  return `enzo-2027-03-${String(date).padStart(2, "0")}.db`;
}

function namesInFolder(): string[] {
  return readdirSync(backupDir).sort();
}

/** Every file in the folder, with a hash of its bytes and when it last changed. */
function folderContents() {
  return namesInFolder().map((name) => {
    const path = join(backupDir, name);
    const hash = createHash("sha256").update(readFileSync(path)).digest("hex");
    return { name, hash, changed: statSync(path).mtimeMs };
  });
}

describe("runBackup", () => {
  it("makes the folder and a copy that opens with the rows that were saved", async () => {
    setMeta(db, "made-up", "kept");
    const at = marchNight(9).toISOString();
    const { id } = addConversation(db, at);
    addQuestion(db, id, 1, "What is left?");
    addTokenUse(db, { calledAt: at, model: "Made up", tokensIn: 1200, tokensOut: 34 });

    await runBackup(db, backupDir, new Date(2027, 2, 10, 1, 59));

    expect(namesInFolder()).toEqual([marchName(9)]);
    const copy = openDatabase(join(backupDir, marchName(9)));
    expect(getMeta(copy, "made-up")).toBe("kept");
    expect(listConversations(copy)).toEqual([
      { id, startedAt: at, firstQuestion: "What is left?", hasConfirmedChange: false },
    ]);
    expect(readEveryTable(copy).tokenUses).toEqual([
      { id: 1, calledAt: at, model: "Made up", tokensIn: 1200, tokensOut: 34 },
    ]);
    closeDatabase(copy);
  });

  it("makes one copy, for the latest night, after several were missed", async () => {
    await runBackup(db, backupDir, marchNight(5));
    await runBackup(db, backupDir, marchNight(10));

    expect(namesInFolder()).toEqual([marchName(5), marchName(10)]);
  });

  it.each([
    ["later the same night", new Date(2027, 2, 11, 1, 59)],
    ["after the clock went back a night", marchNight(9)],
  ])("adds and changes no file on a second run %s", async (_, secondRun) => {
    await runBackup(db, backupDir, marchNight(10));
    const before = folderContents();
    expect(before.map((file) => file.name)).toEqual([marchName(10)]);
    setMeta(db, "made-up", "saved after the copy");

    await runBackup(db, backupDir, secondRun);

    expect(folderContents()).toEqual(before);
  });

  it("keeps the newest 30 copies, and every file it didn't make", async () => {
    const notOurs = [
      "enzo-2026-01-01.db.old",
      "enzo-2026-02-31.db",
      "my-enzo-2026-01-01.db",
      "notes.txt",
    ];
    mkdirSync(backupDir);
    for (const name of notOurs) {
      writeFileSync(join(backupDir, name), "made up");
    }

    for (let date = 1; date <= 31; date++) {
      await runBackup(db, backupDir, marchNight(date));
    }

    const newest30 = Array.from({ length: 30 }, (_, index) => marchName(index + 2));
    expect(namesInFolder()).toEqual([...newest30, ...notOurs].sort());
  });

  it("counts no copy that failed halfway, deletes no old one for it, and tries again", async () => {
    mkdirSync(backupDir);
    for (let date = 1; date <= 30; date++) {
      writeFileSync(join(backupDir, marchName(date)), "an older copy");
    }
    const older = listBackups(backupDir);
    expect(older).toHaveLength(30);
    let halfPath = "";
    vi.spyOn(db.$client, "backup").mockImplementationOnce(async (path) => {
      halfPath = path;
      writeFileSync(path, "half a co");
      throw new Error("made-up failure");
    });

    await expect(runBackup(db, backupDir, marchNight(31))).rejects.toThrow("made-up failure");
    expect(existsSync(halfPath)).toBe(true);
    expect(listBackups(backupDir)).toEqual(older);

    await runBackup(db, backupDir, marchNight(31));
    const newest30 = Array.from({ length: 30 }, (_, index) => marchName(index + 2));
    expect(namesInFolder()).toEqual(newest30);
  });

  it.each([
    { half: "tonight", date: 10, tonightIsThere: false },
    { half: "tonight", date: 10, tonightIsThere: true },
    { half: "an earlier night", date: 7, tonightIsThere: false },
    { half: "an earlier night", date: 7, tonightIsThere: true },
  ])(
    "clears away a half copy for $half, with tonight's copy there: $tonightIsThere",
    async ({ date, tonightIsThere }) => {
      mkdirSync(backupDir);
      if (tonightIsThere) {
        await runBackup(db, backupDir, marchNight(10));
      }
      const before = folderContents();
      writeFileSync(join(backupDir, `${marchName(date)}.partial`), "half a co");
      writeFileSync(join(backupDir, `${marchName(date)}.partial-journal`), "its journal");

      await runBackup(db, backupDir, marchNight(10));

      expect(namesInFolder()).toEqual([marchName(10)]);
      if (tonightIsThere) {
        expect(folderContents()).toEqual(before);
      }
    },
  );
});
