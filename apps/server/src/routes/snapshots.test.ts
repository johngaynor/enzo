import { ApiErrorSchema, daysIn, periodOf } from "@enzo/shared";
import type { FastifyInstance } from "fastify";
import { describe, expect, it } from "vitest";
import {
  deliverableDateChanges,
  deliverables,
  goalDateChanges,
  goals,
  hoursTargets,
  snapshots,
  stressContributors,
  stressRatingContributors,
  stressRatings,
  taskMoves,
  tasks,
  workSessions,
  workSnapshots,
} from "../db/schema.ts";
import { findPeriodSnapshot } from "../db/snapshots.ts";
import { buildTestApp } from "../testApp.ts";

const YESTERDAY = "2027-03-10";
const TODAY = "2027-03-11";
const TOMORROW = "2027-03-12";
const LATER = "2027-03-13";
const NINE = new Date(2027, 2, 11, 9, 0);
const NOON = new Date(2027, 2, 11, 12, 0);
const title = "Run 5 km";
const HOUR = 3_600_000;

/** How a rating with no contributors is given. */
const NOBODY = { adding: [], relieving: [] };

/** The ISO string of a local time in March 2027. */
const at = (date: number, hour: number, minute = 0) =>
  new Date(2027, 2, date, hour, minute).toISOString();

/** What GET /api/snapshots/daily/:day answers for a day that has a snapshot. */
async function readDaily(app: FastifyInstance, day: string) {
  const response = await app.inject({ method: "GET", url: `/api/snapshots/daily/${day}` });
  expect(response.statusCode).toBe(200);
  return response.json();
}

/** What GET /api/snapshots/weekly/:day answers for a week that has a snapshot. */
async function readWeekly(app: FastifyInstance, day: string) {
  const response = await app.inject({ method: "GET", url: `/api/snapshots/weekly/${day}` });
  expect(response.statusCode).toBe(200);
  return response.json();
}

/** What GET /api/snapshots/monthly/:day answers for a month that has a snapshot. */
async function readMonthly(app: FastifyInstance, day: string) {
  const response = await app.inject({ method: "GET", url: `/api/snapshots/monthly/${day}` });
  expect(response.statusCode).toBe(200);
  return response.json();
}

/** What GET /api/snapshots/quarterly/:day answers for a quarter that has a snapshot. */
async function readQuarterly(app: FastifyInstance, day: string) {
  const response = await app.inject({ method: "GET", url: `/api/snapshots/quarterly/${day}` });
  expect(response.statusCode).toBe(200);
  return response.json();
}

/** The days that GET /api/snapshots/daily answers. */
async function readDays(app: FastifyInstance) {
  const response = await app.inject({ method: "GET", url: "/api/snapshots/daily" });
  expect(response.statusCode).toBe(200);
  return response.json();
}

/** The Mondays that GET /api/snapshots/weekly answers. */
async function readWeeks(app: FastifyInstance) {
  const response = await app.inject({ method: "GET", url: "/api/snapshots/weekly" });
  expect(response.statusCode).toBe(200);
  return response.json();
}

/** The 1st of each month that GET /api/snapshots/monthly answers. */
async function readMonths(app: FastifyInstance) {
  const response = await app.inject({ method: "GET", url: "/api/snapshots/monthly" });
  expect(response.statusCode).toBe(200);
  return response.json();
}

/** The first day of each quarter that GET /api/snapshots/quarterly answers. */
async function readQuarters(app: FastifyInstance) {
  const response = await app.inject({ method: "GET", url: "/api/snapshots/quarterly" });
  expect(response.statusCode).toBe(200);
  return response.json();
}

/** A saved snapshot with made-up content, which the lists don't read. */
function savedRow(periodStart: string, kind: "daily" | "weekly" | "monthly" | "quarterly") {
  return { kind, periodStart, frozenAt: NOON.toISOString(), content: {} };
}

describe("GET /api/snapshots/daily", () => {
  it("lists every day that has a daily snapshot, newest first, and no other kind", async () => {
    const { app, db } = await buildTestApp({ now: () => NINE });
    db.insert(snapshots)
      .values([
        savedRow("2027-03-08", "daily"),
        savedRow("2027-03-09", "daily"),
        savedRow("2027-03-07", "daily"),
        savedRow("2027-03-01", "weekly"),
        savedRow("2027-02-01", "monthly"),
        savedRow("2026-10-01", "quarterly"),
      ])
      .run();

    expect(await readDays(app)).toEqual({ days: ["2027-03-09", "2027-03-08", "2027-03-07"] });
    await app.close();
  });

  it("gives an empty list when no day has one", async () => {
    const { app } = await buildTestApp({ now: () => NINE });

    expect(await readDays(app)).toEqual({ days: [] });
    await app.close();
  });

  it("leaves out a day that is open, though it was saved", async () => {
    const { app, db } = await buildTestApp({ now: () => NINE });
    db.insert(snapshots)
      .values([
        savedRow("2027-03-09", "daily"),
        savedRow(YESTERDAY, "daily"),
        savedRow(TODAY, "daily"),
      ])
      .run();

    expect(await readDays(app)).toEqual({ days: ["2027-03-09"] });
    await app.close();
  });
});

describe("GET /api/snapshots/daily/:day", () => {
  it("gives how today stands so far, with its tasks and finished deliverables in order", async () => {
    const { app, db } = await buildTestApp({ now: () => NINE });
    db.insert(goals)
      .values([
        { id: 1, title: "Run a marathon", targetDate: "2027-09-01" },
        { id: 2, title: "Speak Spanish", targetDate: "2027-12-01" },
      ])
      .run();
    const dates = { startDate: "2027-03-08", dueDate: "2027-03-20" };
    db.insert(deliverables)
      .values([
        { id: 1, goalId: 1, title: "A 10 km run", ...dates, finishedOn: TODAY },
        {
          id: 2,
          goalId: 2,
          title: "Finish the first course",
          startDate: "2027-03-01",
          dueDate: "2027-03-15",
          finishedOn: TODAY,
        },
        { id: 3, goalId: 1, title: "New shoes", ...dates, finishedOn: TODAY },
        { id: 4, goalId: 1, title: "A 5 km run", ...dates, finishedOn: YESTERDAY },
        { id: 5, goalId: 1, title: "A half marathon", ...dates },
      ])
      .run();
    db.insert(tasks)
      .values([
        { id: 1, title, day: TODAY, position: 1, deliverableId: 5 },
        { id: 2, title: "Learn ten words", day: TODAY, position: 0, doneOn: TODAY },
        { id: 3, title: "Stretch", day: LATER, position: 1 },
      ])
      .run();
    db.insert(taskMoves)
      .values({
        taskId: 3,
        fromDay: TODAY,
        toDay: LATER,
        reason: "by_hand",
        movedAt: new Date(2027, 2, 11, 8, 0).toISOString(),
      })
      .run();

    const marathon = { id: 1, title: "Run a marathon" };
    expect(await readDaily(app, TODAY)).toEqual({
      kind: "daily",
      periodStart: TODAY,
      isFrozen: false,
      freezesAt: new Date(2027, 2, 12, 12, 0).toISOString(),
      content: {
        counts: { planned: 3, done: 1, carriedOver: 0, movedByHand: 1, deliverablesFinished: 3 },
        tasks: [
          { id: 2, title: "Learn ten words", deliverable: null, state: "done", toDay: null },
          {
            id: 1,
            title,
            deliverable: { id: 5, title: "A half marathon" },
            state: "open",
            toDay: null,
          },
          { id: 3, title: "Stretch", deliverable: null, state: "moved_by_hand", toDay: LATER },
        ],
        deliverablesFinished: [
          {
            id: 2,
            title: "Finish the first course",
            dueDate: "2027-03-15",
            goal: { id: 2, title: "Speak Spanish" },
          },
          { id: 1, title: "A 10 km run", dueDate: "2027-03-20", goal: marathon },
          { id: 3, title: "New shoes", dueDate: "2027-03-20", goal: marathon },
        ],
      },
    });
    await app.close();
  });

  it("gives yesterday until noon, with what was left unfinished carried over, though no job ran", async () => {
    const { app, db } = await buildTestApp({ now: () => new Date(2027, 2, 11, 11, 59, 59) });
    db.insert(tasks).values({ title, day: YESTERDAY, position: 0 }).run();

    expect(await readDaily(app, YESTERDAY)).toEqual({
      kind: "daily",
      periodStart: YESTERDAY,
      isFrozen: false,
      freezesAt: NOON.toISOString(),
      content: {
        counts: { planned: 1, done: 0, carriedOver: 1, movedByHand: 0, deliverablesFinished: 0 },
        tasks: [{ id: 1, title, deliverable: null, state: "carried_over", toDay: TODAY }],
        deliverablesFinished: [],
      },
    });
    await app.close();
  });

  it("gives zeros and empty lists for a day with nothing on it", async () => {
    const { app } = await buildTestApp({ now: () => NINE });

    expect((await readDaily(app, TODAY)).content).toEqual({
      counts: { planned: 0, done: 0, carriedOver: 0, movedByHand: 0, deliverablesFinished: 0 },
      tasks: [],
      deliverablesFinished: [],
    });
    await app.close();
  });

  it("finds the tasks that count for the day wherever they are now, each once", async () => {
    const { app, db } = await buildTestApp({ now: () => NINE });
    db.insert(tasks)
      .values([
        { id: 1, title, day: TOMORROW, position: 0, doneOn: TODAY },
        { id: 2, title, position: 0, doneOn: TODAY },
        { id: 3, title, day: LATER, position: 0 },
        { id: 4, title, day: TOMORROW, position: 1 },
      ])
      .run();
    const move = { taskId: 3, reason: "by_hand" } as const;
    db.insert(taskMoves)
      .values([
        { ...move, fromDay: TODAY, toDay: TOMORROW, movedAt: "2027-03-11T12:00:00.000Z" },
        { ...move, fromDay: TOMORROW, toDay: TODAY, movedAt: "2027-03-11T12:01:00.000Z" },
        { ...move, fromDay: TODAY, toDay: LATER, movedAt: "2027-03-11T12:02:00.000Z" },
      ])
      .run();

    const { content } = await readDaily(app, TODAY);
    expect(content.tasks).toEqual([
      expect.objectContaining({ id: 1, state: "done", toDay: null }),
      expect.objectContaining({ id: 2, state: "done", toDay: null }),
      expect.objectContaining({ id: 3, state: "moved_by_hand", toDay: LATER }),
    ]);
    expect(content.counts.planned).toBe(3);
    await app.close();
  });

  it.each([
    ["a day to come", TOMORROW, NINE],
    ["yesterday from noon", YESTERDAY, NOON],
    ["the day before yesterday in the morning", "2027-03-09", NINE],
  ])("has no snapshot of %s", async (_what, day, now) => {
    const { app } = await buildTestApp({ now: () => now });
    const response = await app.inject({ method: "GET", url: `/api/snapshots/daily/${day}` });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      error: "There is no snapshot of that day.",
      code: "not_found",
    });
    await app.close();
  });
});

