import { ApiErrorSchema } from "@enzo/shared";
import type { FastifyInstance } from "fastify";
import { describe, expect, it } from "vitest";
import { taskMoves, tasks } from "../db/schema.ts";
import { runCarryOver } from "../jobs/carryOver.ts";
import { buildTestApp } from "../testApp.ts";

const YESTERDAY = "2027-03-10";
const TODAY = "2027-03-11";
const NINE = new Date(2027, 2, 11, 9, 0);
const NOON = new Date(2027, 2, 11, 12, 0);
const title = "Run 5 km";

/** What GET /api/days/:day answers for a day. */
async function readDay(app: FastifyInstance, day: string) {
  const response = await app.inject({ method: "GET", url: `/api/days/${day}` });
  expect(response.statusCode).toBe(200);
  return response.json();
}

describe("GET /api/days/:day", () => {
  it("gives the tasks planned for the day and those carried over from it, in order", async () => {
    const { app, db } = await buildTestApp({ now: () => NINE });
    db.insert(tasks)
      .values([
        { id: 2, title, day: YESTERDAY, position: 3, doneOn: YESTERDAY },
        { id: 1, title, day: YESTERDAY, position: 3, doneOn: YESTERDAY },
        // Carried over to today, where they come after task 5, at 1 and 2.
        { id: 3, title, day: YESTERDAY, position: 0 },
        { id: 4, title, day: YESTERDAY, position: 1 },
        { id: 5, title, day: TODAY, position: 0 },
        { id: 6, title, day: "2027-03-12", position: 0 },
        { id: 7, title, position: 0 },
      ])
      .run();
    db.insert(taskMoves)
      .values({
        taskId: 6,
        fromDay: YESTERDAY,
        toDay: "2027-03-12",
        reason: "by_hand",
        movedAt: "2027-03-10T09:00:00.000Z",
      })
      .run();

    expect((await readDay(app, YESTERDAY)).tasks).toEqual([
      expect.objectContaining({ id: 3, position: 1, state: "open" }),
      expect.objectContaining({ id: 4, position: 2, state: "open" }),
      expect.objectContaining({ id: 1, position: 3, state: "done" }),
      expect.objectContaining({ id: 2, position: 3, state: "done" }),
    ]);
    await app.close();
  });

  it("gives a task once that was carried over from the day twice", async () => {
    const { app, db } = await buildTestApp({ now: () => NINE });
    db.insert(tasks).values({ title, day: YESTERDAY, position: 0 }).run();
    await readDay(app, YESTERDAY);
    // Put back on yesterday, it is carried over again at once.
    await app.inject({ method: "PATCH", url: "/api/tasks/1", payload: { day: YESTERDAY } });

    expect(db.select().from(taskMoves).all()).toHaveLength(3);
    expect((await readDay(app, YESTERDAY)).tasks).toEqual([
      expect.objectContaining({ id: 1, carryOverCount: 0, movedFrom: null }),
    ]);
    await app.close();
  });

  it.each([
    ["open just before noon", new Date(2027, 2, 11, 11, 59, 59), true],
    ["frozen from noon", NOON, false],
  ])("gives an empty list for a day with no tasks, %s", async (_what, now, isOpen) => {
    const { app } = await buildTestApp({ now: () => now });

    expect(await readDay(app, YESTERDAY)).toEqual({ day: YESTERDAY, isOpen, tasks: [] });
    await app.close();
  });

  it("refuses a day that isn't real", async () => {
    const { app } = await buildTestApp();
    const response = await app.inject({ method: "GET", url: "/api/days/2027-02-31" });

    expect(response.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(response.json()).code).toBe("invalid_input");
    await app.close();
  });
});

describe("a task left unfinished yesterday", () => {
  const CARRIED = {
    id: 1,
    title,
    day: TODAY,
    deliverableId: null,
    doneOn: null,
    position: 0,
    movedFrom: null,
  };

  it("is open on both days' lists in the morning", async () => {
    const { app, db } = await buildTestApp({ now: () => NINE });
    db.insert(tasks).values({ title, day: YESTERDAY, position: 0 }).run();

    expect(await readDay(app, YESTERDAY)).toEqual({
      day: YESTERDAY,
      isOpen: true,
      tasks: [{ ...CARRIED, carryOverCount: 0, state: "open" }],
    });
    expect(await readDay(app, TODAY)).toEqual({
      day: TODAY,
      isOpen: true,
      tasks: [{ ...CARRIED, carryOverCount: 1, state: "open" }],
    });
    await app.close();
  });

  it("is done today and moved yesterday once it is completed", async () => {
    const { app, db } = await buildTestApp({ now: () => NINE });
    db.insert(tasks).values({ title, day: YESTERDAY, position: 0 }).run();
    await app.inject({ method: "POST", url: "/api/tasks/1/complete" });

    const done = { ...CARRIED, doneOn: TODAY };
    expect((await readDay(app, TODAY)).tasks).toEqual([
      { ...done, carryOverCount: 1, state: "done" },
    ]);
    expect((await readDay(app, YESTERDAY)).tasks).toEqual([
      { ...done, carryOverCount: 0, state: "moved" },
    ]);
    await app.close();
  });

  it("is on the same lists whether or not the job ran at midnight", async () => {
    async function readBothDays(jobRanAt?: Date) {
      const { app, db } = await buildTestApp({ now: () => NINE });
      db.insert(tasks)
        .values([
          { title, day: YESTERDAY, position: 0 },
          { title, day: YESTERDAY, position: 1, doneOn: YESTERDAY },
          { title, day: TODAY, position: 0 },
        ])
        .run();
      if (jobRanAt) {
        runCarryOver(db, jobRanAt);
      }
      const days = [await readDay(app, YESTERDAY), await readDay(app, TODAY)];
      await app.close();
      return days;
    }
    const withoutJob = await readBothDays();

    expect(withoutJob[0].tasks).toContainEqual(expect.objectContaining({ id: 1, state: "open" }));
    expect(await readBothDays(new Date(2027, 2, 11, 0, 0))).toEqual(withoutJob);
  });
});
