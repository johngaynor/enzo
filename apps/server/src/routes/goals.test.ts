import { ApiErrorSchema } from "@enzo/shared";
import { describe, expect, it } from "vitest";
import { deliverables, goalDateChanges, goals, tasks } from "../db/schema.ts";
import { buildTestApp, TEST_NOW } from "../testApp.ts";

// The test app's clock stands still on March 10, 2027.
const ACTIVE = { title: "Run a marathon", targetDate: "2027-10-17" };
const MISSED = { title: "Read ten books", targetDate: "2027-03-09" };
const ACHIEVED = { title: "Paint the fence", targetDate: "2027-03-01", achievedOn: "2027-02-27" };
const DROPPED = {
  title: "Learn the cello",
  targetDate: "2027-06-30",
  droppedAt: "2027-03-08T09:00:00.000Z",
};

describe("POST /api/goals, then GET /api/goals/:id", () => {
  it.each([
    ["a why", { ...ACTIVE, why: "To feel strong" }, "To feel strong"],
    ["no why", ACTIVE, null],
  ])("saves a goal with %s and gives the same goal back", async (_what, payload, why) => {
    const { app } = await buildTestApp();
    const created = await app.inject({ method: "POST", url: "/api/goals", payload });
    const read = await app.inject({ method: "GET", url: "/api/goals/1" });

    expect(created.statusCode).toBe(201);
    expect(created.json()).toEqual({
      id: 1,
      title: "Run a marathon",
      why,
      targetDate: "2027-10-17",
      droppedAt: null,
      achievedOn: null,
      status: "active",
      progress: { finished: 0, total: 0 },
      pace: null,
      deliverables: [],
      dateChanges: [],
    });
    expect(read.statusCode).toBe(200);
    expect(read.json()).toEqual(created.json());
    await app.close();
  });

  it("reads the goal that was asked for, and answers 404 for one that doesn't exist", async () => {
    const { app, db } = await buildTestApp();
    db.insert(goals).values([ACTIVE, MISSED]).run();
    const second = await app.inject({ method: "GET", url: "/api/goals/2" });
    const missing = await app.inject({ method: "GET", url: "/api/goals/3" });

    expect(second.statusCode).toBe(200);
    expect(second.json()).toEqual(expect.objectContaining({ ...MISSED, id: 2 }));
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toEqual({
      error: "There is no goal with that number.",
      code: "not_found",
    });
    await app.close();
  });
});