describe("GET /api/snapshots/weekly", () => {
  it("lists the Monday of every week that has a weekly snapshot, newest first, and no other kind", async () => {
    const { app, db } = await buildTestApp({ now: () => NINE });
    db.insert(snapshots)
      .values([
        savedRow("2027-02-22", "weekly"),
        savedRow("2027-03-01", "weekly"),
        savedRow("2027-02-15", "weekly"),
        savedRow("2027-03-09", "daily"),
        savedRow("2027-02-01", "monthly"),
        savedRow("2026-10-01", "quarterly"),
      ])
      .run();

    expect(await readWeeks(app)).toEqual({ weeks: ["2027-03-01", "2027-02-22", "2027-02-15"] });
    await app.close();
  });

  it("gives an empty list when no week has one", async () => {
    const { app } = await buildTestApp({ now: () => NINE });

    expect(await readWeeks(app)).toEqual({ weeks: [] });
    await app.close();
  });

  it("leaves out a week that is open or to come, though it was saved", async () => {
    const { app, db } = await buildTestApp({ now: () => new Date(2027, 2, 15, 11, 59, 59) });
    db.insert(snapshots)
      .values([
        savedRow("2027-03-01", "weekly"),
        savedRow("2027-03-08", "weekly"),
        savedRow("2027-03-15", "weekly"),
        savedRow("2027-03-22", "weekly"),
      ])
      .run();

    expect(await readWeeks(app)).toEqual({ weeks: ["2027-03-01"] });
    await app.close();
  });
});

describe("GET /api/snapshots/weekly/:day", () => {
  it("gives the week in progress for any of its days, from saved days and live ones", async () => {
    const { app, db } = await buildTestApp({ now: () => NINE });
    db.insert(tasks)
      .values([
        { id: 1, title, day: "2027-03-09", position: 0, doneOn: "2027-03-09" },
        { id: 2, title: "Stretch", day: YESTERDAY, position: 0 },
        { id: 3, title: "Learn ten words", day: TODAY, position: 0, doneOn: TODAY },
        { id: 4, title, day: TOMORROW, position: 0 },
      ])
      .run();
    // The first read saves Tuesday, which is frozen, and carries Wednesday's task over to today.
    await readWeekly(app, TODAY);
    const deleted = await app.inject({ method: "DELETE", url: "/api/tasks/1" });
    expect(deleted.statusCode).toBe(204);
    // Monday is frozen with nothing saved, and Wednesday is open though it was saved.
    db.insert(tasks)
      .values({ id: 5, title, day: "2027-03-08", position: 0, doneOn: "2027-03-08" })
      .run();
    const counts = { planned: 0, done: 0, carriedOver: 0, movedByHand: 0, deliverablesFinished: 0 };
    db.insert(snapshots)
      .values({
        ...savedRow(YESTERDAY, "daily"),
        content: { counts, tasks: [], deliverablesFinished: [] },
      })
      .run();
    db.insert(workSessions)
      .values([
        { startedAt: at(8, 9), endedAt: at(8, 11) },
        { startedAt: at(11, 8), endedAt: null },
      ])
      .run();
    db.insert(stressRatings)
      .values({ level: 4, ratedAt: at(10, 14), note: "Tired" })
      .run();

    for (const day of ["2027-03-08", TODAY, "2027-03-14"]) {
      expect(await readWeekly(app, day)).toEqual({
        kind: "weekly",
        periodStart: "2027-03-08",
        isFrozen: false,
        freezesAt: new Date(2027, 2, 15, 12, 0).toISOString(),
        content: {
          counts: { planned: 5, done: 2, deliverablesFinished: 0 },
          days: [
            { day: "2027-03-08", planned: 0, done: 0 },
            { day: "2027-03-09", planned: 1, done: 1 },
            { day: YESTERDAY, planned: 1, done: 0 },
            { day: TODAY, planned: 2, done: 1 },
            { day: TOMORROW, planned: 1, done: 0 },
            { day: LATER, planned: 0, done: 0 },
            { day: "2027-03-14", planned: 0, done: 0 },
          ],
          deliverablesFinished: [],
          deliverablesMovedForward: [],
          deliverablesSlipped: [],
        },
        work: {
          days: [
            { day: "2027-03-08", workedMs: 2 * HOUR },
            { day: "2027-03-09", workedMs: 0 },
            { day: YESTERDAY, workedMs: 0 },
            { day: TODAY, workedMs: HOUR },
            { day: TOMORROW, workedMs: 0 },
            { day: LATER, workedMs: 0 },
            { day: "2027-03-14", workedMs: 0 },
          ],
          workedMs: 3 * HOUR,
          hoursTarget: null,
          ratings: [{ level: 4, ratedAt: at(10, 14), ...NOBODY }],
        },
      });
    }
    await app.close();
  });

  it("keeps the deliverables of a frozen day that are deleted since, and names others as they are now", async () => {
    const { app, db } = await buildTestApp({ now: () => NOON });
    db.insert(goals).values({ id: 1, title: "Run a marathon", targetDate: "2027-09-01" }).run();
    const deliverable = { goalId: 1, startDate: "2027-03-08", dueDate: "2027-03-20" };
    db.insert(deliverables)
      .values([
        { ...deliverable, id: 1, title: "A 10 km run", finishedOn: YESTERDAY },
        { ...deliverable, id: 2, title: "New shoes" },
        { ...deliverable, id: 3, title: "A half marathon" },
      ])
      .run();
    const done = { title, day: YESTERDAY, doneOn: YESTERDAY };
    db.insert(tasks)
      .values([
        { ...done, position: 0, deliverableId: 2 },
        { ...done, position: 1, deliverableId: 3 },
      ])
      .run();
    // The first read saves Wednesday, which is frozen from noon.
    await readWeekly(app, TODAY);

    for (const id of [1, 2]) {
      const deleted = await app.inject({ method: "DELETE", url: `/api/deliverables/${id}` });
      expect(deleted.statusCode).toBe(204);
    }
    const renamed = await app.inject({
      method: "PATCH",
      url: "/api/deliverables/3",
      payload: { title: "A fast half marathon" },
    });
    expect(renamed.statusCode).toBe(200);

    const { content } = await readWeekly(app, TODAY);
    expect(content.counts.deliverablesFinished).toBe(1);
    expect(content.deliverablesFinished).toEqual([
      { id: 1, title: "A 10 km run", finishedOn: YESTERDAY },
    ]);
    expect(content.deliverablesMovedForward).toEqual([
      { id: 2, title: "New shoes", tasksDone: 1 },
      { id: 3, title: "A fast half marathon", tasksDone: 1 },
      { id: 1, title: "A 10 km run", tasksDone: 0 },
    ]);
    await app.close();
  });

  it("gives last week until noon on Monday, though no job ran", async () => {
    const { app, db } = await buildTestApp({ now: () => new Date(2027, 2, 15, 11, 59, 59) });
    db.insert(tasks).values({ title, day: "2027-03-14", position: 0 }).run();

    for (const day of [YESTERDAY, "2027-03-14"]) {
      const week = await readWeekly(app, day);
      expect(week).toMatchObject({
        periodStart: "2027-03-08",
        isFrozen: false,
        freezesAt: new Date(2027, 2, 15, 12, 0).toISOString(),
        content: { counts: { planned: 1, done: 0 } },
      });
      expect(week.content.days[6]).toEqual({ day: "2027-03-14", planned: 1, done: 0 });
    }
    await app.close();
  });

  it("lists each deliverable that slipped so far once, by start date and then id", async () => {
    const { app, db } = await buildTestApp({ now: () => NINE });
    db.insert(goals)
      .values([
        { id: 1, title: "Run a marathon", targetDate: "2027-09-01" },
        {
          id: 2,
          title: "Learn the cello",
          targetDate: "2027-06-30",
          droppedAt: "2027-03-02T09:00:00.000Z",
        },
      ])
      .run();
    const early = { goalId: 1, startDate: "2027-03-01" };
    db.insert(deliverables)
      .values([
        { id: 1, goalId: 1, title, startDate: "2027-03-05", dueDate: YESTERDAY },
        { id: 2, title: "A 10 km run", ...early, dueDate: "2027-03-20" },
        { id: 3, title: "New shoes", ...early, dueDate: "2027-03-20" },
        { id: 4, title: "A half marathon", ...early, dueDate: "2027-03-16" },
        {
          id: 5,
          goalId: 2,
          title: "Play a scale",
          startDate: "2027-02-20",
          dueDate: "2027-03-08",
        },
      ])
      .run();
    // The newer change has the lower id.
    db.insert(deliverableDateChanges)
      .values([
        {
          deliverableId: 4,
          oldDate: TOMORROW,
          newDate: "2027-03-16",
          changedAt: new Date(2027, 2, 11, 8, 0).toISOString(),
        },
        {
          deliverableId: 4,
          oldDate: "2027-03-09",
          newDate: TOMORROW,
          changedAt: new Date(2027, 2, 10, 8, 0).toISOString(),
        },
      ])
      .run();
    const moved = await app.inject({
      method: "PATCH",
      url: "/api/deliverables/2",
      payload: { dueDate: "2027-03-27" },
    });
    expect(moved.statusCode).toBe(200);

    expect((await readWeekly(app, TODAY)).content.deliverablesSlipped).toEqual([
      { id: 5, title: "Play a scale", dueDateMoved: null, becameOverdueOn: "2027-03-09" },
      {
        id: 2,
        title: "A 10 km run",
        dueDateMoved: { from: "2027-03-20", to: "2027-03-27" },
        becameOverdueOn: null,
      },
      {
        id: 4,
        title: "A half marathon",
        dueDateMoved: { from: "2027-03-09", to: "2027-03-16" },
        becameOverdueOn: YESTERDAY,
      },
      { id: 1, title, dueDateMoved: null, becameOverdueOn: TODAY },
    ]);
    await app.close();
  });

  it.each<[string, "PATCH" | "POST", string, object?]>([
    ["moving one that became overdue", "PATCH", "1", { dueDate: "2027-03-22" }],
    ["moving one that was moved already", "PATCH", "2", { dueDate: "2027-04-01" }],
    ["moving one that hadn't slipped", "PATCH", "3", { dueDate: "2027-03-27" }],
    ["finishing one that became overdue", "POST", "1/finish"],
  ])(
    "keeps what slipped last week as it was on Monday morning: %s",
    async (_what, method, path, payload) => {
      const { app, db } = await buildTestApp({ now: () => new Date(2027, 2, 15, 11, 59) });
      db.insert(goals).values({ id: 1, title: "Run a marathon", targetDate: "2027-09-01" }).run();
      const common = { goalId: 1, startDate: "2027-03-01" };
      db.insert(deliverables)
        .values([
          { id: 1, title, ...common, dueDate: YESTERDAY },
          { id: 2, title: "A 10 km run", ...common, dueDate: "2027-03-25" },
          { id: 3, title: "New shoes", ...common, dueDate: "2027-03-20" },
        ])
        .run();
      db.insert(deliverableDateChanges)
        .values({
          deliverableId: 2,
          oldDate: "2027-03-20",
          newDate: "2027-03-25",
          changedAt: new Date(2027, 2, 9, 9, 0).toISOString(),
        })
        .run();
      const slipped = [
        { id: 1, title, dueDateMoved: null, becameOverdueOn: TODAY },
        {
          id: 2,
          title: "A 10 km run",
          dueDateMoved: { from: "2027-03-20", to: "2027-03-25" },
          becameOverdueOn: null,
        },
      ];
      const lastWeek = async () =>
        (await readWeekly(app, "2027-03-14")).content.deliverablesSlipped;
      expect(await lastWeek()).toEqual(slipped);

      const changed = await app.inject({ method, url: `/api/deliverables/${path}`, payload });
      expect(changed.statusCode).toBe(200);

      expect(await lastWeek()).toEqual(slipped);
      await app.close();
    },
  );

  it.each([
    ["next week", "2027-03-15", NINE],
    ["last week after Monday", "2027-03-07", NINE],
    ["last week from noon on Monday", "2027-03-14", new Date(2027, 2, 15, 12, 0)],
    ["the first week there is", "0000-01-01", NINE],
    ["the last week there is", "9999-12-31", NINE],
  ])("has no snapshot of %s", async (_what, day, now) => {
    const { app } = await buildTestApp({ now: () => now });
    const response = await app.inject({ method: "GET", url: `/api/snapshots/weekly/${day}` });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      error: "There is no snapshot of that week.",
      code: "not_found",
    });
    await app.close();
  });
});

