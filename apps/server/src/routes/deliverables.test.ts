import { ApiErrorSchema } from "@enzo/shared";
import { describe, expect, it } from "vitest";
import { deliverables, goals, tasks } from "../db/schema.ts";
import { buildTestApp } from "../testApp.ts";

// The test app's clock stands still on March 10, 2027.
const GOAL = { title: "Run a marathon", targetDate: "2027-10-17" };
const DROPPED_GOAL = {
  title: "Learn the cello",
  targetDate: "2027-06-30",
  droppedAt: "2027-03-08T09:00:00.000Z",
};
const RACE = {
  title: "Finish a 10 km race",
  goalId: 1,
  startDate: "2027-03-01",
  dueDate: "2027-04-30",
};

describe("POST /api/deliverables, then GET /api/deliverables/:id", () => {
  it.each([
    ["notes", { ...RACE, notes: "The one by the river" }, "The one by the river"],
    ["no notes", RACE, null],
  ])("saves a deliverable with %s and gives the same one back", async (_what, payload, notes) => {
    const { app, db } = await buildTestApp();
    db.insert(goals).values(GOAL).run();
    const created = await app.inject({ method: "POST", url: "/api/deliverables", payload });
    const read = await app.inject({ method: "GET", url: "/api/deliverables/1" });

    expect(created.statusCode).toBe(201);
    expect(created.json()).toEqual({
      id: 1,
      goalId: 1,
      title: "Finish a 10 km race",
      startDate: "2027-03-01",
      dueDate: "2027-04-30",
      finishedOn: null,
      notes,
      state: "in_progress",
      dueAfterGoalTarget: false,
    });
    expect(read.statusCode).toBe(200);
    expect(read.json()).toEqual(created.json());
    await app.close();
  });

  it("reads the deliverable that was asked for", async () => {
    const { app, db } = await buildTestApp();
    db.insert(goals).values(GOAL).run();
    db.insert(deliverables)
      .values([RACE, { ...RACE, title: "Run 30 km" }])
      .run();
    const second = await app.inject({ method: "GET", url: "/api/deliverables/2" });

    expect(second.statusCode).toBe(200);
    expect(second.json()).toEqual(expect.objectContaining({ id: 2, title: "Run 30 km" }));
    await app.close();
  });
});

describe("GET /api/deliverables", () => {
  it("gives every deliverable by start date and then id, those of dropped goals too", async () => {
    const { app, db } = await buildTestApp();
    db.insert(goals).values([GOAL, DROPPED_GOAL]).run();
    db.insert(deliverables)
      .values([
        { ...RACE, id: 4 },
        { ...RACE, id: 3, startDate: "2027-04-01" },
        { ...RACE, id: 2 },
        { ...RACE, id: 5, goalId: 2, startDate: "2027-02-01" },
      ])
      .run();
    const response = await app.inject({ method: "GET", url: "/api/deliverables" });

    expect(response.statusCode).toBe(200);
    expect(response.json().map((row: { id: number }) => row.id)).toEqual([5, 2, 4, 3]);
    await app.close();
  });

  it.each([
    ["a goal that has some, in the same order", 1, [3, 1, 4]],
    ["a goal that has none", 3, []],
    ["a goal that doesn't exist", 99, []],
  ])("gives only those of %s when asked for a goal", async (_what, goalId, ids) => {
    const { app, db } = await buildTestApp();
    db.insert(goals).values([GOAL, DROPPED_GOAL, GOAL]).run();
    db.insert(deliverables)
      .values([
        { ...RACE, id: 4, startDate: "2027-04-01" },
        { ...RACE, id: 2, goalId: 2 },
        { ...RACE, id: 1, startDate: "2027-04-01" },
        { ...RACE, id: 3 },
      ])
      .run();
    const response = await app.inject({ method: "GET", url: `/api/deliverables?goalId=${goalId}` });

    expect(response.statusCode).toBe(200);
    expect(response.json().map((row: { id: number }) => row.id)).toEqual(ids);
    await app.close();
  });
});

describe("what is worked out about a deliverable", () => {
  it("has a state that follows the clock the routes are given", async () => {
    let now = new Date(2027, 3, 30, 23, 59, 59);
    const { app, db } = await buildTestApp({ now: () => now });
    db.insert(goals).values(GOAL).run();
    async function states() {
      const created = await app.inject({
        method: "POST",
        url: "/api/deliverables",
        payload: RACE,
      });
      const read = await app.inject({ method: "GET", url: "/api/deliverables/1" });
      const list = await app.inject({ method: "GET", url: "/api/deliverables" });
      return [created.json().state, read.json().state, list.json()[0].state];
    }

    expect(await states()).toEqual(["in_progress", "in_progress", "in_progress"]);
    now = new Date(2027, 4, 1, 0, 0, 0);
    expect(await states()).toEqual(["overdue", "overdue", "overdue"]);
    await app.close();
  });

  it("says when it is due after its goal's target date, and isn't refused for it", async () => {
    const { app, db } = await buildTestApp();
    db.insert(goals).values(GOAL).run();
    const created = await app.inject({
      method: "POST",
      url: "/api/deliverables",
      payload: { ...RACE, dueDate: "2027-10-18" },
    });
    const read = await app.inject({ method: "GET", url: "/api/deliverables/1" });
    const list = await app.inject({ method: "GET", url: "/api/deliverables" });

    expect(created.statusCode).toBe(201);
    expect(created.json().dueAfterGoalTarget).toBe(true);
    expect(read.json().dueAfterGoalTarget).toBe(true);
    expect(list.json()[0].dueAfterGoalTarget).toBe(true);
    await app.close();
  });
});

