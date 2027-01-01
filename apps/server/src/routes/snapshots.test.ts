import { ApiErrorSchema } from "@enzo/shared";
import type { FastifyInstance } from "fastify";
import { describe, expect, it } from "vitest";
import { deliverables, goals, taskMoves, tasks } from "../db/schema.ts";
import { buildTestApp } from "../testApp.ts";

const YESTERDAY = "2027-03-10";
const TODAY = "2027-03-11";
const TOMORROW = "2027-03-12";
const LATER = "2027-03-13";
const NINE = new Date(2027, 2, 11, 9, 0);
const NOON = new Date(2027, 2, 11, 12, 0);
const title = "Run 5 km";

/** What GET /api/snapshots/daily/:day answers for a day that has a snapshot. */
async function readDaily(app: FastifyInstance, day: string) {
  const response = await app.inject({ method: "GET", url: `/api/snapshots/daily/${day}` });
  expect(response.statusCode).toBe(200);
  return response.json();
}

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

  it("refuses a day that isn't real", async () => {
    const { app } = await buildTestApp();
    const response = await app.inject({ method: "GET", url: "/api/snapshots/daily/2027-02-31" });

    expect(response.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(response.json()).code).toBe("invalid_input");
    await app.close();
  });
});
