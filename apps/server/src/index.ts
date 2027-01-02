import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import closeWithGrace from "close-with-grace";
import { chooseModel } from "./ai/model/choose.ts";
import { buildApp } from "./app.ts";
import { type Config, MODEL_PRICES, readConfig } from "./config.ts";
import { runMigrations } from "./db/migrate.ts";
import { openDatabase } from "./db/open.ts";
import { getChatModel } from "./db/settings.ts";
import { createJobs } from "./jobs/index.ts";
import { runJobs, startScheduler } from "./jobs/scheduler.ts";
import { runProgram } from "./speech/runProgram.ts";

// This is the only file that listens or starts the clock. It reads the environment
// and prints, as only agent/cli.ts, seed/cli.ts and ai/askTests/cli.ts do beside it.
let config: Config;
try {
  config = readConfig(process.env, homedir());
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
const webRoot = fileURLToPath(new URL("../../web/dist", import.meta.url));
const now = () => new Date();
const jobs = createJobs({ backupDir: config.backupDir });

const db = openDatabase(config.databasePath);
runMigrations(db);

const modelInUse = () =>
  chooseModel({
    keyFile: config.anthropicKeyFile,
    model: getChatModel(db, config.anthropicModel, config.localModel),
    localModel: config.localModel,
  });
const { warning } = modelInUse();
const app = await buildApp({
  db,
  now,
  backupDir: config.backupDir,
  modelInUse,
  configuredModel: config.anthropicModel,
  localModel: config.localModel,
  keyFile: config.anthropicKeyFile,
  prices: MODEL_PRICES,
  whisper: { bin: config.whisperBin, model: config.whisperModel, run: runProgram },
  webRoot,
  allowedHosts: config.allowedHosts,
  logger: { level: config.logLevel },
});
await app.ready();
if (warning) {
  app.log.warn(warning);
}

let scheduler: ReturnType<typeof startScheduler> | undefined;
closeWithGrace({ delay: 10_000 }, async ({ err, signal }) => {
  if (err) {
    app.log.error({ err }, "Enzo is stopping because of an error");
  } else {
    app.log.info({ signal }, "Enzo is stopping");
  }
  // Wait a little for a job under way, then close whether or not it finished.
  // Each step of a job is one transaction, so stopping between steps is safe.
  // A backup cut short leaves only a half copy, which the next run clears away.
  await Promise.race([scheduler?.stop(), new Promise((resolve) => setTimeout(resolve, 5_000))]);
  // Lets requests in flight finish, then closes the database.
  await app.close();
});

// Catch up on whatever came due while the server was off, before anyone is served.
await runJobs(jobs, db, now(), app.log);
scheduler = startScheduler({ jobs, db, now, log: app.log });

await app.listen({ host: config.host, port: config.port });