describe("PATCH /api/goals/:id", () => {
  const CHANGE = {
    id: 1,
    goalId: 1,
    oldDate: "2027-10-17",
    newDate: "2027-10-24",
    changedAt: TEST_NOW.toISOString(),
  };

  it.each([
    ["a title", { title: "Run a half marathon" }, []],
    ["a why", { why: "To keep up with a friend" }, []],
    ["null, which empties the why", { why: null }, []],
    ["a target date", { targetDate: "2027-10-24" }, [CHANGE]],
    ["the target date it already has", { targetDate: "2027-10-17" }, []],
    ["nothing", {}, []],
  ])("changes only what is sent: %s", async (_what, payload, dateChanges) => {
    const { app, db } = await buildTestApp();
    db.insert(goals)
      .values([{ ...ACTIVE, why: "To feel strong" }, MISSED])
      .run();
    const [before, other] = db.select().from(goals).all();
    const edited = await app.inject({ method: "PATCH", url: "/api/goals/1", payload });
    const read = await app.inject({ method: "GET", url: "/api/goals/1" });

    expect(edited.statusCode).toBe(200);
    expect(edited.json()).toEqual({
      ...before,
      ...payload,
      status: "active",
      progress: { finished: 0, total: 0 },
      pace: null,
      deliverables: [],
      dateChanges,
    });
    expect(read.json()).toEqual(edited.json());
    expect(db.select().from(goals).all()).toEqual([{ ...before, ...payload }, other]);
    await app.close();
  });

  it.each([
    ["makes a missed goal active, given today", MISSED, { targetDate: "2027-03-10" }, "active"],
    [
      "keeps an achieved goal achieved",
      ACHIEVED,
      { title: "Paint the shed", targetDate: "2027-04-30" },
      "achieved",
    ],
    [
      "keeps a dropped goal dropped",
      DROPPED,
      { title: "Learn the viola", targetDate: "2027-07-31" },
      "dropped",
    ],
  ])("%s", async (_what, goal, payload, status) => {
    const { app, db } = await buildTestApp();
    db.insert(goals).values(goal).run();
    const edited = await app.inject({ method: "PATCH", url: "/api/goals/1", payload });
    const list = await app.inject({ method: "GET", url: "/api/goals" });

    expect(edited.json()).toEqual(expect.objectContaining({ ...goal, ...payload, status }));
    expect(list.json()).toEqual([expect.objectContaining({ ...goal, ...payload, status })]);
    await app.close();
  });

  it("adds one entry for each change of the target date", async () => {
    let now = new Date("2027-03-10T09:00:00.000Z");
    const { app, db } = await buildTestApp({ now: () => now });
    db.insert(goals).values(ACTIVE).run();
    const patch = (targetDate: string) =>
      app.inject({ method: "PATCH", url: "/api/goals/1", payload: { targetDate } });
    await patch("2027-10-24");
    now = new Date("2027-04-02T18:30:00.000Z");
    const edited = await patch("2027-10-17");

    expect(edited.json().dateChanges).toEqual([
      { ...CHANGE, changedAt: "2027-03-10T09:00:00.000Z" },
      {
        id: 2,
        goalId: 1,
        oldDate: "2027-10-24",
        newDate: "2027-10-17",
        changedAt: "2027-04-02T18:30:00.000Z",
      },
    ]);
    await app.close();
  });

  it.each([
    ["a blank title", 1, { title: "   ", targetDate: "2027-10-24" }, 400, "invalid_input"],
    [
      "a day that isn't real",
      1,
      { title: "Run a half marathon", targetDate: "2027-02-31" },
      400,
      "invalid_input",
    ],
    [
      "a goal that doesn't exist",
      2,
      { title: "Run a half marathon", targetDate: "2027-10-24" },
      404,
      "not_found",
    ],
  ])("refuses %s and saves nothing", async (_what, id, payload, status, code) => {
    const { app, db } = await buildTestApp();
    db.insert(goals).values(ACTIVE).run();
    const before = db.select().from(goals).all();
    const response = await app.inject({ method: "PATCH", url: `/api/goals/${id}`, payload });

    expect(response.statusCode).toBe(status);
    expect(ApiErrorSchema.parse(response.json()).code).toBe(code);
    expect(db.select().from(goals).all()).toEqual(before);
    expect(db.select().from(goalDateChanges).all()).toEqual([]);
    await app.close();
  });
});

describe("a goal's date changes", () => {
  it("are given oldest first with the goal read alone, and not in the list", async () => {
    const { app, db } = await buildTestApp();
    db.insert(goals).values([ACTIVE, MISSED]).run();
    const dates = { oldDate: "2027-10-10", newDate: "2027-10-17" };
    const later = { ...dates, id: 1, goalId: 1, changedAt: "2027-03-05T09:00:00.000Z" };
    const earlier = { ...dates, id: 2, goalId: 1, changedAt: "2027-03-01T09:00:00.000Z" };
    const another = { ...dates, id: 3, goalId: 2, changedAt: "2027-03-03T09:00:00.000Z" };
    db.insert(goalDateChanges).values([later, earlier, another]).run();
    const read = await app.inject({ method: "GET", url: "/api/goals/1" });
    const list = await app.inject({ method: "GET", url: "/api/goals" });

    expect(read.json().dateChanges).toEqual([earlier, later]);
    expect(list.json()).toHaveLength(2);
    for (const goal of list.json()) {
      expect(goal).not.toHaveProperty("dateChanges");
    }
    await app.close();
  });
});

describe("a goal's status", () => {
  it("follows the clock the routes are given", async () => {
    let now = new Date(2027, 9, 17, 23, 59, 59);
    const { app } = await buildTestApp({ now: () => now });
    async function statuses() {
      const created = await app.inject({ method: "POST", url: "/api/goals", payload: ACTIVE });
      const read = await app.inject({ method: "GET", url: "/api/goals/1" });
      const list = await app.inject({ method: "GET", url: "/api/goals" });
      return [created.json().status, read.json().status, list.json()[0].status];
    }

    expect(await statuses()).toEqual(["active", "active", "active"]);
    now = new Date(2027, 9, 18, 0, 0, 0);
    expect(await statuses()).toEqual(["missed", "missed", "missed"]);
    await app.close();
  });
});

