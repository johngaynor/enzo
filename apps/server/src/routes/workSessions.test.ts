import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ApiErrorSchema } from "@enzo/shared";
import { describe, expect, it, vi } from "vitest";
import { workSessions } from "../db/schema.ts";
import { createJobs } from "../jobs/index.ts";
import { runJobs } from "../jobs/scheduler.ts";
import { buildTestApp } from "../testApp.ts";

const CLOCK_IN = { method: "POST", url: "/api/work-sessions/clock-in" } as const;
const CLOCK_OUT = { method: "POST", url: "/api/work-sessions/clock-out" } as const;

/** The ISO string of a local time in March 2027. */
const at = (date: number, hour: number, minute = 0) =>
  new Date(2027, 2, date, hour, minute).toISOString();

describe("POST /api/work-sessions/clock-in, then clock-out", () => {
  it("starts a session that runs until it is ended, also past the jobs of three days", async () => {
    let now = new Date(2027, 2, 10, 9, 0);
    const { app, db } = await buildTestApp({ now: () => now });
    const started = await app.inject(CLOCK_IN);
    const running = { id: 1, startedAt: at(10, 9), endedAt: null };

    expect(started.statusCode).toBe(201);
    expect(started.json()).toEqual(running);

    now = new Date(2027, 2, 13, 12, 30);
    const backupDir = mkdtempSync(join(tmpdir(), "enzo-work-sessions-"));
    const log = { error: vi.fn() };
    await runJobs(createJobs({ backupDir }), db, now, log);

    expect(log.error).not.toHaveBeenCalled();
    expect(db.select().from(workSessions).all()).toEqual([running]);

    const ended = await app.inject(CLOCK_OUT);
    const finished = { ...running, endedAt: at(13, 12, 30) };

    expect(ended.statusCode).toBe(200);
    expect(ended.json()).toEqual(finished);
    expect(db.select().from(workSessions).all()).toEqual([finished]);

    now = new Date(2027, 2, 13, 13, 0);
    const next = await app.inject(CLOCK_IN);

    expect(next.statusCode).toBe(201);
    expect(next.json()).toEqual({ id: 2, startedAt: at(13, 13), endedAt: null });
    expect(db.select().from(workSessions).all()).toEqual([finished, next.json()]);
    await app.close();
  });

  it("ends a session at its start when the clock has gone back past it", async () => {
    let now = new Date(2027, 2, 10, 9, 0);
    const { app, db } = await buildTestApp({ now: () => now });
    await app.inject(CLOCK_IN);
    now = new Date(2027, 2, 10, 8, 0);
    const ended = await app.inject(CLOCK_OUT);
    const finished = { id: 1, startedAt: at(10, 9), endedAt: at(10, 9) };

    expect(ended.statusCode).toBe(200);
    expect(ended.json()).toEqual(finished);
    expect(db.select().from(workSessions).all()).toEqual([finished]);
    await app.close();
  });

  const ALREADY_IN = { error: "You are already clocked in.", code: "already_clocked_in" };
  const NOT_IN = { error: "You are not clocked in.", code: "not_clocked_in" };
  const RUNNING = { startedAt: at(9, 9), endedAt: null };
  const FINISHED = { startedAt: at(9, 9), endedAt: at(9, 17) };

  it.each([
    ["a clock in while a session runs", CLOCK_IN, [RUNNING], ALREADY_IN],
    ["a clock out with no session", CLOCK_OUT, [], NOT_IN],
    ["a clock out with only a finished session", CLOCK_OUT, [FINISHED], NOT_IN],
  ])("refuses %s, and saves nothing", async (_what, request, saved, refusal) => {
    const { app, db } = await buildTestApp({ now: () => new Date(2027, 2, 10, 9, 0) });
    for (const session of saved) {
      db.insert(workSessions).values(session).run();
    }
    const before = db.select().from(workSessions).all();
    const response = await app.inject(request);

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual(refusal);
    expect(db.select().from(workSessions).all()).toEqual(before);
    await app.close();
  });
});

