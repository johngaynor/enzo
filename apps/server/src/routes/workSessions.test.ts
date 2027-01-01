import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ApiErrorSchema, WorkWeekSchema } from "@enzo/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { snapshots, tasks, workSessions } from "../db/schema.ts";
import { runCatchUp } from "../jobs/catchUp.ts";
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

describe("POST /api/work-sessions", () => {
  const URL = "/api/work-sessions";
  const NOW = new Date(2027, 2, 12, 9, 0);
  type Times = { startedAt: string; endedAt: string | null };

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("adds a session to a day that is frozen, and leaves its snapshot as it is", async () => {
    const { app, db } = await buildTestApp({ now: () => NOW });
    const day = "2027-03-10";
    db.insert(tasks).values({ title: "Water the plants", day, position: 0, doneOn: day }).run();
    runCatchUp(db, NOW);
    const before = db.select().from(snapshots).all();
    const response = await app.inject({
      method: "POST",
      url: URL,
      payload: { startedAt: "2027-03-10T12:00:00Z", endedAt: "2027-03-10T13:00:00Z" },
    });
    const added = {
      id: 1,
      startedAt: "2027-03-10T12:00:00.000Z",
      endedAt: "2027-03-10T13:00:00.000Z",
    };

    expect(before.map(({ kind, periodStart }) => [kind, periodStart])).toEqual([["daily", day]]);
    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual(added);
    const listed = await app.inject({ method: "GET", url: `${URL}?day=${day}` });
    expect(listed.json()).toEqual([added]);
    expect(db.select().from(snapshots).all()).toEqual(before);
    await app.close();
  });

  const MORNING = { startedAt: at(10, 9), endedAt: at(10, 12) };
  const LONG_AGO = {
    startedAt: new Date(1990, 5, 1, 9, 0).toISOString(),
    endedAt: new Date(1990, 5, 1, 17, 0).toISOString(),
  };

  it.each<[string, Times[], Times, string]>([
    ["on a day decades ago", [], LONG_AGO, "1990-06-01"],
    [
      "that ends when the running one starts",
      [{ startedAt: at(12, 8), endedAt: null }],
      { startedAt: at(12, 7), endedAt: at(12, 8) },
      "2027-03-12",
    ],
    [
      "that starts when another ends",
      [MORNING],
      { startedAt: at(10, 12), endedAt: at(10, 13) },
      "2027-03-10",
    ],
    [
      "that ends when another starts",
      [MORNING],
      { startedAt: at(10, 8), endedAt: at(10, 9) },
      "2027-03-10",
    ],
    ["that ends now", [], { startedAt: at(12, 8), endedAt: at(12, 9) }, "2027-03-12"],
    ["with no length", [], { startedAt: at(10, 9), endedAt: at(10, 9) }, "2027-03-10"],
    [
      "with no length, when another starts",
      [MORNING],
      { startedAt: at(10, 9), endedAt: at(10, 9) },
      "2027-03-10",
    ],
    [
      "with no length, when another ends",
      [MORNING],
      { startedAt: at(10, 12), endedAt: at(10, 12) },
      "2027-03-10",
    ],
  ])("adds one %s", async (_what, saved, sent, day) => {
    const { app, db } = await buildTestApp({ now: () => NOW });
    for (const session of saved) {
      db.insert(workSessions).values(session).run();
    }
    const before = db.select().from(workSessions).all();
    const response = await app.inject({ method: "POST", url: URL, payload: sent });
    const added = { id: saved.length + 1, ...sent };

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual(added);
    const listed = (await app.inject({ method: "GET", url: `${URL}?day=${day}` })).json();
    expect(listed).toHaveLength(before.length + 1);
    expect(listed).toEqual(expect.arrayContaining([...before, added]));
    await app.close();
  });

  it("still lists each day after one was added with a mistyped year", async () => {
    // West of UTC, this start is on a local day before the year 0, which no Day can be.
    vi.stubEnv("TZ", "America/New_York");
    const { app } = await buildTestApp({ now: () => NOW });
    const sent = { startedAt: "0000-01-01T00:00:00.000Z", endedAt: "2026-12-30T13:00:00.000Z" };
    const response = await app.inject({ method: "POST", url: URL, payload: sent });
    const inside = await app.inject({ method: "GET", url: `${URL}?day=2000-01-01` });
    const after = await app.inject({ method: "GET", url: `${URL}?day=2027-03-10` });

    expect(response.statusCode).toBe(201);
    expect(inside.json()).toEqual([{ id: 1, ...sent }]);
    expect(after.json()).toEqual([]);
    await app.close();
  });

  const { startedAt, endedAt } = MORNING;

  it.each([
    ["no start", { endedAt }, "/startedAt"],
    ["a start of null", { startedAt: null, endedAt }, "/startedAt"],
    ["a start that isn't a moment", { startedAt: "2027-03-10", endedAt }, "/startedAt"],
    ["no end", { startedAt }, "/endedAt"],
    ["an end of null", { startedAt, endedAt: null }, "/endedAt"],
    ["an end that isn't a moment", { startedAt, endedAt: "noon" }, "/endedAt"],
    ["an end before the start", { startedAt, endedAt: at(10, 8) }, "/endedAt"],
  ])("refuses %s, and saves nothing", async (_what, payload, path) => {
    const { app, db } = await buildTestApp({ now: () => NOW });
    const response = await app.inject({ method: "POST", url: URL, payload });

    expect(response.statusCode).toBe(400);
    const error = ApiErrorSchema.parse(response.json());
    expect(error.code).toBe("invalid_input");
    expect(error.issues?.map((issue) => issue.path)).toEqual([path]);
    expect(db.select().from(workSessions).all()).toEqual([]);
    await app.close();
  });

  const IN_FUTURE = { error: "A session can't be in the future.", code: "session_in_future" };
  const OVERLAP = { error: "This session overlaps another one.", code: "session_overlap" };
  const RUNNING = { startedAt: at(12, 7), endedAt: null };
  const NO_LENGTH = { startedAt: at(10, 10), endedAt: at(10, 10) };
  const JUST_LATER = new Date(NOW.getTime() + 1).toISOString();

  it.each<[string, Times[], Times, typeof OVERLAP]>([
    ["an end just later than now", [], { startedAt: at(12, 8), endedAt: JUST_LATER }, IN_FUTURE],
    ["a start later than now", [], { startedAt: at(12, 10), endedAt: at(12, 11) }, IN_FUTURE],
    [
      "one in the future that overlaps another too",
      [RUNNING],
      { startedAt: at(12, 8), endedAt: at(12, 10) },
      IN_FUTURE,
    ],
    ["the times of another", [MORNING], MORNING, OVERLAP],
    [
      "one that starts inside another",
      [MORNING],
      { startedAt: at(10, 11), endedAt: at(10, 13) },
      OVERLAP,
    ],
    [
      "one that ends inside another",
      [MORNING],
      { startedAt: at(10, 8), endedAt: at(10, 10) },
      OVERLAP,
    ],
    ["one within another", [MORNING], { startedAt: at(10, 10), endedAt: at(10, 11) }, OVERLAP],
    ["one around another", [MORNING], { startedAt: at(10, 8), endedAt: at(10, 13) }, OVERLAP],
    ["one with no length inside another", [MORNING], NO_LENGTH, OVERLAP],
    ["one around another with no length", [NO_LENGTH], MORNING, OVERLAP],
    [
      "one that the running one overlaps",
      [RUNNING],
      { startedAt: at(12, 8), endedAt: at(12, 9) },
      OVERLAP,
    ],
  ])("refuses %s, and saves nothing", async (_what, saved, sent, refusal) => {
    const { app, db } = await buildTestApp({ now: () => NOW });
    for (const session of saved) {
      db.insert(workSessions).values(session).run();
    }
    const before = db.select().from(workSessions).all();
    const response = await app.inject({ method: "POST", url: URL, payload: sent });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual(refusal);
    expect(db.select().from(workSessions).all()).toEqual(before);
    await app.close();
  });
});