describe("GET /api/snapshots/monthly", () => {
  it("lists the 1st of every month that has a monthly snapshot, newest first, and no other kind", async () => {
    const { app, db } = await buildTestApp({ now: () => NINE });
    db.insert(snapshots)
      .values([
        savedRow("2027-01-01", "monthly"),
        savedRow("2027-02-01", "monthly"),
        savedRow("2026-12-01", "monthly"),
        savedRow("2027-03-09", "daily"),
        savedRow("2027-03-01", "weekly"),
        savedRow("2026-10-01", "quarterly"),
      ])
      .run();

    expect(await readMonths(app)).toEqual({ months: ["2027-02-01", "2027-01-01", "2026-12-01"] });
    await app.close();
  });

  it("gives an empty list when no month has one", async () => {
    const { app } = await buildTestApp({ now: () => NINE });

    expect(await readMonths(app)).toEqual({ months: [] });
    await app.close();
  });

  it("leaves out a month that is open or to come, though it was saved", async () => {
    const { app, db } = await buildTestApp({ now: () => new Date(2027, 3, 1, 11, 59, 59) });
    db.insert(snapshots)
      .values([
        savedRow("2027-02-01", "monthly"),
        savedRow("2027-03-01", "monthly"),
        savedRow("2027-04-01", "monthly"),
        savedRow("2027-05-01", "monthly"),
      ])
      .run();

    expect(await readMonths(app)).toEqual({ months: ["2027-02-01"] });
    await app.close();
  });
});

describe("GET /api/snapshots/monthly/:day", () => {
  /** The work part of March when there was no work, no target and no rating. */
  const NO_WORK = {
    days: daysIn(periodOf("monthly", TODAY)).map((day) => ({ day, workedMs: 0 })),
    workedMs: 0,
    hoursTargets: ["2027-03-01", "2027-03-08", "2027-03-15", "2027-03-22", "2027-03-29"].map(
      (firstDay) => ({ firstDay, hoursPerWeek: null }),
    ),
    ratings: [],
  };

  it("gives the month in progress for any of its days, with what is due in it and how each goal stands, by date and then id", async () => {
    const { app, db } = await buildTestApp({ now: () => NINE });
    db.insert(goals)
      .values([
        { id: 3, title: "Write a book", targetDate: "2027-09-01" },
        { id: 1, title: "Run a marathon", targetDate: "2027-09-01" },
        {
          id: 2,
          title: "Learn the cello",
          targetDate: "2027-06-30",
          droppedAt: "2027-03-02T09:00:00.000Z",
        },
      ])
      .run();
    const run = { id: 1, title, dueDate: "2027-03-31", finishedOn: null };
    const scale = { id: 2, title: "Play a scale", dueDate: "2027-03-31", finishedOn: null };
    const shoes = { id: 3, title: "New shoes", dueDate: "2027-03-01", finishedOn: "2027-02-20" };
    const plan = { id: 4, title: "A plan", dueDate: "2027-03-05", finishedOn: "2027-03-09" };
    db.insert(deliverables)
      .values([
        { ...run, goalId: 1, startDate: "2027-03-05" },
        { ...scale, goalId: 2, startDate: "2027-03-01" },
        { ...shoes, goalId: 1, startDate: "2027-02-10" },
        { ...plan, goalId: 1, startDate: "2027-03-02" },
        { id: 5, title, goalId: 1, startDate: "2027-02-01", dueDate: "2027-02-28" },
        { id: 6, title, goalId: 1, startDate: "2027-03-01", dueDate: "2027-04-01" },
      ])
      .run();

    const standing = [
      {
        id: 2,
        title: "Learn the cello",
        targetDate: "2027-06-30",
        status: "dropped",
        progress: { finished: 0, total: 1 },
        pace: "on_pace",
      },
      {
        id: 1,
        title: "Run a marathon",
        targetDate: "2027-09-01",
        status: "active",
        progress: { finished: 2, total: 5 },
        pace: "off_pace",
      },
      {
        id: 3,
        title: "Write a book",
        targetDate: "2027-09-01",
        status: "active",
        progress: { finished: 0, total: 0 },
        pace: null,
      },
    ];

    for (const day of ["2027-03-01", TODAY, "2027-03-31"]) {
      expect(await readMonthly(app, day)).toEqual({
        kind: "monthly",
        periodStart: "2027-03-01",
        isFrozen: false,
        freezesAt: new Date(2027, 3, 1, 12, 0).toISOString(),
        content: {
          counts: { due: 4, delivered: 2 },
          deliverablesDue: [shoes, plan, run, scale],
          dueDatesMoved: [],
          goals: standing,
        },
        work: NO_WORK,
      });
    }

    const listed = await app.inject({ method: "GET", url: "/api/goals" });
    expect(listed.json()).toEqual(standing.map((goal) => expect.objectContaining(goal)));
    await app.close();
  });

  it("lists each deliverable whose due date was moved so far once, by start date and then id", async () => {
    const { app, db } = await buildTestApp({ now: () => NINE });
    db.insert(goals)
      .values([
        { id: 1, title: "Run a marathon", targetDate: "2027-09-01" },
        {
          id: 2,
          title: "Learn the cello",
          targetDate: "2027-06-30",
          droppedAt: "2027-03-02T09:00:00.000Z",
        },
      ])
      .run();
    db.insert(deliverables)
      .values([
        { id: 1, goalId: 1, title, startDate: "2027-03-05", dueDate: "2027-03-20" },
        {
          id: 2,
          goalId: 1,
          title: "A half marathon",
          startDate: "2027-03-01",
          dueDate: "2027-05-20",
        },
        { id: 3, goalId: 1, title: "New shoes", startDate: "2027-03-01", dueDate: "2027-03-25" },
        { id: 4, goalId: 2, title: "Play a scale", startDate: "2027-02-20", dueDate: "2027-03-30" },
        { id: 5, goalId: 1, title: "A plan", startDate: "2027-02-10", dueDate: "2027-03-15" },
      ])
      .run();
    for (const [id, dueDate] of [
      [1, "2027-03-27"],
      [2, "2027-05-27"],
      [3, "2027-03-18"],
      [4, "2027-04-06"],
    ]) {
      const moved = await app.inject({
        method: "PATCH",
        url: `/api/deliverables/${id}`,
        payload: { dueDate },
      });
      expect(moved.statusCode).toBe(200);
    }

    expect((await readMonthly(app, TODAY)).content.dueDatesMoved).toEqual([
      { id: 4, title: "Play a scale", from: "2027-03-30", to: "2027-04-06" },
      { id: 2, title: "A half marathon", from: "2027-05-20", to: "2027-05-27" },
      { id: 3, title: "New shoes", from: "2027-03-25", to: "2027-03-18" },
      { id: 1, title, from: "2027-03-20", to: "2027-03-27" },
    ]);
    await app.close();
  });

  it("gives last month until noon on the 1st, with zeros and empty lists when there was nothing", async () => {
    const { app } = await buildTestApp({ now: () => new Date(2027, 3, 1, 11, 59, 59) });

    for (const day of ["2027-03-01", "2027-03-31"]) {
      expect(await readMonthly(app, day)).toEqual({
        kind: "monthly",
        periodStart: "2027-03-01",
        isFrozen: false,
        freezesAt: new Date(2027, 3, 1, 12, 0).toISOString(),
        content: {
          counts: { due: 0, delivered: 0 },
          deliverablesDue: [],
          dueDatesMoved: [],
          goals: [],
        },
        work: NO_WORK,
      });
    }
    await app.close();
  });

  it.each<[string, "PATCH" | "POST", string, object | undefined, object[]]>([
    ["finishing a deliverable", "POST", "/api/deliverables/1/finish", undefined, []],
    [
      "moving its due date",
      "PATCH",
      "/api/deliverables/1",
      { dueDate: "2027-04-08" },
      [{ id: 1, title, from: "2027-03-20", to: "2027-04-08" }],
    ],
    ["dropping its goal", "POST", "/api/goals/1/drop", undefined, []],
    [
      "moving the goal's target date past another's",
      "PATCH",
      "/api/goals/1",
      { targetDate: "2027-11-01" },
      [],
    ],
  ])(
    "keeps last month as its last day ended: %s on the 1st",
    async (_what, method, url, payload, movedInApril) => {
      const { app, db } = await buildTestApp({ now: () => new Date(2027, 3, 1, 11, 59) });
      const marathon = { id: 1, title: "Run a marathon", targetDate: "2027-09-01" };
      const cello = { id: 2, title: "Learn the cello", targetDate: "2027-10-01" };
      db.insert(goals).values([marathon, cello]).run();
      const run = { id: 1, title, dueDate: "2027-03-20" };
      db.insert(deliverables)
        .values({ ...run, goalId: 1, startDate: "2027-03-01" })
        .run();
      db.insert(deliverableDateChanges)
        .values({
          deliverableId: 1,
          oldDate: "2027-03-13",
          newDate: "2027-03-20",
          changedAt: new Date(2027, 2, 10, 9, 0).toISOString(),
        })
        .run();
      const asItEnded = {
        counts: { due: 1, delivered: 0 },
        deliverablesDue: [{ ...run, finishedOn: null }],
        dueDatesMoved: [{ id: 1, title, from: "2027-03-13", to: "2027-03-20" }],
        goals: [
          {
            ...marathon,
            status: "active",
            progress: { finished: 0, total: 1 },
            pace: "off_pace",
          },
          { ...cello, status: "active", progress: { finished: 0, total: 0 }, pace: null },
        ],
      };
      expect((await readMonthly(app, "2027-03-31")).content).toEqual(asItEnded);

      const changed = await app.inject({ method, url, payload });
      expect(changed.statusCode).toBe(200);

      expect((await readMonthly(app, "2027-03-31")).content).toEqual(asItEnded);
      const april = await readMonthly(app, "2027-04-01");
      expect(april.content.dueDatesMoved).toEqual(movedInApril);
      await app.close();
    },
  );

  it.each([
    ["next month", "2027-04-01", NINE],
    ["last month after the 1st", "2027-02-28", NINE],
    ["last month from noon on the 1st", "2027-03-31", new Date(2027, 3, 1, 12, 0)],
    ["the first month there is", "0000-01-01", NINE],
    ["the last month there is", "9999-12-31", NINE],
  ])("has no snapshot of %s", async (_what, day, now) => {
    const { app } = await buildTestApp({ now: () => now });
    const response = await app.inject({ method: "GET", url: `/api/snapshots/monthly/${day}` });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      error: "There is no snapshot of that month.",
      code: "not_found",
    });
    await app.close();
  });
});

