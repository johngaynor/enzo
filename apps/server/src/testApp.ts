import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import type { AnthropicOptions } from "./ai/model/anthropic.ts";
import { chooseModel, createStandIn } from "./ai/model/choose.ts";
import type { ChatModel } from "./ai/model/model.ts";
import { type AppOptions, buildApp } from "./app.ts";
import { MODEL_PRICES } from "./config.ts";
import { runMigrations } from "./db/migrate.ts";
import { type Db, openDatabase } from "./db/open.ts";
import { getChatModel } from "./db/settings.ts";

/** A throwaway database in memory, with the real migrations applied. For tests. */
export function openTestDatabase(): Db {
  const db = openDatabase(":memory:");
  runMigrations(db);
  return db;
}

/**
 * The name of every table of Enzo's, read from the database itself, so that a
 * new one is there by itself. SQLite's own tables and the one that notes the
 * migrations aren't Enzo's. For tests.
 */
export function listTables(db: Db): string[] {
  const tables = db.$client
    .prepare("select name from sqlite_master where type = 'table'")
    .pluck()
    .all() as string[];
  return tables.filter((table) => !table.startsWith("sqlite_") && table !== "__drizzle_migrations");
}

/** The time in a test that doesn't pass its own: 9 in the morning on March 10, 2027. */
export const TEST_NOW = new Date(2027, 2, 10, 9, 0);

export type TestAppOptions = Partial<AppOptions> & {
  /** Answers every question, whatever the key. */
  model?: ChatModel;
  /** Stands in for the network once there is a key or `localModel` is picked. It throws when left out. */
  fetch?: AnthropicOptions["fetch"];
};

/**
 * The real app on a throwaway database, with an empty temporary backup folder,
 * the path of a key file in a temporary folder, the server's own prices, and a
 * clock that stands still at TEST_NOW, unless the test passes its own. As in the
 * server, the stand-in answers until there is a key, and then Claude does, but
 * through the test's `fetch`, so no test can call a real model by accident. With a
 * `localModel`, the test can pick that one too, which goes through the same `fetch`.
 * Transcription isn't set up, unless the test passes its own `whisper` with a stand-in.
 * For tests. Close the app at the end of the test, which closes the database
 * too, and removes the backup folder if it was made here. A test that passes its
 * own `backupDir` removes that folder itself.
 */
export async function buildTestApp({
  model,
  fetch = async () => {
    throw new Error("A test that asks Claude or a local model passes its own fetch");
  },
  configuredModel = "claude-sonnet-5-6",
  localModel,
  ...options
}: TestAppOptions = {}): Promise<{
  app: FastifyInstance;
  db: Db;
  backupDir: string;
  keyFile: string;
}> {
  const db = options.db ?? openTestDatabase();
  const backupDir = options.backupDir ?? mkdtempSync(join(tmpdir(), "enzo-backups-"));
  const keyFile =
    options.keyFile ?? join(mkdtempSync(join(tmpdir(), "enzo-key-")), "anthropic-key");
  const modelInUse = () => {
    const pick = getChatModel(db, configuredModel, localModel);
    const choice = chooseModel({ keyFile, model: pick, localModel, fetch });
    const chosen = choice.isStandIn ? createStandIn({ pauseMs: 0 }) : choice.model;
    return { model: model ?? chosen, keyState: choice.keyState };
  };
  const removeOwnBackupDir = () => {
    if (options.backupDir === undefined) {
      rmSync(backupDir, { recursive: true, force: true });
    }
  };
  let app: FastifyInstance;
  try {
    app = await buildApp({
      now: () => TEST_NOW,
      modelInUse,
      configuredModel,
      localModel,
      prices: MODEL_PRICES,
      whisper: {
        run: async () => {
          throw new Error("A test that transcribes passes its own whisper");
        },
      },
      ...options,
      db,
      backupDir,
      keyFile,
    });
  } catch (error) {
    // There is no app to close, so the folder goes now.
    removeOwnBackupDir();
    throw error;
  }
  app.addHook("onClose", async () => removeOwnBackupDir());
  return { app, db, backupDir, keyFile };
}
