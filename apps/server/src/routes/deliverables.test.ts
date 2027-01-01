import { ApiErrorSchema } from "@enzo/shared";
import { describe, expect, it } from "vitest";
import { deliverables, goals } from "../db/schema.ts";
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