describe("PATCH /api/work-sessions/:id", () => {
  const NOW = new Date(2027, 2, 12, 9, 0);
  type Row = { id: number; startedAt: string; endedAt: string | null };
  type Edit = { startedAt?: string | null; endedAt?: string | null };

  // Each case edits session 2.
  const BEFORE = { id: 1, startedAt: at(10, 7), endedAt: at(10, 8) };
  const EDITED = { id: 2, startedAt: at(10, 9), endedAt: at(10, 12) };
  const AFTER = { id: 3, startedAt: at(10, 13), endedAt: at(10, 17) };
  const ALL = [BEFORE, EDITED, AFTER];
  const TODAY = { id: 2, startedAt: at(12, 7), endedAt: at(12, 8) };
  const RUNNING = { id: 2, startedAt: at(12, 8), endedAt: null };
  const OTHER_RUNNING = { id: 3, startedAt: at(12, 8, 30), endedAt: null };

  it.each<[string, Row[], Edit, Edit?]>([
    ["an earlier start", ALL, { startedAt: at(10, 8, 30) }],
    ["an earlier end", ALL, { endedAt: at(10, 11) }],
    ["both times", ALL, { startedAt: at(10, 10), endedAt: at(10, 12, 30) }],
    [
      "a start with no milliseconds",
      ALL,
      { startedAt: at(10, 8, 30).replace(".000Z", "Z") },
      { startedAt: at(10, 8, 30) },
    ],
    ["a start when the one before ends", ALL, { startedAt: at(10, 8) }],
    ["an end when the next one starts", ALL, { endedAt: at(10, 13) }],
    ["an end that leaves no length", ALL, { endedAt: at(10, 9) }],
    ["an end of now", [TODAY], { endedAt: at(12, 9) }],
    ["nothing", ALL, {}],
    [
      "nothing, for one that overlaps another and ends later than now",
      [
        { id: 1, startedAt: at(12, 7), endedAt: at(12, 9) },
        { id: 2, startedAt: at(12, 8), endedAt: at(12, 10) },
      ],
      {},
    ],
    [
      "a start, for one that ends later than now",
      [{ id: 2, startedAt: at(12, 8), endedAt: at(12, 10) }],
      { startedAt: at(12, 7) },
    ],
    ["a start, for the running one", [BEFORE, RUNNING], { startedAt: at(12, 7) }],
    ["an end, for the running one", [BEFORE, RUNNING], { endedAt: at(12, 8, 30) }],
    [
      "both times, for the running one",
      [BEFORE, RUNNING],
      { startedAt: at(12, 7), endedAt: at(12, 8, 30) },
    ],
  ])("changes only what is sent: %s", async (_what, saved, sent, change = sent) => {
    const { app, db } = await buildTestApp({ now: () => NOW });
    db.insert(workSessions).values(saved).run();
    const response = await app.inject({
      method: "PATCH",
      url: "/api/work-sessions/2",
      payload: sent,
    });
    const expected = saved.map((row) => (row.id === 2 ? { ...row, ...change } : row));

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(expected.find((row) => row.id === 2));
    expect(db.select().from(workSessions).all()).toEqual(expected);
    await app.close();
  });

  it("edits a session on a day that is frozen, and leaves its snapshot as it is", async () => {
    const { app, db } = await buildTestApp({ now: () => NOW });
    const day = "2027-03-10";
    db.insert(tasks).values({ title: "Water the plants", day, position: 0, doneOn: day }).run();
    db.insert(workSessions).values(EDITED).run();
    runCatchUp(db, NOW);
    const before = db.select().from(snapshots).all();
    const response = await app.inject({
      method: "PATCH",
      url: "/api/work-sessions/2",
      payload: { endedAt: at(10, 11) },
    });
    const edited = { ...EDITED, endedAt: at(10, 11) };

    expect(before.map(({ kind, periodStart }) => [kind, periodStart])).toEqual([["daily", day]]);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(edited);
    expect(db.select().from(workSessions).all()).toEqual([edited]);
    expect(db.select().from(snapshots).all()).toEqual(before);
    await app.close();
  });

  const NOT_FOUND = [404, "not_found", "There is no work session with that number."] as const;
  const INVALID = [400, "invalid_input", "Some of what was sent isn't valid."] as const;
  const END_FIRST = [409, "end_before_start", "A session can't end before it starts"] as const;
  const IN_FUTURE = [409, "session_in_future", "A session can't be in the future."] as const;
  const OVERLAP = [409, "session_overlap", "This session overlaps another one."] as const;
  const JUST_LATER = new Date(NOW.getTime() + 1).toISOString();

  it.each<[string, Row[], Edit, readonly [number, string, string]]>([
    ["an id that doesn't exist", [BEFORE, AFTER], { endedAt: at(10, 12) }, NOT_FOUND],
    ["an end of null for a finished session", ALL, { endedAt: null }, INVALID],
    ["an end of null for the running one", [RUNNING], { endedAt: null }, INVALID],
    ["a start of null", ALL, { startedAt: null }, INVALID],
    ["both times in the wrong order", ALL, { startedAt: at(10, 11), endedAt: at(10, 10) }, INVALID],
    ["only an end, before the start", [EDITED], { endedAt: at(10, 8) }, END_FIRST],
    ["only a start, after the end", [EDITED], { startedAt: at(10, 13) }, END_FIRST],
    ["an end before the running one's start", [RUNNING], { endedAt: at(12, 7) }, END_FIRST],
    ["a start after the end and later than now", [TODAY], { startedAt: at(12, 10) }, END_FIRST],
    [
      "an end before the start, when another is around both",
      [{ id: 1, startedAt: at(10, 7), endedAt: at(10, 11) }, EDITED],
      { endedAt: at(10, 8) },
      END_FIRST,
    ],
    ["an end just later than now", [TODAY], { endedAt: JUST_LATER }, IN_FUTURE],
    ["a start later than now for the running one", [RUNNING], { startedAt: at(12, 10) }, IN_FUTURE],
    [
      "an end later than now that overlaps another too",
      [TODAY, OTHER_RUNNING],
      { endedAt: at(12, 10) },
      IN_FUTURE,
    ],
    ["a start inside the one before", ALL, { startedAt: at(10, 7, 30) }, OVERLAP],
    ["an end inside the next one", ALL, { endedAt: at(10, 14) }, OVERLAP],
    [
      "an end after the running one's start",
      [TODAY, OTHER_RUNNING],
      { endedAt: at(12, 8, 45) },
      OVERLAP,
    ],
    [
      "a start of the running one before a finished one",
      [BEFORE, RUNNING],
      { startedAt: at(10, 6) },
      OVERLAP,
    ],
  ])("refuses %s, and changes nothing", async (_what, saved, sent, [status, code, error]) => {
    const { app, db } = await buildTestApp({ now: () => NOW });
    db.insert(workSessions).values(saved).run();
    const response = await app.inject({
      method: "PATCH",
      url: "/api/work-sessions/2",
      payload: sent,
    });

    expect(response.statusCode).toBe(status);
    expect(ApiErrorSchema.parse(response.json())).toEqual(expect.objectContaining({ code, error }));
    expect(db.select().from(workSessions).all()).toEqual(saved);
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
    ["a week by text that isn't a day", "/week/today"],
    ["a week by a day that isn't real", "/week/2027-02-31"],
    ["a week that starts before year 0000", "/week/0000-01-01"],
    ["a week that ends after year 9999", "/week/9999-12-31"],
  ])("refuses %s", async (_what, rest) => {
    const { app } = await buildTestApp({ now: () => MORNING });
    const response = await app.inject({ method: "GET", url: `/api/work-sessions${rest}` });

    expect(response.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(response.json()).code).toBe("invalid_input");
    await app.close();
  });
});