describe("a goal's progress, pace and deliverables", () => {
  it("come from its own deliverables, which only a goal read alone has", async () => {
    const { app, db } = await buildTestApp();
    db.insert(goals).values([ACTIVE, ACTIVE, ACTIVE]).run();
    const late = { title: "Finish a 10 km race", startDate: "2027-02-01", dueDate: "2027-03-09" };
    const finishedOn = "2027-03-10";
    db.insert(deliverables)
      .values([
        { ...late, id: 1, goalId: 1 },
        { ...late, id: 2, goalId: 2, finishedOn },
        { ...late, id: 3, goalId: 1, startDate: "2027-01-01", finishedOn },
      ])
      .run();
    const expected = [
      { id: 1, progress: { finished: 1, total: 2 }, pace: "off_pace" },
      { id: 2, progress: { finished: 1, total: 1 }, pace: "on_pace" },
      { id: 3, progress: { finished: 0, total: 0 }, pace: null },
    ];
    const list = (await app.inject({ method: "GET", url: "/api/goals" })).json();

    expect(list).toEqual(expected.map((goal) => expect.objectContaining(goal)));
    for (const goal of list) {
      expect(goal).not.toHaveProperty("deliverables");
    }
    for (const goal of expected) {
      const read = await app.inject({ method: "GET", url: `/api/goals/${goal.id}` });
      expect(read.json()).toEqual(expect.objectContaining(goal));
    }

    const first = (await app.inject({ method: "GET", url: "/api/goals/1" })).json();
    const own = (await app.inject({ method: "GET", url: "/api/deliverables?goalId=1" })).json();
    expect(first.deliverables.map((row: { id: number }) => row.id)).toEqual([3, 1]);
    expect(first.deliverables).toEqual(own);
    await app.close();
  });
});