describe("GET /api/snapshots/quarterly", () => {
  it("lists the first day of every quarter that has a quarterly snapshot, newest first, and no other kind", async () => {
    const { app, db } = await buildTestApp({ now: () => new Date(2027, 0, 1, 12, 0) });
    db.insert(snapshots)
      .values([
        savedRow("2026-07-01", "quarterly"),
        savedRow("2026-10-01", "quarterly"),
        savedRow("2026-04-01", "quarterly"),
        // In a frozen quarter, so that only their kind keeps them out.
        savedRow("2026-12-31", "daily"),
        savedRow("2026-12-21", "weekly"),
        savedRow("2026-12-01", "monthly"),
      ])
      .run();

    expect(await readQuarters(app)).toEqual({
      quarters: ["2026-10-01", "2026-07-01", "2026-04-01"],
    });
    await app.close();
  });

  it("gives an empty list when no quarter has one", async () => {
    const { app } = await buildTestApp({ now: () => NINE });

    expect(await readQuarters(app)).toEqual({ quarters: [] });
    await app.close();
  });

  it("leaves out a quarter that is open or to come, though it was saved", async () => {
    const { app, db } = await buildTestApp({ now: () => new Date(2027, 3, 1, 11, 59, 59) });
    db.insert(snapshots)
      .values([
        savedRow("2026-10-01", "quarterly"),
        savedRow("2027-01-01", "quarterly"),
        savedRow("2027-04-01", "quarterly"),
        savedRow("2027-07-01", "quarterly"),
      ])
      .run();

    expect(await readQuarters(app)).toEqual({ quarters: ["2026-10-01"] });
    await app.close();
  });
});

describe("GET /api/snapshots/quarterly/:day", () => {
  const LAST_DAY = "2027-03-31";
  const LAST_MINUTE = new Date(2027, 3, 1, 11, 59);
  const FREEZES_AT = new Date(2027, 3, 1, 12, 0);

  it.each([
    ["the quarter in progress by its first day", "2027-01-01", NINE],
    ["the quarter in progress by its last day", LAST_DAY, NINE],
    ["last quarter in the last minute before it freezes", LAST_DAY, LAST_MINUTE],
  ])("gives %s", async (_what, day, now) => {
    const { app } = await buildTestApp({ now: () => now });

    expect(await readQuarterly(app, day)).toEqual({
      kind: "quarterly",
      periodStart: "2027-01-01",
      isFrozen: false,
      freezesAt: FREEZES_AT.toISOString(),
      content: {
        counts: { achieved: 0, missed: 0, dropped: 0, active: 0, changed: 0 },
        goals: [],
      },
    });
    await app.close();
  });

  it("gives how each goal stands so far, by target date and then id", async () => {
    const { app, db } = await buildTestApp({ now: () => NINE });
    db.insert(goals)
      .values([
        { id: 1, title: "Run a marathon", targetDate: "2027-09-01" },
        { id: 5, title: "Read ten books", targetDate: "2027-06-01" },
        { id: 2, title: "Speak Spanish", targetDate: "2027-06-01" },
        { id: 3, title: "Swim 1 km", targetDate: "2027-03-05" },
        { id: 4, title: "Bake bread", targetDate: "2027-03-20", achievedOn: "2027-02-10" },
        { id: 6, title: "Play a song", targetDate: "2027-07-15" },
      ])
      .run();
    // The newer change has the lower id.
    db.insert(goalDateChanges)
      .values([
        {
          goalId: 6,
          oldDate: "2027-05-15",
          newDate: "2027-07-15",
          changedAt: new Date(2027, 2, 10, 8, 0).toISOString(),
        },
        {
          goalId: 6,
          oldDate: "2027-04-15",
          newDate: "2027-05-15",
          changedAt: new Date(2027, 2, 1, 8, 0).toISOString(),
        },
      ])
      .run();
    const dates = { startDate: "2026-12-01", dueDate: "2027-05-20" };
    db.insert(deliverables)
      .values([
        { goalId: 5, title: "Read two books", ...dates, finishedOn: "2026-12-31" },
        { goalId: 4, title: "Buy a stone", ...dates, finishedOn: "2027-02-10" },
        { goalId: 5, title: "Read five books", ...dates, finishedOn: "2027-02-10" },
        { goalId: 5, title: "Read the rest", ...dates },
      ])
      .run();
    const added = await app.inject({
      method: "POST",
      url: "/api/deliverables",
      payload: { goalId: 6, title: "Learn the chords", startDate: TODAY, dueDate: "2027-05-20" },
    });
    expect(added.statusCode).toBe(201);
    const dropped = await app.inject({ method: "POST", url: "/api/goals/2/drop" });
    expect(dropped.statusCode).toBe(200);
    const moved = await app.inject({
      method: "PATCH",
      url: "/api/goals/1",
      payload: { targetDate: "2027-10-01" },
    });
    expect(moved.statusCode).toBe(200);

    expect((await readQuarterly(app, TODAY)).content).toEqual({
      counts: { achieved: 1, missed: 1, dropped: 1, active: 3, changed: 2 },
      goals: [
        {
          id: 3,
          title: "Swim 1 km",
          targetDate: "2027-03-05",
          status: "missed",
          endedOn: "2027-03-05",
          targetDateChanged: null,
          progressAtStart: { finished: 0, total: 0 },
          progressAtEnd: { finished: 0, total: 0 },
        },
        {
          id: 4,
          title: "Bake bread",
          targetDate: "2027-03-20",
          status: "achieved",
          endedOn: "2027-02-10",
          targetDateChanged: null,
          progressAtStart: { finished: 0, total: 1 },
          progressAtEnd: { finished: 1, total: 1 },
        },
        {
          id: 2,
          title: "Speak Spanish",
          targetDate: "2027-06-01",
          status: "dropped",
          endedOn: TODAY,
          targetDateChanged: null,
          progressAtStart: { finished: 0, total: 0 },
          progressAtEnd: { finished: 0, total: 0 },
        },
        {
          id: 5,
          title: "Read ten books",
          targetDate: "2027-06-01",
          status: "active",
          endedOn: null,
          targetDateChanged: null,
          progressAtStart: { finished: 1, total: 3 },
          progressAtEnd: { finished: 2, total: 3 },
        },
        {
          id: 6,
          title: "Play a song",
          targetDate: "2027-07-15",
          status: "active",
          endedOn: null,
          targetDateChanged: { from: "2027-04-15", to: "2027-07-15" },
          progressAtStart: { finished: 0, total: 1 },
          progressAtEnd: { finished: 0, total: 1 },
        },
        {
          id: 1,
          title: "Run a marathon",
          targetDate: "2027-10-01",
          status: "active",
          endedOn: null,
          targetDateChanged: { from: "2027-09-01", to: "2027-10-01" },
          progressAtStart: { finished: 0, total: 0 },
          progressAtEnd: { finished: 0, total: 0 },
        },
      ],
    });
    await app.close();
  });

  it("counts a deliverable finished on the first day of this quarter in this one and not in the last", async () => {
    const { app, db } = await buildTestApp({ now: () => LAST_MINUTE });
    db.insert(goals).values({ id: 1, title: "Run a marathon", targetDate: "2027-09-01" }).run();
    const run = { goalId: 1, title, startDate: "2027-03-01", dueDate: "2027-05-20" };
    db.insert(deliverables)
      .values([
        { id: 1, ...run },
        { id: 2, ...run },
      ])
      .run();
    const finished = await app.inject({ method: "POST", url: "/api/deliverables/1/finish" });
    expect(finished.statusCode).toBe(200);

    expect((await readQuarterly(app, LAST_DAY)).content.goals).toEqual([
      expect.objectContaining({
        progressAtStart: { finished: 0, total: 2 },
        progressAtEnd: { finished: 0, total: 2 },
      }),
    ]);
    expect((await readQuarterly(app, "2027-04-01")).content.goals).toEqual([
      expect.objectContaining({
        progressAtStart: { finished: 0, total: 2 },
        progressAtEnd: { finished: 1, total: 2 },
      }),
    ]);
    await app.close();
  });

  it.each<[string, "PATCH" | "POST", string, object?]>([
    ["achieving a missed one", "POST", "deliverables/1/finish"],
    ["dropping an active one", "POST", "goals/2/drop"],
    ["moving a missed one", "PATCH", "goals/1", { targetDate: "2027-08-01" }],
    ["moving one that was moved already", "PATCH", "goals/3", { targetDate: "2027-09-01" }],
  ])(
    "keeps the goals of last quarter as they were at its end: %s",
    async (_what, method, path, payload) => {
      const { app, db } = await buildTestApp({ now: () => LAST_MINUTE });
      db.insert(goals)
        .values([
          { id: 1, title: "Run a marathon", targetDate: LAST_DAY },
          { id: 2, title: "Speak Spanish", targetDate: "2027-06-01" },
          { id: 3, title: "Play a song", targetDate: "2027-07-01" },
        ])
        .run();
      db.insert(deliverables)
        .values({ id: 1, goalId: 1, title, startDate: "2027-03-01", dueDate: "2027-03-20" })
        .run();
      db.insert(goalDateChanges)
        .values({
          goalId: 3,
          oldDate: "2027-05-01",
          newDate: "2027-07-01",
          changedAt: NINE.toISOString(),
        })
        .run();
      const content = {
        counts: { achieved: 0, missed: 1, dropped: 0, active: 2, changed: 1 },
        goals: [
          {
            id: 1,
            title: "Run a marathon",
            targetDate: LAST_DAY,
            status: "missed",
            endedOn: LAST_DAY,
            targetDateChanged: null,
            progressAtStart: { finished: 0, total: 1 },
            progressAtEnd: { finished: 0, total: 1 },
          },
          {
            id: 2,
            title: "Speak Spanish",
            targetDate: "2027-06-01",
            status: "active",
            endedOn: null,
            targetDateChanged: null,
            progressAtStart: { finished: 0, total: 0 },
            progressAtEnd: { finished: 0, total: 0 },
          },
          {
            id: 3,
            title: "Play a song",
            targetDate: "2027-07-01",
            status: "active",
            endedOn: null,
            targetDateChanged: { from: "2027-05-01", to: "2027-07-01" },
            progressAtStart: { finished: 0, total: 0 },
            progressAtEnd: { finished: 0, total: 0 },
          },
        ],
      };
      expect((await readQuarterly(app, LAST_DAY)).content).toEqual(content);

      const changed = await app.inject({ method, url: `/api/${path}`, payload });
      expect(changed.statusCode).toBe(200);

      expect((await readQuarterly(app, LAST_DAY)).content).toEqual(content);
      await app.close();
    },
  );

  it.each([
    ["next quarter", "2027-04-01", NINE],
    ["last quarter from noon on the first day of this one", LAST_DAY, FREEZES_AT],
    ["the quarter before last", "2026-12-31", LAST_MINUTE],
    ["the first quarter there is", "0000-01-01", NINE],
    ["the last quarter there is", "9999-12-31", NINE],
  ])("has no snapshot of %s", async (_what, day, now) => {
    const { app } = await buildTestApp({ now: () => now });
    const response = await app.inject({ method: "GET", url: `/api/snapshots/quarterly/${day}` });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      error: "There is no snapshot of that quarter.",
      code: "not_found",
    });
    await app.close();
  });
});

