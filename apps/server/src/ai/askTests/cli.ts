import { homedir } from "node:os";
import { readConfig } from "../../config.ts";
import { runMigrations } from "../../db/migrate.ts";
import { closeDatabase, openDatabase } from "../../db/open.ts";
import { runCatchUp } from "../../jobs/catchUp.ts";
import { chooseModel } from "../model/choose.ts";
import type { ChatModel } from "../model/model.ts";
import { ASK_NOW, fillAskData } from "./data.ts";
import { ASK_QUESTIONS } from "./questions.ts";
import { askAll, endLines, resultLines } from "./run.ts";

// What `just ask-tests` runs, by hand and never in a test with a key. Like index.ts,
// agent/cli.ts and seed/cli.ts, it reads the real computer and prints. It finds the
// key as index.ts does. It never opens the database of the settings, so it asks the
// model of ENZO_ANTHROPIC_MODEL, whatever John picked in Settings.

/** Asks every question about the made-up data, in a database in memory, and says whether all passed. */
async function askAndPrint(model: ChatModel): Promise<boolean> {
  const db = openDatabase(":memory:");
  try {
    runMigrations(db);
    fillAskData(db);
    // As the chat's route does before it asks.
    runCatchUp(db, ASK_NOW);
    const log = {
      error: (details: object, message: string) => console.error(message, JSON.stringify(details)),
    };
    let allPassed = false;
    for await (const event of askAll({
      model,
      db,
      questions: ASK_QUESTIONS,
      now: ASK_NOW,
      log,
    })) {
      if (event.type === "end") {
        allPassed = event.passed === event.total;
        console.log(endLines(event).join("\n"));
      } else {
        console.log(resultLines(event).join("\n"));
      }
    }
    return allPassed;
  } finally {
    closeDatabase(db);
  }
}

try {
  const { anthropicKeyFile: keyFile, anthropicModel } = readConfig(process.env, homedir());
  const { model, isStandIn, warning } = chooseModel({ keyFile, model: anthropicModel });
  if (isStandIn) {
    throw new Error(
      warning ??
        `There is no Anthropic key, so nothing was asked. Put one in ${keyFile}, as the README says.`,
    );
  }
  process.exitCode = (await askAndPrint(model)) ? 0 : 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
