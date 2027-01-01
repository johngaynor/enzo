import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import closeWithGrace from "close-with-grace";
import { buildApp } from "./app.ts";
import { readConfig } from "./config.ts";
import { runMigrations } from "./db/migrate.ts";
import { openDatabase } from "./db/open.ts";
import { jobs } from "./jobs/index.ts";
import { runJobs, startScheduler } from "./jobs/scheduler.ts";

// This is the only file that reads the environment, listens, or starts the clock.
const config = readConfig(process.env, homedir());
const webRoot = fileURLToPath(new URL("../../web/dist", import.meta.url));
const now = () => new Date();

const db = openDatabase(config.databasePath);
runMigrations(db);

const app = await buildApp({
  db,
  now,
  webRoot,
  allowedHosts: config.allowedHosts,
  logger: { level: config.logLevel },
});

// Catch up on whatever came due while the server was off, before anyone is served.
await runJobs(jobs, db, now(), app.log);
const scheduler = startScheduler({ jobs, db, now, log: app.log });

closeWithGrace({ delay: 10_000 }, async ({ err, signal }) => {
  if (err) {
    app.log.error({ err }, "Enzo is stopping because of an error");
  } else {
    app.log.info({ signal }, "Enzo is stopping");
  }
  await scheduler.stop();
  // Lets requests in flight finish, then closes the database.
  await app.close();
});

await app.listen({ host: config.host, port: config.port });