describe("GET /api/goals", () => {
  it("gives an empty list when there are no goals", async () => {
    const { app } = await buildTestApp();
    const response = await app.inject({ method: "GET", url: "/api/goals" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([]);
    await app.close();
  });

  it("gives every goal by target date and then id", async () => {
    const { app, db } = await buildTestApp();
    db.insert(goals)
      .values([
        { ...ACTIVE, id: 4 },
        { ...DROPPED, id: 3 },
        { ...ACTIVE, id: 2 },
        { ...MISSED, id: 5 },
        { ...ACHIEVED, id: 6 },
      ])
      .run();
    const response = await app.inject({ method: "GET", url: "/api/goals" });

    expect(response.json().map((goal: { id: number }) => goal.id)).toEqual([6, 5, 3, 2, 4]);
    await app.close();
  });

  it.each([
    ["active", ACTIVE],
    ["missed", MISSED],
    ["achieved", ACHIEVED],
    ["dropped", DROPPED],
  ])("gives only the %s goals when asked for them", async (status, goal) => {
    const { app, db } = await buildTestApp();
    db.insert(goals).values([ACTIVE, MISSED, ACHIEVED, DROPPED]).run();
    const response = await app.inject({ method: "GET", url: `/api/goals?status=${status}` });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([expect.objectContaining({ ...goal, status })]);
    await app.close();
  });
});

describe("POST /api/goals/:id/drop", () => {
  it("sets the goal aside, and keeps the first moment when it is dropped again", async () => {
    let now = new Date(2027, 2, 10, 9, 0);
    const droppedAt = now.toISOString();
    const { app, db } = await buildTestApp({ now: () => now });
    db.insert(goals).values([ACTIVE, ACTIVE]).run();
    async function idsIn(url: string) {
      const list = await app.inject({ method: "GET", url });
      return list.json().map((goal: { id: number }) => goal.id);
    }

    const dropped = await app.inject({ method: "POST", url: "/api/goals/1/drop" });
    const read = await app.inject({ method: "GET", url: "/api/goals/1" });
    expect(dropped.statusCode).toBe(200);
    expect(dropped.json()).toEqual(
      expect.objectContaining({ ...ACTIVE, id: 1, droppedAt, status: "dropped" }),
    );
    expect(dropped.json().dateChanges).toEqual([]);
    expect(read.json()).toEqual(dropped.json());
    expect(await idsIn("/api/goals?status=active")).toEqual([2]);
    expect(await idsIn("/api/goals")).toEqual([1, 2]);
    expect(await idsIn("/api/goals?status=dropped")).toEqual([1]);

    now = new Date(2027, 2, 11, 9, 0);
    const again = await app.inject({ method: "POST", url: "/api/goals/1/drop" });
    expect(again.statusCode).toBe(200);
    expect(again.json()).toEqual(dropped.json());
    await app.close();
  });
});

describe("POST /api/goals/:id/restore", () => {
  it.each([
    ["active", ACTIVE],
    ["missed", MISSED],
    ["achieved", ACHIEVED],
  ])("makes a dropped goal %s again, and then changes nothing", async (status, goal) => {
    const { app, db } = await buildTestApp();
    const { droppedAt } = DROPPED;
    db.insert(goals)
      .values([{ ...goal, droppedAt }, DROPPED])
      .run();

    // The second time, the goal isn't dropped any more.
    for (const _time of ["first", "second"]) {
      const restored = await app.inject({ method: "POST", url: "/api/goals/1/restore" });
      const read = await app.inject({ method: "GET", url: "/api/goals/1" });
      expect(restored.statusCode).toBe(200);
      expect(restored.json()).toEqual(
        expect.objectContaining({ achievedOn: null, ...goal, id: 1, droppedAt: null, status }),
      );
      expect(restored.json().dateChanges).toEqual([]);
      expect(read.json()).toEqual(restored.json());
    }
    const other = await app.inject({ method: "GET", url: "/api/goals/2" });
    expect(other.json()).toEqual(expect.objectContaining({ ...DROPPED, status: "dropped" }));
    await app.close();
  });
});

describe("DELETE /api/goals/:id", () => {
  it("deletes the goal and its deliverables, and leaves their tasks with none", async () => {
    const { app, db } = await buildTestApp();
    const race = { title: "Finish a race", startDate: "2027-03-01", dueDate: "2027-04-30" };
    db.insert(goals).values([ACTIVE, ACTIVE]).run();
    db.insert(deliverables)
      .values([
        { ...race, goalId: 1 },
        { ...race, goalId: 2 },
      ])
      .run();
    db.insert(tasks)
      .values([
        { title: "Run 5 km", position: 0, deliverableId: 1 },
        { title: "Run 10 km", position: 1, deliverableId: 2 },
      ])
      .run();
    const [firstTask, secondTask] = db.select().from(tasks).all();

    const deleted = await app.inject({ method: "DELETE", url: "/api/goals/1" });
    const read = await app.inject({ method: "GET", url: "/api/goals/1" });

    expect(deleted.statusCode).toBe(204);
    expect(deleted.body).toBe("");
    expect(read.statusCode).toBe(404);
    expect(db.select().from(goals).all()).toEqual([expect.objectContaining({ id: 2 })]);
    expect(db.select().from(deliverables).all()).toEqual([
      expect.objectContaining({ id: 2, goalId: 2 }),
    ]);
    expect(db.select().from(tasks).all()).toEqual([
      { ...firstTask, deliverableId: null },
      secondTask,
    ]);
    await app.close();
  });
});

describe.each([
  ["POST", "/drop"],
  ["POST", "/restore"],
  ["DELETE", ""],
] as const)("the id in %s /api/goals/:id%s", (method, action) => {
  it("is refused with 400 when it isn't a whole number from 1", async () => {
    const { app } = await buildTestApp();
    for (const id of ["0", "-1", "1.5", "seven"]) {
      const response = await app.inject({ method, url: `/api/goals/${id}${action}` });
      expect(response.statusCode, id).toBe(400);
      expect(ApiErrorSchema.parse(response.json()).code).toBe("invalid_input");
    }
    await app.close();
  });

  it("gets a 404 when no goal has it, and the other goals stay as they are", async () => {
    const { app, db } = await buildTestApp();
    db.insert(goals).values(DROPPED).run();
    const before = db.select().from(goals).all();
    const response = await app.inject({ method, url: `/api/goals/2${action}` });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      error: "There is no goal with that number.",
      code: "not_found",
    });
    expect(db.select().from(goals).all()).toEqual(before);
    await app.close();
  });
});

describe("bad input", () => {
  it.each([
    ["a blank title", "POST", "/api/goals", { ...ACTIVE, title: "   " }],
    ["a day that isn't real", "POST", "/api/goals", { ...ACTIVE, targetDate: "2027-02-31" }],
    ["id 0", "GET", "/api/goals/0", undefined],
    ["a negative id", "GET", "/api/goals/-1", undefined],
    ["an id that isn't whole", "GET", "/api/goals/1.5", undefined],
    ["an id that isn't a number", "GET", "/api/goals/seven", undefined],
    ["an unknown status", "GET", "/api/goals?status=late", undefined],
  ] as const)("is refused with 400: %s", async (_what, method, url, payload) => {
    const { app } = await buildTestApp();
    const response = await app.inject({ method, url, payload });

    expect(response.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(response.json()).code).toBe("invalid_input");
    await app.close();
  });
});