describe("DELETE /api/deliverables/:id", () => {
  it("deletes the deliverable, and leaves its tasks with none", async () => {
    const { app, db } = await buildTestApp();
    db.insert(goals).values(GOAL).run();
    db.insert(deliverables).values([RACE, RACE]).run();
    db.insert(tasks)
      .values([
        {
          title: "Run 5 km",
          position: 0,
          deliverableId: 1,
          day: "2027-03-09",
          doneOn: "2027-03-09",
        },
        { title: "Run 10 km", position: 1, deliverableId: 2 },
      ])
      .run();
    const [firstTask, secondTask] = db.select().from(tasks).all();

    const deleted = await app.inject({ method: "DELETE", url: "/api/deliverables/1" });
    const read = await app.inject({ method: "GET", url: "/api/deliverables/1" });

    expect(deleted.statusCode).toBe(204);
    expect(deleted.body).toBe("");
    expect(read.statusCode).toBe(404);
    expect(db.select().from(deliverables).all()).toEqual([expect.objectContaining({ id: 2 })]);
    expect(db.select().from(tasks).all()).toEqual([
      { ...firstTask, deliverableId: null },
      secondTask,
    ]);
    await app.close();
  });
});

describe("finishing, reopening, adding and deleting, and what they do to the goal", () => {
  const GOALS = [
    ["an active goal", GOAL, "active", "achieved"],
    ["a missed goal", { ...GOAL, targetDate: "2027-03-09" }, "missed", "achieved"],
    ["a dropped goal", DROPPED_GOAL, "dropped", "dropped"],
  ] as const;

  it.each(GOALS)("finishes and reopens the deliverables of %s", async (_what, goal, open, done) => {
    let now = new Date(2027, 2, 10, 9, 0);
    const { app, db } = await buildTestApp({ now: () => now });
    db.insert(goals).values([goal, GOAL]).run();
    db.insert(deliverables)
      .values([RACE, RACE, { ...RACE, goalId: 2 }])
      .run();
    async function read(url: string) {
      return (await app.inject({ method: "GET", url })).json();
    }
    async function change(rest: string) {
      const response = await app.inject({ method: "POST", url: `/api/deliverables/${rest}` });
      expect(response.statusCode).toBe(200);
      return { answer: response.json(), goal: await read("/api/goals/1") };
    }
    const first = await read("/api/deliverables/1");
    const second = await read("/api/deliverables/2");
    const otherGoal = await read("/api/goals/2");

    const one = await change("1/finish");
    expect(one.answer).toEqual({ ...first, finishedOn: "2027-03-10", state: "finished" });
    expect(one.goal).toEqual(expect.objectContaining({ achievedOn: null, status: open }));

    now = new Date(2027, 2, 11, 9, 0);
    const both = await change("2/finish");
    expect(both.answer).toEqual({ ...second, finishedOn: "2027-03-11", state: "finished" });
    expect(both.goal).toEqual(expect.objectContaining({ achievedOn: "2027-03-11", status: done }));

    now = new Date(2027, 2, 12, 9, 0);
    expect(await change("2/finish")).toEqual(both);

    now = new Date(2027, 2, 13, 9, 0);
    const reopened = await change("1/reopen");
    expect(reopened.answer).toEqual(first);
    expect(reopened.goal).toEqual(expect.objectContaining({ achievedOn: null, status: open }));

    now = new Date(2027, 2, 14, 9, 0);
    expect(await change("1/reopen")).toEqual(reopened);
    expect(await read("/api/goals/2")).toEqual(otherGoal);
    await app.close();
  });

  it.each(GOALS)("empties the achieved day when adding to %s", async (_what, goal, open, done) => {
    const { app, db } = await buildTestApp();
    db.insert(goals).values(goal).run();
    db.insert(deliverables).values(RACE).run();
    await app.inject({ method: "POST", url: "/api/deliverables/1/finish" });
    const before = await app.inject({ method: "GET", url: "/api/goals/1" });
    const added = await app.inject({ method: "POST", url: "/api/deliverables", payload: RACE });
    const after = await app.inject({ method: "GET", url: "/api/goals/1" });

    expect(before.json()).toEqual(
      expect.objectContaining({ achievedOn: "2027-03-10", status: done }),
    );
    expect(added.statusCode).toBe(201);
    expect(after.json()).toEqual(expect.objectContaining({ achievedOn: null, status: open }));
    await app.close();
  });

  it.each(GOALS)("deletes the deliverables of %s", async (_what, goal, open, done) => {
    let now = new Date(2027, 2, 10, 9, 0);
    const { app, db } = await buildTestApp({ now: () => now });
    const finished = { ...RACE, finishedOn: "2027-03-02" };
    db.insert(goals).values(goal).run();
    db.insert(deliverables).values([finished, finished, RACE]).run();
    async function goalAfterDeleting(id: number) {
      const deleted = await app.inject({ method: "DELETE", url: `/api/deliverables/${id}` });
      expect(deleted.statusCode).toBe(204);
      return (await app.inject({ method: "GET", url: "/api/goals/1" })).json();
    }

    expect(await goalAfterDeleting(3)).toEqual(
      expect.objectContaining({
        achievedOn: "2027-03-10",
        status: done,
        progress: { finished: 2, total: 2 },
      }),
    );

    now = new Date(2027, 2, 11, 9, 0);
    expect(await goalAfterDeleting(1)).toEqual(
      expect.objectContaining({
        achievedOn: "2027-03-10",
        status: done,
        progress: { finished: 1, total: 1 },
      }),
    );

    now = new Date(2027, 2, 12, 9, 0);
    expect(await goalAfterDeleting(2)).toEqual(
      expect.objectContaining({
        achievedOn: null,
        status: open,
        progress: { finished: 0, total: 0 },
      }),
    );
    await app.close();
  });
});

