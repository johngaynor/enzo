import { afterEach, describe, expect, it, vi } from "vitest";
import { getMeta, setMeta } from "../db/meta.ts";
import { closeDatabase } from "../db/open.ts";
import { openTestDatabase } from "../testApp.ts";
import { type Job, runJobs, startScheduler } from "./scheduler.ts";

const noon = new Date(2027, 2, 10, 12, 0);

function quietLog() {
  return { error: vi.fn() };
}

describe("runJobs", () => {
  it("runs each job in order with the database and the time it was given", async () => {
    const db = openTestDatabase();
    const seen: string[] = [];
    const jobs: Job[] = [
      { name: "first", run: (_, now) => void seen.push(`first at ${now.getHours()}`) },
      {
        name: "second",
        run: async (database) => {
          setMeta(database, "second-ran", "yes");
          seen.push("second");
        },
      },
    ];

    await runJobs(jobs, db, noon, quietLog());

    expect(seen).toEqual(["first at 12", "second"]);
    expect(getMeta(db, "second-ran")).toBe("yes");
    closeDatabase(db);
  });

  it("logs a job that fails and still runs the rest", async () => {
    const db = openTestDatabase();
    const log = quietLog();
    const after = vi.fn();
    const jobs: Job[] = [
      {
        name: "broken",
        run: () => {
          throw new Error("made-up failure");
        },
      },
      { name: "after", run: after },
    ];

    await expect(runJobs(jobs, db, noon, log)).resolves.toBeUndefined();

    expect(log.error).toHaveBeenCalledOnce();
    expect(log.error.mock.calls[0]?.[0]).toMatchObject({ job: "broken" });
    expect(after).toHaveBeenCalledOnce();
    closeDatabase(db);
  });
});

describe("startScheduler", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("runs the jobs on every tick with the time at that tick, until stopped", async () => {
    vi.useFakeTimers();
    const db = openTestDatabase();
    const times: Date[] = [];
    let clock = noon;
    const scheduler = startScheduler({
      jobs: [{ name: "note the time", run: (_, now) => void times.push(now) }],
      db,
      now: () => clock,
      log: quietLog(),
      everyMs: 60_000,
    });

    expect(times).toEqual([]);
    await vi.advanceTimersByTimeAsync(60_000);
    clock = new Date(2027, 2, 10, 12, 1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(times).toEqual([noon, new Date(2027, 2, 10, 12, 1)]);

    await scheduler.stop();
    await vi.advanceTimersByTimeAsync(180_000);
    expect(times).toHaveLength(2);
    closeDatabase(db);
  });

  it("skips a tick while the last run is still working", async () => {
    vi.useFakeTimers();
    const db = openTestDatabase();
    let finish: () => void = () => {};
    const run = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const scheduler = startScheduler({
      jobs: [{ name: "slow", run }],
      db,
      now: () => noon,
      log: quietLog(),
      everyMs: 1_000,
    });

    await vi.advanceTimersByTimeAsync(3_000);
    expect(run).toHaveBeenCalledOnce();

    finish();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(run).toHaveBeenCalledTimes(2);

    finish();
    await scheduler.stop();
    closeDatabase(db);
  });

  it("waits, when stopped, for a run that is under way", async () => {
    vi.useFakeTimers();
    const db = openTestDatabase();
    let finish: () => void = () => {};
    const scheduler = startScheduler({
      jobs: [
        {
          name: "slow",
          run: () =>
            new Promise<void>((resolve) => {
              finish = resolve;
            }),
        },
      ],
      db,
      now: () => noon,
      log: quietLog(),
      everyMs: 1_000,
    });
    await vi.advanceTimersByTimeAsync(1_000);

    let stopped = false;
    const stopping = scheduler.stop().then(() => {
      stopped = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(stopped).toBe(false);

    finish();
    await stopping;
    expect(stopped).toBe(true);
    closeDatabase(db);
  });
});