it.each(["daily", "weekly", "monthly", "quarterly"])(
  "GET /api/snapshots/%s/:day refuses a day that isn't real",
  async (kind) => {
    const { app } = await buildTestApp();
    const response = await app.inject({ method: "GET", url: `/api/snapshots/${kind}/2027-02-31` });

    expect(response.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(response.json()).code).toBe("invalid_input");
    await app.close();
  },
);

describe("a frozen day", () => {
  const LAST_MINUTE = new Date(2027, 2, 11, 11, 59);

  /** The app with a clock that can be set, and work done and left unfinished yesterday. */
  async function appWithYesterday() {
    let moment = LAST_MINUTE;
    const { app, db } = await buildTestApp({ now: () => moment });
    db.insert(goals)
      .values([
        { id: 1, title: "Run a marathon", targetDate: "2027-09-01" },
        { id: 2, title: "Speak Spanish", targetDate: "2027-12-01" },
      ])
      .run();
    const dates = { startDate: "2027-03-08", dueDate: "2027-03-20" };
    db.insert(deliverables)
      .values([
        { id: 1, goalId: 1, title: "A 10 km run", ...dates, finishedOn: YESTERDAY },
        { id: 2, goalId: 1, title: "A half marathon", ...dates },
      ])
      .run();
    db.insert(tasks)
      .values([
        { id: 1, title, day: YESTERDAY, position: 0, doneOn: YESTERDAY, deliverableId: 1 },
        { id: 2, title: "Stretch", day: YESTERDAY, position: 1 },
        { id: 3, title: "Learn ten words", day: TODAY, position: 0, doneOn: TODAY },
      ])
      .run();
    const savedYesterday = () =>
      db
        .select()
        .from(snapshots)
        .all()
        .filter(({ kind, periodStart }) => kind === "daily" && periodStart === YESTERDAY);
    const setClock = (to: Date) => {
      moment = to;
    };
    return { app, savedYesterday, setClock };
  }

  it.each([
    ["at noon", NOON],
    ["days late", new Date(2027, 2, 14, 9, 0)],
  ])("is given as it was saved, though no job ran: %s", async (_what, now) => {
    const { app, savedYesterday, setClock } = await appWithYesterday();
    const live = await readDaily(app, YESTERDAY);
    expect(live).toMatchObject({
      isFrozen: false,
      content: { counts: { planned: 2, done: 1, carriedOver: 1, deliverablesFinished: 1 } },
    });
    setClock(now);

    expect(await readDaily(app, YESTERDAY)).toEqual({
      ...live,
      isFrozen: true,
      freezesAt: NOON.toISOString(),
    });
    expect(savedYesterday()).toEqual([
      expect.objectContaining({ frozenAt: NOON.toISOString(), content: live.content }),
    ]);

    const url = "/api/snapshots/daily/2027-03-09";
    const before = await app.inject({ method: "GET", url });
    expect(before.statusCode).toBe(404);
    await app.close();
  });

  it("is in the list of days from noon, though no job ran", async () => {
    const { app, setClock } = await appWithYesterday();
    expect(await readDays(app)).toEqual({ days: [] });

    setClock(NOON);
    expect(await readDays(app)).toEqual({ days: [YESTERDAY] });

    setClock(new Date(2027, 2, 14, 9, 0));
    expect(await readDays(app)).toEqual({ days: [TOMORROW, TODAY, YESTERDAY] });
    await app.close();
  });

  const dates = { startDate: TODAY, dueDate: LATER };

  it.each<[string, "GET" | "POST" | "PATCH" | "DELETE", string, object?]>([
    ["renaming a task", "PATCH", "tasks/1", { title: "Run 6 km" }],
    ["moving a task to another day", "PATCH", "tasks/2", { day: LATER }],
    ["deleting a task", "DELETE", "tasks/1"],
    ["renaming a deliverable", "PATCH", "deliverables/1", { title: "A 12 km run" }],
    ["moving a deliverable to another goal", "PATCH", "deliverables/1", { goalId: 2 }],
    ["moving a deliverable's due date", "PATCH", "deliverables/1", { dueDate: "2027-03-25" }],
    ["deleting a deliverable", "DELETE", "deliverables/1"],
    ["renaming a goal", "PATCH", "goals/1", { title: "Run two marathons" }],
    ["moving a goal's target date", "PATCH", "goals/1", { targetDate: "2027-10-01" }],
    ["deleting a goal", "DELETE", "goals/1"],
    ["creating a task", "POST", "tasks", { title, day: TODAY }],
    ["reordering tasks", "POST", "tasks/reorder", { day: TODAY, taskIds: [2, 3] }],
    ["completing a task", "POST", "tasks/2/complete"],
    ["reopening a task", "POST", "tasks/3/reopen"],
    ["creating a deliverable", "POST", "deliverables", { title, goalId: 1, ...dates }],
    ["finishing a deliverable", "POST", "deliverables/2/finish"],
    ["reopening a deliverable", "POST", "deliverables/1/reopen"],
    ["creating a goal", "POST", "goals", { title, targetDate: LATER }],
    ["dropping a goal", "POST", "goals/1/drop"],
    ["restoring a goal", "POST", "goals/1/restore"],
    ["listing tasks", "GET", `tasks?day=${TODAY}`],
    ["reading a day's list", "GET", `days/${YESTERDAY}`],
    ["reading a deliverable", "GET", "deliverables/1"],
    ["exporting", "GET", "export"],
  ])(
    "is saved before anything else from noon, though no job ran, and stays as it was: %s",
    async (_what, method, path, payload) => {
      const { app, savedYesterday, setClock } = await appWithYesterday();
      const live = await readDaily(app, YESTERDAY);
      setClock(NOON);

      const response = await app.inject({ method, url: `/api/${path}`, payload });
      expect(Math.floor(response.statusCode / 100)).toBe(2);

      expect(savedYesterday()).toHaveLength(1);
      expect(await readDaily(app, YESTERDAY)).toEqual({ ...live, isFrozen: true });
      await app.close();
    },
  );

  it("is known from the clock: a day that is open again is live, though it was saved", async () => {
    const { app, db } = await buildTestApp({ now: () => NINE });
    db.insert(tasks).values({ title, day: YESTERDAY, position: 0, doneOn: YESTERDAY }).run();
    const counts = { planned: 0, done: 0, carriedOver: 0, movedByHand: 0, deliverablesFinished: 0 };
    db.insert(snapshots)
      .values({
        kind: "daily",
        periodStart: YESTERDAY,
        frozenAt: NOON.toISOString(),
        content: { counts, tasks: [], deliverablesFinished: [] },
      })
      .run();

    expect(await readDaily(app, YESTERDAY)).toMatchObject({
      isFrozen: false,
      content: { counts: { planned: 1, done: 1 }, tasks: [{ id: 1, title, state: "done" }] },
    });
    await app.close();
  });
});