describe("bad input", () => {
  it.each([
    ["a due date before the start date", "POST", "", { ...RACE, dueDate: "2027-02-28" }],
    ["a blank title", "POST", "", { ...RACE, title: "   " }],
    ["a day that isn't real", "POST", "", { ...RACE, startDate: "2027-02-31" }],
    ["a new one for goal 0", "POST", "", { ...RACE, goalId: 0 }],
    ["a new one for a goal id that isn't whole", "POST", "", { ...RACE, goalId: 1.5 }],
    ["id 0", "GET", "/0", undefined],
    ["a negative id", "GET", "/-1", undefined],
    ["an id that isn't whole", "GET", "/1.5", undefined],
    ["an id that isn't a number", "GET", "/seven", undefined],
    ["finishing id 0", "POST", "/0/finish", undefined],
    ["finishing a negative id", "POST", "/-1/finish", undefined],
    ["finishing an id that isn't whole", "POST", "/1.5/finish", undefined],
    ["finishing an id that isn't a number", "POST", "/seven/finish", undefined],
    ["reopening id 0", "POST", "/0/reopen", undefined],
    ["reopening a negative id", "POST", "/-1/reopen", undefined],
    ["reopening an id that isn't whole", "POST", "/1.5/reopen", undefined],
    ["reopening an id that isn't a number", "POST", "/seven/reopen", undefined],
    ["deleting id 0", "DELETE", "/0", undefined],
    ["deleting a negative id", "DELETE", "/-1", undefined],
    ["deleting an id that isn't whole", "DELETE", "/1.5", undefined],
    ["deleting an id that isn't a number", "DELETE", "/seven", undefined],
    ["the list of goal 0", "GET", "?goalId=0", undefined],
    ["the list of a negative goal id", "GET", "?goalId=-1", undefined],
    ["the list of a goal id that isn't whole", "GET", "?goalId=1.5", undefined],
    ["the list of a goal id that isn't a number", "GET", "?goalId=seven", undefined],
  ] as const)("is refused with 400: %s", async (_what, method, rest, payload) => {
    const { app, db } = await buildTestApp();
    db.insert(goals).values(GOAL).run();
    const response = await app.inject({ method, url: `/api/deliverables${rest}`, payload });

    expect(response.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(response.json()).code).toBe("invalid_input");
    await app.close();
  });
});

describe("a missing row", () => {
  it.each([
    ["a deliverable", "GET", "/1", undefined, "There is no deliverable with that number."],
    ["one to finish", "POST", "/1/finish", undefined, "There is no deliverable with that number."],
    ["one to reopen", "POST", "/1/reopen", undefined, "There is no deliverable with that number."],
    ["one to delete", "DELETE", "/1", undefined, "There is no deliverable with that number."],
    ["the goal of a new one", "POST", "", RACE, "There is no goal with that number."],
  ] as const)("is answered with 404: %s", async (_what, method, rest, payload, error) => {
    const { app, db } = await buildTestApp();
    const response = await app.inject({ method, url: `/api/deliverables${rest}`, payload });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error, code: "not_found" });
    expect(db.select().from(deliverables).all()).toEqual([]);
    await app.close();
  });
});
