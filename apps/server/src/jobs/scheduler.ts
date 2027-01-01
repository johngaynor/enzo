import type { Db } from "../db/open.ts";

/**
 * Something that runs on the clock. A job is a catch-up: it works out what is
 * due as of `now` and does all of it, so running it twice changes nothing the
 * second time. It has no timer of its own.
 */
export type Job = {
  name: string;
  run: (db: Db, now: Date) => void | Promise<void>;
};

export type JobLog = {
  error: (details: object, message: string) => void;
};

/** Runs each job once, in order. A job that fails is logged and the rest still run. */
export async function runJobs(jobs: readonly Job[], db: Db, now: Date, log: JobLog): Promise<void> {
  for (const job of jobs) {
    try {
      await job.run(db, now);
    } catch (err) {
      try {
        log.error({ err, job: job.name }, "A job failed and will be tried again on the next tick");
      } catch {
        // A log that can't be written must not stop the jobs after this one.
      }
    }
  }
}

export type SchedulerOptions = {
  jobs: readonly Job[];
  db: Db;
  now: () => Date;
  log: JobLog;
  /** How often to run the jobs. A minute, unless a test says otherwise. */
  everyMs?: number;
};

export type Scheduler = {
  /** Stops the ticks and waits for a run that is under way. */
  stop: () => Promise<void>;
};

/**
 * Runs the jobs on every tick. Only index.ts starts one, so no test of the
 * app ever has a timer running. A tick is skipped while the last one is
 * still working.
 */
export function startScheduler(options: SchedulerOptions): Scheduler {
  const { jobs, db, now, log, everyMs = 60_000 } = options;
  let running: Promise<void> | undefined;

  const timer = setInterval(() => {
    if (running) {
      return;
    }
    running = runJobs(jobs, db, now(), log).finally(() => {
      running = undefined;
    });
  }, everyMs);
  // The timer alone never keeps the server alive.
  timer.unref();

  return {
    stop: async () => {
      clearInterval(timer);
      await running;
    },
  };
}