describe("a frozen week", () => {
  const MONDAY = "2027-03-08";
  const SUNDAY = "2027-03-14";
  const NEXT_MONDAY = "2027-03-15";
  const LAST_MINUTE = new Date(2027, 2, 15, 11, 59);
  const MONDAY_NOON = new Date(2027, 2, 15, 12, 0);

  /** The work part of the week that `appWithLastWeek` makes. */
  const WORK = {
    days: [
      { day: MONDAY, workedMs: 3.5 * HOUR },
      { day: "2027-03-09", workedMs: 0 },
      { day: YESTERDAY, workedMs: 0 },
      { day: TODAY, workedMs: 0 },
      { day: TOMORROW, workedMs: 0 },
      { day: LATER, workedMs: 0 },
      { day: SUNDAY, workedMs: 2 * HOUR },
    ],
    workedMs: 5.5 * HOUR,
    hoursTarget: 36,
    ratings: [
      {
        level: 4,
        ratedAt: at(10, 14, 20),
        adding: [
          { id: 1, name: "Work" },
          { id: 9, name: "Commute" },
        ],
        relieving: [{ id: 2, name: "Training" }],
      },
      { level: 2, ratedAt: at(14, 17), ...NOBODY },
    ],
  };

  /**
   * The app with a clock that can be set, and a week of work that has just ended. Each
   * of its lists names the first deliverable, which was finished after its due date. Its
   * last session goes on into the next week, which has a rating and a target of its own.
   * One rating names three contributors, and one of those is removed since.
   */
  async function appWithLastWeek() {
    let moment = LAST_MINUTE;
    const { app, db } = await buildTestApp({ now: () => moment });
    db.insert(goals)
      .values([
        { id: 1, title: "Run a marathon", targetDate: "2027-09-01" },
        { id: 2, title: "Speak Spanish", targetDate: "2027-12-01" },
      ])
      .run();
    const common = { goalId: 1, startDate: MONDAY };
    db.insert(deliverables)
      .values([
        { id: 1, title: "A 10 km run", ...common, dueDate: YESTERDAY, finishedOn: SUNDAY },
        { id: 2, title: "A half marathon", ...common, dueDate: "2027-03-20" },
      ])
      .run();
    db.insert(tasks)
      .values([
        { id: 1, title, day: MONDAY, position: 0, doneOn: MONDAY, deliverableId: 1 },
        { id: 2, title: "Stretch", day: SUNDAY, position: 0 },
        { id: 3, title: "Learn ten words", day: NEXT_MONDAY, position: 0, doneOn: NEXT_MONDAY },
      ])
      .run();
    db.insert(workSessions)
      .values([
        { id: 1, startedAt: at(8, 9), endedAt: at(8, 12, 30) },
        { id: 2, startedAt: at(14, 22), endedAt: at(15, 1, 30) },
      ])
      .run();
    db.insert(hoursTargets)
      .values([
        { hoursPerWeek: 36, appliesFrom: MONDAY },
        { hoursPerWeek: 40, appliesFrom: NEXT_MONDAY },
      ])
      .run();
    db.insert(stressRatings)
      .values([
        { id: 1, level: 2, ratedAt: at(14, 17), note: null },
        { id: 2, level: 4, ratedAt: at(10, 14, 20), note: "Three calls in a row" },
        { id: 3, level: 5, ratedAt: at(15, 9), note: null },
      ])
      .run();
    // Beside the eight that the migration puts in.
    db.insert(stressContributors)
      .values({ id: 9, name: "Commute", removedAt: at(12, 9) })
      .run();
    db.insert(stressRatingContributors)
      .values([
        { ratingId: 2, contributorId: 9, side: "adding" },
        { ratingId: 2, contributorId: 1, side: "adding" },
        { ratingId: 2, contributorId: 2, side: "relieving" },
      ])
      .run();
    const saved = () => db.select().from(snapshots).all();
    const savedWeeks = () => saved().filter(({ kind }) => kind === "weekly");
    const savedWork = () => db.select().from(workSnapshots).all();
    const setClock = (to: Date) => {
      moment = to;
    };
    return { app, db, saved, savedWeeks, savedWork, setClock };
  }

  it.each([
    ["at noon", MONDAY_NOON],
    ["days late", new Date(2027, 2, 17, 9, 0)],
  ])("is given as it was saved, though no job ran: %s", async (_what, now) => {
    const { app, db, savedWeeks, savedWork, setClock } = await appWithLastWeek();
    const live = await readWeekly(app, SUNDAY);
    expect(live.work).toEqual(WORK);
    expect(savedWork()).toEqual([]);
    const run = { id: 1, title: "A 10 km run" };
    expect(live).toMatchObject({
      isFrozen: false,
      content: {
        counts: { planned: 2, done: 1, deliverablesFinished: 1 },
        deliverablesFinished: [{ ...run, finishedOn: SUNDAY }],
        deliverablesMovedForward: [{ ...run, tasksDone: 1 }],
        deliverablesSlipped: [{ ...run, dueDateMoved: null, becameOverdueOn: TODAY }],
      },
    });
    expect(savedWeeks()).toEqual([]);
    setClock(now);

    for (const day of [MONDAY, SUNDAY]) {
      expect(await readWeekly(app, day)).toEqual({ ...live, isFrozen: true });
    }
    expect(savedWeeks()).toEqual([
      expect.objectContaining({
        periodStart: MONDAY,
        frozenAt: MONDAY_NOON.toISOString(),
        content: live.content,
      }),
    ]);
    // The work is in a row of its own, with no note, and the plans have nothing of it.
    expect(savedWork()).toEqual([
      {
        id: 1,
        kind: "weekly",
        periodStart: MONDAY,
        frozenAt: MONDAY_NOON.toISOString(),
        content: WORK,
      },
    ]);
    expect(findPeriodSnapshot(db, "weekly", MONDAY)).toEqual(live.content);

    const url = "/api/snapshots/weekly/2027-03-07";
    const before = await app.inject({ method: "GET", url });
    expect(before.statusCode).toBe(404);
    expect(before.json().error).toBe("There is no snapshot of that week.");
    await app.close();
  });

  it("has no work part when its snapshot was saved with none", async () => {
    const { app, db, setClock } = await appWithLastWeek();
    setClock(MONDAY_NOON);
    const frozen = await readWeekly(app, SUNDAY);
    db.delete(workSnapshots).run();

    expect(await readWeekly(app, SUNDAY)).toEqual({ ...frozen, work: null });
    await app.close();
  });

  it("gives ratings with no contributors when they were saved before those were kept", async () => {
    const { app, db, savedWork, setClock } = await appWithLastWeek();
    setClock(MONDAY_NOON);
    const frozen = await readWeekly(app, SUNDAY);
    const ratings = WORK.ratings.map(({ level, ratedAt }) => ({ level, ratedAt }));
    const content = { ...WORK, ratings };
    db.update(workSnapshots).set({ content }).run();

    expect(await readWeekly(app, SUNDAY)).toEqual({
      ...frozen,
      work: { ...WORK, ratings: ratings.map((rating) => ({ ...rating, ...NOBODY })) },
    });
    expect(savedWork().map((row) => row.content)).toEqual([content]);
    await app.close();
  });

  it("counts a session that still ran when it froze up to its last midnight, whenever that ends", async () => {
    const { app, db, savedWork, setClock } = await appWithLastWeek();
    db.delete(workSessions).run();
    db.insert(workSessions)
      .values({ startedAt: at(14, 21), endedAt: null })
      .run();
    setClock(MONDAY_NOON);

    const ended = await app.inject({ method: "POST", url: "/api/work-sessions/clock-out" });
    expect(ended.statusCode).toBe(200);

    expect(savedWork()).toHaveLength(1);
    const { work } = await readWeekly(app, SUNDAY);
    expect(work.days[6]).toEqual({ day: SUNDAY, workedMs: 3 * HOUR });
    expect(work.workedMs).toBe(3 * HOUR);
    await app.close();
  });

  it("is in the list of weeks from noon on Monday, though no job ran", async () => {
    const { app, setClock } = await appWithLastWeek();
    expect(await readWeeks(app)).toEqual({ weeks: [] });

    setClock(MONDAY_NOON);
    expect(await readWeeks(app)).toEqual({ weeks: [MONDAY] });

    setClock(new Date(2027, 2, 29, 12, 0));
    expect(await readWeeks(app)).toEqual({ weeks: ["2027-03-22", NEXT_MONDAY, MONDAY] });
    await app.close();
  });

  it("has the sums of its seven days, also of a task deleted after its day froze", async () => {
    let moment = NINE;
    const { app, db } = await buildTestApp({ now: () => moment });
    db.insert(goals).values({ id: 1, title: "Run a marathon", targetDate: "2027-09-01" }).run();
    db.insert(deliverables)
      .values({
        goalId: 1,
        title: "A 10 km run",
        startDate: MONDAY,
        dueDate: "2027-03-20",
        finishedOn: YESTERDAY,
      })
      .run();
    db.insert(tasks)
      .values([
        { id: 1, title, day: MONDAY, position: 0, doneOn: MONDAY },
        { id: 2, title, day: "2027-03-09", position: 0, doneOn: "2027-03-09" },
        { id: 3, title: "Stretch", day: TOMORROW, position: 0 },
      ])
      .run();
    const deleted = await app.inject({ method: "DELETE", url: "/api/tasks/2" });
    expect(deleted.statusCode).toBe(204);
    moment = MONDAY_NOON;

    const { isFrozen, content } = await readWeekly(app, SUNDAY);
    expect(isFrozen).toBe(true);
    const sums = { planned: 0, done: 0, deliverablesFinished: 0 };
    for (const { day } of content.days) {
      const { counts } = (await readDaily(app, day)).content;
      sums.planned += counts.planned;
      sums.done += counts.done;
      sums.deliverablesFinished += counts.deliverablesFinished;
    }
    expect(content.days).toHaveLength(7);
    expect(content.counts).toEqual(sums);
    expect(sums).toEqual({ planned: 5, done: 2, deliverablesFinished: 1 });
    await app.close();
  });

  it.each<[string, "POST" | "PATCH" | "DELETE", string, object?]>([
    ["renaming a task", "PATCH", "tasks/1", { title: "Run 6 km" }],
    ["moving a task to another day", "PATCH", "tasks/2", { day: "2027-03-17" }],
    ["completing a task", "POST", "tasks/2/complete"],
    // One done in the week can't be reopened any more.
    ["reopening a task", "POST", "tasks/3/reopen"],
    ["deleting a task", "DELETE", "tasks/1"],
    ["renaming a deliverable", "PATCH", "deliverables/1", { title: "A 12 km run" }],
    ["moving a deliverable to another goal", "PATCH", "deliverables/1", { goalId: 2 }],
    ["moving a deliverable's due date", "PATCH", "deliverables/1", { dueDate: "2027-03-25" }],
    ["finishing a deliverable", "POST", "deliverables/2/finish"],
    ["reopening a deliverable", "POST", "deliverables/1/reopen"],
    ["deleting a deliverable", "DELETE", "deliverables/1"],
    ["renaming a goal", "PATCH", "goals/1", { title: "Run two marathons" }],
    ["moving a goal's target date", "PATCH", "goals/1", { targetDate: "2027-10-01" }],
    ["dropping a goal", "POST", "goals/1/drop"],
    ["restoring a goal", "POST", "goals/1/restore"],
    ["deleting a goal", "DELETE", "goals/1"],
    ["adding a session", "POST", "work-sessions", { startedAt: at(9, 9), endedAt: at(9, 10) }],
    ["editing a session", "PATCH", "work-sessions/1", { endedAt: at(8, 11) }],
    ["deleting a session", "DELETE", "work-sessions/1"],
    ["clocking in", "POST", "work-sessions/clock-in"],
    ["rating stress", "POST", "stress-ratings", { level: 3 }],
    ["editing a rating", "PATCH", "stress-ratings/1", { level: 5 }],
    ["deleting a rating", "DELETE", "stress-ratings/1"],
    ["renaming a contributor", "PATCH", "stress-contributors/1", { name: "Office" }],
    ["removing a contributor", "DELETE", "stress-contributors/1"],
    ["putting a contributor back", "POST", "stress-contributors", { name: "COMMUTE" }],
  ])(
    "is saved before a change from noon, though no job ran, and stays as it was: %s",
    async (_what, method, path, payload) => {
      const { app, savedWeeks, savedWork, setClock } = await appWithLastWeek();
      const live = await readWeekly(app, SUNDAY);
      setClock(MONDAY_NOON);

      const response = await app.inject({ method, url: `/api/${path}`, payload });
      expect(Math.floor(response.statusCode / 100)).toBe(2);

      expect(savedWeeks()).toHaveLength(1);
      expect(savedWork()).toHaveLength(1);
      expect(await readWeekly(app, SUNDAY)).toEqual({ ...live, isFrozen: true });
      await app.close();
    },
  );

  it.each(["POST", "PUT", "PATCH", "DELETE"] as const)(
    "has no route that changes or deletes it: %s",
    async (method) => {
      const { app, saved, savedWeeks, setClock } = await appWithLastWeek();
      setClock(MONDAY_NOON);
      await readWeekly(app, SUNDAY);
      expect(savedWeeks()).toHaveLength(1);
      const before = saved();

      const url = `/api/snapshots/weekly/${SUNDAY}`;
      const payload = method === "DELETE" ? undefined : { content: {} };
      const response = await app.inject({ method, url, payload });

      expect(response.statusCode).toBe(404);
      expect(saved()).toEqual(before);
      await app.close();
    },
  );

  it("is known from the clock: a week that is open again is live, and one to come has none, though it was saved", async () => {
    const { app, savedWeeks, setClock } = await appWithLastWeek();
    setClock(MONDAY_NOON);
    await readWeekly(app, SUNDAY);
    expect(savedWeeks()).toHaveLength(1);

    setClock(LAST_MINUTE);
    const renamed = await app.inject({
      method: "PATCH",
      url: "/api/deliverables/1",
      payload: { title: "A 12 km run" },
    });
    expect(renamed.statusCode).toBe(200);
    expect(await readWeekly(app, SUNDAY)).toMatchObject({
      isFrozen: false,
      content: { deliverablesFinished: [{ id: 1, title: "A 12 km run" }] },
    });

    setClock(new Date(2027, 2, 7, 9, 0));
    const url = `/api/snapshots/weekly/${SUNDAY}`;
    expect((await app.inject({ method: "GET", url })).statusCode).toBe(404);
    await app.close();
  });
});