describe("DELETE /api/work-sessions/:id", () => {
  it("deletes only that session, also on a day that is frozen", async () => {
    // March 10 froze at noon on March 11.
    const { app, db } = await buildTestApp({ now: () => new Date(2027, 2, 12, 9, 0) });
    const early = { id: 1, startedAt: at(10, 7), endedAt: at(10, 8) };
    const mistake = { id: 2, startedAt: at(10, 9), endedAt: at(10, 12) };
    const late = { id: 3, startedAt: at(10, 13), endedAt: at(10, 17) };
    db.insert(workSessions).values([early, mistake, late]).run();
    const deleted = await app.inject({ method: "DELETE", url: "/api/work-sessions/2" });
    const list = await app.inject({ method: "GET", url: "/api/work-sessions?day=2027-03-10" });

    expect(deleted.statusCode).toBe(204);
    expect(deleted.body).toBe("");
    expect(list.json()).toEqual([early, late]);
    await app.close();
  });

  it("deletes a running session, so that a clock in starts a new one", async () => {
    const { app, db } = await buildTestApp({ now: () => new Date(2027, 2, 10, 9, 0) });
    await app.inject(CLOCK_IN);
    const deleted = await app.inject({ method: "DELETE", url: "/api/work-sessions/1" });
    const next = await app.inject(CLOCK_IN);
    const running = { id: 2, startedAt: at(10, 9), endedAt: null };

    expect(deleted.statusCode).toBe(204);
    expect(next.statusCode).toBe(201);
    expect(next.json()).toEqual(running);
    expect(db.select().from(workSessions).all()).toEqual([running]);
    await app.close();
  });

  const NO_SUCH_SESSION = {
    error: "There is no work session with that number.",
    code: "not_found",
  };
  const INVALID = expect.objectContaining({ code: "invalid_input" });

  it.each([
    ["an id that doesn't exist", "2", 404, NO_SUCH_SESSION],
    ["id 0", "0", 400, INVALID],
    ["a negative id", "-1", 400, INVALID],
    ["an id that isn't whole", "1.5", 400, INVALID],
    ["an id that isn't a number", "seven", 400, INVALID],
  ])("refuses %s, and deletes nothing", async (_what, id, status, refusal) => {
    const { app, db } = await buildTestApp({ now: () => new Date(2027, 2, 10, 9, 0) });
    const saved = { id: 1, startedAt: at(9, 9), endedAt: at(9, 17) };
    db.insert(workSessions).values(saved).run();
    const response = await app.inject({ method: "DELETE", url: `/api/work-sessions/${id}` });

    expect(response.statusCode).toBe(status);
    expect(ApiErrorSchema.parse(response.json())).toEqual(refusal);
    expect(db.select().from(workSessions).all()).toEqual([saved]);
    await app.close();
  });
});

describe("GET /api/work-sessions", () => {
  it("gives the day's sessions by start and then id, with their real times", async () => {
    const { app, db } = await buildTestApp({ now: () => new Date(2027, 2, 12, 9, 0) });
    const overnight = { id: 4, startedAt: at(9, 22), endedAt: at(10, 1, 30) };
    const morning = { id: 2, startedAt: at(10, 9), endedAt: at(10, 12) };
    const sameStart = { id: 3, startedAt: at(10, 9), endedAt: at(10, 10) };
    const evening = { id: 1, startedAt: at(10, 20), endedAt: at(11, 2) };
    const nextDay = { id: 5, startedAt: at(11, 9), endedAt: at(11, 17) };
    db.insert(workSessions).values([nextDay, sameStart, evening, overnight, morning]).run();
    const response = await app.inject({ method: "GET", url: "/api/work-sessions?day=2027-03-10" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([overnight, morning, sameStart, evening]);
    await app.close();
  });

  const OVERNIGHT = { startedAt: at(10, 22), endedAt: at(11, 1, 30) };
  const TO_MIDNIGHT = { startedAt: at(10, 22), endedAt: at(11, 0) };
  const RUNNING = { startedAt: at(10, 22), endedAt: null };
  const MORNING = new Date(2027, 2, 12, 9, 0);
  const MIDNIGHT = new Date(2027, 2, 11, 0, 0);

  it.each([
    ["one over midnight", "the day before it", OVERNIGHT, MORNING, "2027-03-09", false],
    ["one over midnight", "its first day", OVERNIGHT, MORNING, "2027-03-10", true],
    ["one over midnight", "its second day", OVERNIGHT, MORNING, "2027-03-11", true],
    ["one over midnight", "the day after it", OVERNIGHT, MORNING, "2027-03-12", false],
    ["a running one", "the day before it", RUNNING, MORNING, "2027-03-09", false],
    ["a running one", "its first day", RUNNING, MORNING, "2027-03-10", true],
    ["a running one", "a day between", RUNNING, MORNING, "2027-03-11", true],
    ["a running one", "today", RUNNING, MORNING, "2027-03-12", true],
    ["a running one", "tomorrow", RUNNING, MORNING, "2027-03-13", false],
    ["a running one", "today, at midnight exactly", RUNNING, MIDNIGHT, "2027-03-11", true],
    ["one that ends at midnight", "its own day", TO_MIDNIGHT, MORNING, "2027-03-10", true],
    ["one that ends at midnight", "the next day", TO_MIDNIGHT, MORNING, "2027-03-11", false],
  ])("for %s, asked for %s", async (_what, _when, session, now, day, isListed) => {
    const { app, db } = await buildTestApp({ now: () => now });
    db.insert(workSessions).values(session).run();
    const response = await app.inject({ method: "GET", url: `/api/work-sessions?day=${day}` });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(isListed ? [{ id: 1, ...session }] : []);
    await app.close();
  });

  it.each([
    ["no day", ""],
    ["a day that isn't real", "?day=2027-02-31"],
  ])("refuses %s", async (_what, query) => {
    const { app } = await buildTestApp({ now: () => MORNING });
    const response = await app.inject({ method: "GET", url: `/api/work-sessions${query}` });

    expect(response.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(response.json()).code).toBe("invalid_input");
    await app.close();
  });
});