describe("GET /api/work-sessions/week/:day", () => {
  const HOUR = 3_600_000;
  const NONE = [0, 0, 0, 0, 0, 0, 0];
  const WORKED = [7.25, 0, 3, 0, 0, 0, 0];

  it.each([
    ["a week by its Monday", "2027-03-08", "2027-03-08", "2027-03-14", WORKED, 10.25],
    ["a week by a day within it", "2027-03-11", "2027-03-08", "2027-03-14", WORKED, 10.25],
    ["a week by its Sunday", "2027-03-14", "2027-03-08", "2027-03-14", WORKED, 10.25],
    ["a past week with no sessions", "2027-03-03", "2027-03-01", "2027-03-07", NONE, 0],
    ["a week to come", "2027-04-20", "2027-04-19", "2027-04-25", NONE, 0],
    ["the first whole week of year 0000", "0000-01-03", "0000-01-03", "0000-01-09", NONE, 0],
    ["the last whole week of year 9999", "9999-12-26", "9999-12-20", "9999-12-26", NONE, 0],
  ])("gives the time worked in %s", async (_what, day, firstDay, lastDay, hours, total) => {
    const { app, db } = await buildTestApp({ now: () => new Date(2027, 2, 16, 9, 0) });
    db.insert(workSessions)
      .values([
        { startedAt: at(8, 9), endedAt: at(8, 12, 30) },
        { startedAt: at(8, 13, 15), endedAt: at(8, 17) },
        { startedAt: at(10, 9), endedAt: at(10, 12) },
      ])
      .run();
    const response = await app.inject({ method: "GET", url: `/api/work-sessions/week/${day}` });
    const monday = Number(firstDay.slice(-2));
    const days = hours.map((worked, index) => ({
      day: `${firstDay.slice(0, 8)}${String(monday + index).padStart(2, "0")}`,
      workedMs: worked * HOUR,
    }));

    expect(response.statusCode).toBe(200);
    const workedMs = total * HOUR;
    expect(response.json()).toEqual({ firstDay, lastDay, days, workedMs, hoursTarget: null });
    await app.close();
  });

  it("counts a running session up to now, and more when it is read later", async () => {
    let now = new Date(2027, 2, 10, 9, 0);
    const { app, db } = await buildTestApp({ now: () => now });
    db.insert(workSessions)
      .values({ startedAt: at(10, 8), endedAt: null })
      .run();
    const read = async () => {
      const response = await app.inject({
        method: "GET",
        url: "/api/work-sessions/week/2027-03-10",
      });
      const { days, workedMs } = WorkWeekSchema.parse(response.json());
      return [...days.map((day) => day.workedMs / HOUR), workedMs / HOUR];
    };

    expect(await read()).toEqual([0, 0, 1, 0, 0, 0, 0, 1]);
    now = new Date(2027, 2, 10, 11, 30);
    expect(await read()).toEqual([0, 0, 3.5, 0, 0, 0, 0, 3.5]);
    await app.close();
  });
});