describe("a frozen month", () => {
  const FIRST_DAY = "2027-03-01";
  const LAST_DAY = "2027-03-31";
  const APRIL_1 = "2027-04-01";
  const LAST_MINUTE = new Date(2027, 3, 1, 11, 59);
  const FREEZES_AT = new Date(2027, 3, 1, 12, 0);

  /** The app with a clock that can be set, and what reads the snapshots that are saved. */
  async function appWithClock(start: Date) {
    let moment = start;
    const { app, db } = await buildTestApp({ now: () => moment });
    const saved = () => db.select().from(snapshots).all();
    const savedMonths = () => saved().filter(({ kind }) => kind === "monthly");
    const setClock = (to: Date) => {
      moment = to;
    };
    return { app, db, saved, savedMonths, setClock };
  }

  /** The app in the last minute before March freezes, with work and goals in March. */
  async function appWithLastMonth() {
    const { db, ...rest } = await appWithClock(LAST_MINUTE);
    db.insert(goals)
      .values([
        { id: 1, title: "Run a marathon", targetDate: "2027-09-01" },
        { id: 2, title: "Speak Spanish", targetDate: "2027-12-01" },
        {
          id: 3,
          title: "Learn the cello",
          targetDate: "2027-10-01",
          droppedAt: new Date(2027, 2, 20, 9, 0).toISOString(),
        },
      ])
      .run();
    const common = { goalId: 1, startDate: FIRST_DAY };
    db.insert(deliverables)
      .values([
        { id: 1, title: "A 10 km run", ...common, dueDate: YESTERDAY, finishedOn: LAST_DAY },
        { id: 2, title: "A half marathon", ...common, dueDate: "2027-04-20" },
      ])
      .run();
    db.insert(tasks)
      .values([
        { id: 1, title, day: FIRST_DAY, position: 0, doneOn: FIRST_DAY, deliverableId: 1 },
        { id: 2, title: "Stretch", day: LAST_DAY, position: 0 },
        { id: 3, title: "Learn ten words", day: APRIL_1, position: 0, doneOn: APRIL_1 },
      ])
      .run();
    return rest;
  }

  it.each([
    ["at noon", FREEZES_AT],
    ["days late", new Date(2027, 3, 5, 9, 0)],
  ])("is given as it was saved, though no job ran: %s", async (_what, now) => {
    const { app, savedMonths, setClock } = await appWithLastMonth();
    const live = await readMonthly(app, LAST_DAY);
    expect(live).toMatchObject({
      isFrozen: false,
      content: {
        counts: { due: 1, delivered: 1 },
        deliverablesDue: [{ id: 1, title: "A 10 km run", finishedOn: LAST_DAY }],
        goals: [
          { id: 1, status: "active", progress: { finished: 1, total: 2 }, pace: "on_pace" },
          { id: 3, status: "dropped" },
          { id: 2, status: "active" },
        ],
      },
    });
    expect(savedMonths()).toEqual([]);
    setClock(now);

    for (const day of [FIRST_DAY, LAST_DAY]) {
      expect(await readMonthly(app, day)).toEqual({ ...live, isFrozen: true });
    }
    expect(savedMonths()).toEqual([
      expect.objectContaining({
        periodStart: FIRST_DAY,
        frozenAt: FREEZES_AT.toISOString(),
        content: live.content,
      }),
    ]);
    await app.close();
  });

  it("is in the list of months from noon on the 1st, though no job ran", async () => {
    const { app, setClock } = await appWithLastMonth();
    expect(await readMonths(app)).toEqual({ months: [] });

    setClock(FREEZES_AT);
    expect(await readMonths(app)).toEqual({ months: [FIRST_DAY] });

    setClock(new Date(2027, 4, 1, 12, 0));
    expect(await readMonths(app)).toEqual({ months: [APRIL_1, FIRST_DAY] });
    await app.close();
  });

  it.each<[string, "POST" | "PATCH" | "DELETE", string, object?]>([
    ["renaming a task", "PATCH", "tasks/1", { title: "Run 6 km" }],
    ["moving a task to another day", "PATCH", "tasks/2", { day: "2027-04-03" }],
    ["completing a task", "POST", "tasks/2/complete"],
    // One done in the month can't be reopened any more.
    ["reopening a task", "POST", "tasks/3/reopen"],
    ["deleting a task", "DELETE", "tasks/1"],
    ["renaming a deliverable", "PATCH", "deliverables/1", { title: "A 12 km run" }],
    ["moving a deliverable to another goal", "PATCH", "deliverables/1", { goalId: 2 }],
    ["moving a deliverable's due date", "PATCH", "deliverables/1", { dueDate: "2027-04-25" }],
    ["finishing a deliverable", "POST", "deliverables/2/finish"],
    ["reopening a deliverable", "POST", "deliverables/1/reopen"],
    ["deleting a deliverable", "DELETE", "deliverables/1"],
    ["renaming a goal", "PATCH", "goals/1", { title: "Run two marathons" }],
    ["moving a goal's target date", "PATCH", "goals/1", { targetDate: "2027-10-01" }],
    ["dropping a goal", "POST", "goals/1/drop"],
    ["restoring a goal", "POST", "goals/3/restore"],
    ["deleting a goal", "DELETE", "goals/1"],
  ])(
    "is saved before a change from noon, though no job ran, and stays as it was: %s",
    async (_what, method, path, payload) => {
      const { app, savedMonths, setClock } = await appWithLastMonth();
      const live = await readMonthly(app, LAST_DAY);
      setClock(FREEZES_AT);

      const response = await app.inject({ method, url: `/api/${path}`, payload });
      expect(Math.floor(response.statusCode / 100)).toBe(2);

      expect(savedMonths()).toEqual([expect.objectContaining({ content: live.content })]);
      expect(await readMonthly(app, LAST_DAY)).toEqual({ ...live, isFrozen: true });
      await app.close();
    },
  );

  it.each(["POST", "PUT", "PATCH", "DELETE"] as const)(
    "has no route that changes or deletes it: %s",
    async (method) => {
      const { app, saved, savedMonths, setClock } = await appWithLastMonth();
      setClock(FREEZES_AT);
      await readMonthly(app, LAST_DAY);
      expect(savedMonths()).toHaveLength(1);
      const before = saved();

      const url = `/api/snapshots/monthly/${LAST_DAY}`;
      const payload = method === "DELETE" ? undefined : { content: {} };
      const response = await app.inject({ method, url, payload });

      expect(response.statusCode).toBe(404);
      expect(saved()).toEqual(before);
      await app.close();
    },
  );

  it("is known from the clock: a month that is open again is live, though it was saved", async () => {
    const { app, savedMonths, setClock } = await appWithLastMonth();
    setClock(FREEZES_AT);
    await readMonthly(app, LAST_DAY);
    expect(savedMonths()).toHaveLength(1);

    setClock(LAST_MINUTE);
    const renamed = await app.inject({
      method: "PATCH",
      url: "/api/deliverables/1",
      payload: { title: "A 12 km run" },
    });
    expect(renamed.statusCode).toBe(200);
    expect(await readMonthly(app, LAST_DAY)).toMatchObject({
      isFrozen: false,
      content: { deliverablesDue: [{ id: 1, title: "A 12 km run" }] },
    });
    await app.close();
  });

  it("has none when it is before the first saved day, also with goals and unfinished deliverables", async () => {
    const { app, db, savedMonths, setClock } = await appWithClock(new Date(2027, 2, 1, 11, 59));
    db.insert(goals).values({ id: 1, title: "Run a marathon", targetDate: "2027-09-01" }).run();
    db.insert(deliverables)
      .values({ goalId: 1, title: "A 10 km run", startDate: "2027-02-01", dueDate: "2027-02-20" })
      .run();
    db.insert(tasks).values({ title, day: YESTERDAY, position: 0, doneOn: YESTERDAY }).run();
    const february = { method: "GET", url: "/api/snapshots/monthly/2027-02-28" } as const;
    expect(await readMonthly(app, "2027-02-28")).toMatchObject({
      isFrozen: false,
      content: { counts: { due: 1, delivered: 0 } },
    });

    setClock(new Date(2027, 2, 1, 12, 0));
    expect((await app.inject(february)).statusCode).toBe(404);

    setClock(FREEZES_AT);
    expect(await readMonthly(app, LAST_DAY)).toMatchObject({ isFrozen: true });
    expect((await app.inject(february)).statusCode).toBe(404);
    expect(savedMonths()).toEqual([expect.objectContaining({ periodStart: FIRST_DAY })]);
    await app.close();
  });

  const MAY_1_NOON = new Date(2027, 4, 1, 12, 0);

  /** The ISO string of a local time in 2027. January is month 1. */
  const on = (month: number, date: number, hour: number, minute = 0) =>
    new Date(2027, month - 1, date, hour, minute).toISOString();

  /** The work part of the month that `appWithApril` makes. */
  const APRIL_WORK = {
    days: daysIn(periodOf("monthly", APRIL_1)).map((day) => {
      const hours: Record<string, number> = { [APRIL_1]: 1.5, "2027-04-12": 3.5, "2027-04-30": 2 };
      return { day, workedMs: (hours[day] ?? 0) * HOUR };
    }),
    workedMs: 7 * HOUR,
    hoursTargets: [
      { firstDay: "2027-03-29", hoursPerWeek: 36 },
      { firstDay: "2027-04-05", hoursPerWeek: 36 },
      { firstDay: "2027-04-12", hoursPerWeek: null },
      { firstDay: "2027-04-19", hoursPerWeek: 40 },
      { firstDay: "2027-04-26", hoursPerWeek: 40 },
    ],
    ratings: [
      {
        level: 4,
        ratedAt: on(4, 12, 14, 20),
        adding: [{ id: 1, name: "Work" }],
        relieving: [{ id: 3, name: "Sleep" }],
      },
      { level: 2, ratedAt: on(4, 30, 17), ...NOBODY },
    ],
  };

  /**
   * The app in the last minute before April freezes, a month that begins on a Thursday and
   * ends on a Friday. Its first session began in March, and its last goes on into May. The
   * months beside it have a rating each.
   */
  async function appWithApril() {
    const { db, ...rest } = await appWithClock(new Date(2027, 4, 1, 11, 59));
    const day = "2027-04-30";
    db.insert(tasks).values({ title, day, position: 0, doneOn: day }).run();
    db.insert(workSessions)
      .values([
        { id: 1, startedAt: on(3, 31, 22), endedAt: on(4, 1, 1, 30) },
        { id: 2, startedAt: on(4, 12, 9), endedAt: on(4, 12, 12, 30) },
        { id: 3, startedAt: on(4, 30, 22), endedAt: on(5, 1, 1, 30) },
      ])
      .run();
    db.insert(hoursTargets)
      .values([
        { hoursPerWeek: 36, appliesFrom: "2027-03-22" },
        { hoursPerWeek: null, appliesFrom: "2027-04-12" },
        { hoursPerWeek: 40, appliesFrom: "2027-04-19" },
      ])
      .run();
    db.insert(stressRatings)
      .values([
        { id: 1, level: 2, ratedAt: on(4, 30, 17), note: null },
        { id: 2, level: 4, ratedAt: on(4, 12, 14, 20), note: "Three calls in a row" },
        { id: 3, level: 1, ratedAt: on(3, 31, 17), note: null },
        { id: 4, level: 5, ratedAt: on(5, 1, 9), note: null },
      ])
      .run();
    db.insert(stressRatingContributors)
      .values([
        { ratingId: 2, contributorId: 1, side: "adding" },
        { ratingId: 2, contributorId: 3, side: "relieving" },
      ])
      .run();
    const savedWork = () => db.select().from(workSnapshots).all();
    return { db, ...rest, savedWork };
  }

  it.each([
    ["at noon", MAY_1_NOON],
    ["a day late", new Date(2027, 4, 2, 9, 0)],
  ])("has its work as it was saved, though no job ran: %s", async (_what, now) => {
    const { app, savedMonths, savedWork, setClock } = await appWithApril();
    const live = await readMonthly(app, APRIL_1);
    expect(live).toMatchObject({ isFrozen: false });
    expect(live.work).toEqual(APRIL_WORK);
    expect(savedWork()).toEqual([]);
    setClock(now);

    for (const day of [APRIL_1, "2027-04-30"]) {
      expect(await readMonthly(app, day)).toEqual({ ...live, isFrozen: true });
    }
    // The work is in a row of its own, with no note, and the plans have nothing of it.
    expect(savedWork()).toEqual([
      {
        id: 1,
        kind: "monthly",
        periodStart: APRIL_1,
        frozenAt: MAY_1_NOON.toISOString(),
        content: APRIL_WORK,
      },
    ]);
    expect(savedMonths().map(({ content }) => content)).toEqual([live.content]);
    await app.close();
  });

  it("has no work part when its snapshot was saved with none", async () => {
    const { app, db, setClock } = await appWithApril();
    setClock(MAY_1_NOON);
    const frozen = await readMonthly(app, APRIL_1);
    db.delete(workSnapshots).run();

    expect(await readMonthly(app, APRIL_1)).toEqual({ ...frozen, work: null });
    await app.close();
  });

  it("gives ratings with no contributors when they were saved before those were kept", async () => {
    const { app, db, savedWork, setClock } = await appWithApril();
    setClock(MAY_1_NOON);
    const frozen = await readMonthly(app, APRIL_1);
    const ratings = APRIL_WORK.ratings.map(({ level, ratedAt }) => ({ level, ratedAt }));
    const content = { ...APRIL_WORK, ratings };
    db.update(workSnapshots).set({ content }).run();

    expect(await readMonthly(app, APRIL_1)).toEqual({
      ...frozen,
      work: { ...APRIL_WORK, ratings: ratings.map((rating) => ({ ...rating, ...NOBODY })) },
    });
    expect(savedWork().map((row) => row.content)).toEqual([content]);
    await app.close();
  });

  it.each<[string, "POST" | "PUT" | "PATCH" | "DELETE", string, object?]>([
    [
      "adding a session",
      "POST",
      "work-sessions",
      { startedAt: on(4, 9, 9), endedAt: on(4, 9, 10) },
    ],
    ["editing a session", "PATCH", "work-sessions/2", { endedAt: on(4, 12, 11) }],
    ["deleting a session", "DELETE", "work-sessions/2"],
    ["editing a rating", "PATCH", "stress-ratings/1", { level: 5 }],
    ["deleting a rating", "DELETE", "stress-ratings/1"],
    ["renaming a contributor", "PATCH", "stress-contributors/1", { name: "Office" }],
    // May 1 is a Saturday, so the target applies from April 26.
    ["setting the hours target", "PUT", "hours-target", { hoursPerWeek: 20 }],
  ])(
    "has its work saved before a change from noon, though no job ran, and keeps it: %s",
    async (_what, method, path, payload) => {
      const { app, savedWork, setClock } = await appWithApril();
      const live = await readMonthly(app, APRIL_1);
      setClock(MAY_1_NOON);

      const response = await app.inject({ method, url: `/api/${path}`, payload });
      expect(Math.floor(response.statusCode / 100)).toBe(2);

      expect(savedWork()).toEqual([expect.objectContaining({ content: APRIL_WORK })]);
      expect(await readMonthly(app, APRIL_1)).toEqual({ ...live, isFrozen: true });
      await app.close();
    },
  );
});

describe("a frozen quarter", () => {
  const FIRST_DAY = "2027-01-01";
  const LAST_DAY = "2027-03-31";
  const LAST_MINUTE = new Date(2027, 3, 1, 11, 59);
  const FREEZES_AT = new Date(2027, 3, 1, 12, 0);

  /** The app with a clock that can be set, and what reads the snapshots that are saved. */
  async function appWithClock(start: Date) {
    let moment = start;
    const { app, db } = await buildTestApp({ now: () => moment });
    const saved = () => db.select().from(snapshots).all();
    const savedQuarters = () => saved().filter(({ kind }) => kind === "quarterly");
    const setClock = (to: Date) => {
      moment = to;
    };
    return { app, db, saved, savedQuarters, setClock };
  }

  /** The app in the last minute before the first quarter freezes, with goals in it. */
  async function appWithLastQuarter() {
    const { db, ...rest } = await appWithClock(LAST_MINUTE);
    db.insert(goals)
      .values([
        { id: 1, title: "Run a marathon", targetDate: "2027-09-01" },
        { id: 2, title: "Speak Spanish", targetDate: "2027-12-01" },
        {
          id: 3,
          title: "Learn the cello",
          targetDate: "2027-10-01",
          droppedAt: new Date(2027, 2, 20, 9, 0).toISOString(),
        },
        // Active as the quarter ended, and missed a few days later.
        { id: 4, title: "Swim 1 km", targetDate: "2027-04-02" },
      ])
      .run();
    const common = { goalId: 1, startDate: "2027-03-01", dueDate: "2027-04-20" };
    db.insert(deliverables)
      .values([
        { id: 1, title: "A 10 km run", ...common, finishedOn: LAST_DAY },
        { id: 2, title: "A half marathon", ...common },
      ])
      .run();
    db.insert(tasks).values({ title, day: LAST_DAY, position: 0, doneOn: LAST_DAY }).run();
    return rest;
  }

  it.each([
    ["at noon", FREEZES_AT],
    ["days late", new Date(2027, 3, 5, 9, 0)],
  ])("is given as it was saved, though no job ran: %s", async (_what, now) => {
    const { app, savedQuarters, setClock } = await appWithLastQuarter();
    const live = await readQuarterly(app, LAST_DAY);
    expect(live).toMatchObject({
      isFrozen: false,
      content: {
        counts: { achieved: 0, missed: 0, dropped: 1, active: 3, changed: 0 },
        goals: [
          { id: 4, status: "active" },
          { id: 1, status: "active", progressAtEnd: { finished: 1, total: 2 } },
          { id: 3, status: "dropped" },
          { id: 2, status: "active" },
        ],
      },
    });
    expect(savedQuarters()).toEqual([]);
    setClock(now);

    for (const day of [FIRST_DAY, LAST_DAY]) {
      expect(await readQuarterly(app, day)).toEqual({ ...live, isFrozen: true });
    }
    expect(savedQuarters()).toEqual([
      expect.objectContaining({
        periodStart: FIRST_DAY,
        frozenAt: FREEZES_AT.toISOString(),
        content: live.content,
      }),
    ]);
    await app.close();
  });

  it("is in the list of quarters from noon on the next one's first day, though no job ran", async () => {
    const { app, setClock } = await appWithLastQuarter();
    expect(await readQuarters(app)).toEqual({ quarters: [] });

    setClock(FREEZES_AT);
    expect(await readQuarters(app)).toEqual({ quarters: [FIRST_DAY] });

    setClock(new Date(2027, 6, 1, 12, 0));
    expect(await readQuarters(app)).toEqual({ quarters: ["2027-04-01", FIRST_DAY] });
    await app.close();
  });

  const NEW_DELIVERABLE = {
    goalId: 1,
    title: "A 30 km run",
    startDate: "2027-04-01",
    dueDate: "2027-05-20",
  };

  it.each<[string, "POST" | "PATCH" | "DELETE", string, object?]>([
    ["adding a deliverable", "POST", "deliverables", NEW_DELIVERABLE],
    ["renaming a deliverable", "PATCH", "deliverables/1", { title: "A 12 km run" }],
    ["moving a deliverable to another goal", "PATCH", "deliverables/1", { goalId: 2 }],
    ["moving a deliverable's due date", "PATCH", "deliverables/1", { dueDate: "2027-04-25" }],
    ["finishing a deliverable", "POST", "deliverables/2/finish"],
    ["reopening a deliverable", "POST", "deliverables/1/reopen"],
    ["deleting a deliverable", "DELETE", "deliverables/1"],
    ["adding a goal", "POST", "goals", { title: "Bake bread", targetDate: "2027-08-01" }],
    ["renaming a goal", "PATCH", "goals/1", { title: "Run two marathons" }],
    ["moving a goal's target date", "PATCH", "goals/1", { targetDate: "2027-10-01" }],
    ["dropping a goal", "POST", "goals/1/drop"],
    ["restoring a goal", "POST", "goals/3/restore"],
    ["deleting a goal", "DELETE", "goals/1"],
  ])(
    "is saved before a change from noon, though no job ran, and stays as it was: %s",
    async (_what, method, path, payload) => {
      const { app, savedQuarters, setClock } = await appWithLastQuarter();
      const live = await readQuarterly(app, LAST_DAY);
      setClock(FREEZES_AT);

      const response = await app.inject({ method, url: `/api/${path}`, payload });
      expect(Math.floor(response.statusCode / 100)).toBe(2);

      expect(savedQuarters()).toEqual([expect.objectContaining({ content: live.content })]);
      expect(await readQuarterly(app, LAST_DAY)).toEqual({ ...live, isFrozen: true });
      await app.close();
    },
  );

  it.each(["POST", "PUT", "PATCH", "DELETE"] as const)(
    "has no route that changes or deletes it: %s",
    async (method) => {
      const { app, saved, savedQuarters, setClock } = await appWithLastQuarter();
      setClock(FREEZES_AT);
      await readQuarterly(app, LAST_DAY);
      expect(savedQuarters()).toHaveLength(1);
      const before = saved();

      const url = `/api/snapshots/quarterly/${LAST_DAY}`;
      const payload = method === "DELETE" ? undefined : { content: {} };
      const response = await app.inject({ method, url, payload });

      expect(response.statusCode).toBe(404);
      expect(saved()).toEqual(before);
      await app.close();
    },
  );

  it("is known from the clock: a quarter that is open again is live, though it was saved", async () => {
    const { app, savedQuarters, setClock } = await appWithLastQuarter();
    setClock(FREEZES_AT);
    await readQuarterly(app, LAST_DAY);
    expect(savedQuarters()).toHaveLength(1);

    setClock(LAST_MINUTE);
    const renamed = await app.inject({
      method: "PATCH",
      url: "/api/goals/4",
      payload: { title: "Swim 2 km" },
    });
    expect(renamed.statusCode).toBe(200);
    const open = await readQuarterly(app, LAST_DAY);
    expect(open.isFrozen).toBe(false);
    expect(open.content.goals[0]).toMatchObject({ id: 4, title: "Swim 2 km" });
    await app.close();
  });

  it("has none when it is before the first saved day, also with goals and unfinished deliverables", async () => {
    const { app, db, savedQuarters, setClock } = await appWithClock(new Date(2027, 0, 1, 11, 59));
    db.insert(goals).values({ id: 1, title: "Run a marathon", targetDate: "2027-09-01" }).run();
    db.insert(deliverables)
      .values({ goalId: 1, title: "A 10 km run", startDate: "2026-12-01", dueDate: "2026-12-20" })
      .run();
    db.insert(tasks).values({ title, day: LAST_DAY, position: 0, doneOn: LAST_DAY }).run();
    const before = { method: "GET", url: "/api/snapshots/quarterly/2026-12-31" } as const;
    expect(await readQuarterly(app, "2026-12-31")).toMatchObject({
      isFrozen: false,
      content: { counts: { active: 1 } },
    });

    setClock(new Date(2027, 0, 1, 12, 0));
    expect((await app.inject(before)).statusCode).toBe(404);

    setClock(FREEZES_AT);
    expect(await readQuarterly(app, LAST_DAY)).toMatchObject({ isFrozen: true });
    expect((await app.inject(before)).statusCode).toBe(404);
    expect(savedQuarters()).toEqual([expect.objectContaining({ periodStart: FIRST_DAY })]);
    await app.close();
  });
});
