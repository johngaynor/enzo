import { ApiErrorSchema } from "@enzo/shared";
import { describe, expect, it } from "vitest";
import { deliverableDateChanges, deliverables, goals, taskMoves, tasks } from "../db/schema.ts";
import { buildTestApp, TEST_NOW } from "../testApp.ts";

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
      movedFrom: null,
      dateChanges: [],
      tasks: [],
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

describe("PATCH /api/deliverables/:id", () => {
  const CHANGE = {
    id: 1,
    deliverableId: 1,
    oldDate: "2027-04-30",
    newDate: "2027-05-07",
    changedAt: TEST_NOW.toISOString(),
  };

  it.each([
    ["a title", { title: "Finish a 5 km race" }, {}],
    ["notes", { notes: "The one in the park" }, {}],
    ["null, which empties the notes", { notes: null }, {}],
    ["a start date", { startDate: "2027-03-05" }, {}],
    ["a due date", { dueDate: "2027-05-07" }, { movedFrom: "2027-04-30", dateChanges: [CHANGE] }],
    ["the due date it already has", { dueDate: "2027-04-30" }, {}],
    [
      "both dates, past the old due date",
      { startDate: "2027-05-01", dueDate: "2027-05-07" },
      { state: "upcoming", movedFrom: "2027-04-30", dateChanges: [CHANGE] },
    ],
    ["a goal", { goalId: 2 }, {}],
    ["nothing", {}, {}],
  ])("changes only what is sent: %s", async (_what, payload, workedOut) => {
    const { app, db } = await buildTestApp();
    db.insert(goals).values([GOAL, GOAL]).run();
    db.insert(deliverables)
      .values([{ ...RACE, notes: "The one by the river" }, RACE])
      .run();
    const [before, other] = db.select().from(deliverables).all();
    const edited = await app.inject({ method: "PATCH", url: "/api/deliverables/1", payload });
    const read = await app.inject({ method: "GET", url: "/api/deliverables/1" });

    expect(edited.statusCode).toBe(200);
    expect(edited.json()).toEqual({
      ...before,
      ...payload,
      state: "in_progress",
      dueAfterGoalTarget: false,
      movedFrom: null,
      dateChanges: [],
      tasks: [],
      ...workedOut,
    });
    expect(read.json()).toEqual(edited.json());
    expect(db.select().from(deliverables).all()).toEqual([{ ...before, ...payload }, other]);
    await app.close();
  });

  it("adds one entry for each change of the due date", async () => {
    let now = new Date("2027-03-10T09:00:00.000Z");
    const { app, db } = await buildTestApp({ now: () => now });
    db.insert(goals).values(GOAL).run();
    db.insert(deliverables).values(RACE).run();
    const patch = (dueDate: string) =>
      app.inject({ method: "PATCH", url: "/api/deliverables/1", payload: { dueDate } });
    await patch("2027-05-07");
    now = new Date("2027-04-02T18:30:00.000Z");
    const edited = await patch("2027-04-30");

    expect(edited.json().dateChanges).toEqual([
      { ...CHANGE, changedAt: "2027-03-10T09:00:00.000Z" },
      {
        id: 2,
        deliverableId: 1,
        oldDate: "2027-05-07",
        newDate: "2027-04-30",
        changedAt: "2027-04-02T18:30:00.000Z",
      },
    ]);
    await app.close();
  });

  const NOT_VALID = "Some of what was sent isn't valid.";
  const DUE_TOO_EARLY = "The due date can't be before the start date";
  const title = "Finish a 5 km race";

  it.each([
    [
      "only a due date, before the start date",
      1,
      { title, dueDate: "2027-02-28" },
      409,
      "due_before_start",
      DUE_TOO_EARLY,
    ],
    [
      "only a start date, after the due date",
      1,
      { title, startDate: "2027-05-01" },
      409,
      "due_before_start",
      DUE_TOO_EARLY,
    ],
    [
      "both dates in the wrong order",
      1,
      { title, startDate: "2027-05-07", dueDate: "2027-05-01" },
      400,
      "invalid_input",
      NOT_VALID,
    ],
    ["a blank title", 1, { title: "   ", dueDate: "2027-05-07" }, 400, "invalid_input", NOT_VALID],
    ["a day that isn't real", 1, { title, dueDate: "2027-02-31" }, 400, "invalid_input", NOT_VALID],
    ["a goal emptied", 1, { title, goalId: null }, 400, "invalid_input", NOT_VALID],
    ["id 0", 0, { title }, 400, "invalid_input", NOT_VALID],
    [
      "a deliverable that doesn't exist",
      2,
      { title, dueDate: "2027-05-07" },
      404,
      "not_found",
      "There is no deliverable with that number.",
    ],
    [
      "a goal that doesn't exist",
      1,
      { title, dueDate: "2027-05-07", goalId: 2 },
      404,
      "not_found",
      "There is no goal with that number.",
    ],
  ])("refuses %s and saves nothing", async (_what, id, payload, status, code, error) => {
    const { app, db } = await buildTestApp();
    db.insert(goals).values(GOAL).run();
    db.insert(deliverables).values(RACE).run();
    const rows = () => [db.select().from(goals).all(), db.select().from(deliverables).all()];
    const before = rows();
    const response = await app.inject({ method: "PATCH", url: `/api/deliverables/${id}`, payload });

    expect(response.statusCode).toBe(status);
    expect(ApiErrorSchema.parse(response.json())).toEqual(expect.objectContaining({ code, error }));
    expect(rows()).toEqual(before);
    expect(db.select().from(deliverableDateChanges).all()).toEqual([]);
    await app.close();
  });
});

describe("a deliverable's date changes", () => {
  it("are given oldest first with the deliverable read alone, and in a list only as the day it last moved from", async () => {
    const { app, db } = await buildTestApp();
    db.insert(goals).values(GOAL).run();
    db.insert(deliverables).values([RACE, RACE, RACE]).run();
    const later = {
      id: 1,
      deliverableId: 1,
      oldDate: "2027-04-23",
      newDate: "2027-04-30",
      changedAt: "2027-03-05T09:00:00.000Z",
    };
    const earlier = {
      id: 2,
      deliverableId: 1,
      oldDate: "2027-04-16",
      newDate: "2027-04-23",
      changedAt: "2027-03-01T09:00:00.000Z",
    };
    const another = {
      id: 3,
      deliverableId: 2,
      oldDate: "2027-05-07",
      newDate: "2027-04-30",
      changedAt: "2027-03-03T09:00:00.000Z",
    };
    db.insert(deliverableDateChanges).values([later, earlier, another]).run();
    const read = await app.inject({ method: "GET", url: "/api/deliverables/1" });
    const neverMoved = await app.inject({ method: "GET", url: "/api/deliverables/3" });
    const list = await app.inject({ method: "GET", url: "/api/deliverables" });
    const goal = await app.inject({ method: "GET", url: "/api/goals/1" });

    expect(read.json()).toEqual(
      expect.objectContaining({ dateChanges: [earlier, later], movedFrom: "2027-04-23" }),
    );
    expect(neverMoved.json()).toEqual(
      expect.objectContaining({ dateChanges: [], movedFrom: null }),
    );
    for (const listed of [list.json(), goal.json().deliverables]) {
      expect(listed).toEqual([
        expect.objectContaining({ id: 1, movedFrom: "2027-04-23" }),
        expect.objectContaining({ id: 2, movedFrom: "2027-05-07" }),
        expect.objectContaining({ id: 3, movedFrom: null }),
      ]);
      for (const deliverable of listed) {
        expect(deliverable).not.toHaveProperty("dateChanges");
      }
    }
    await app.close();
  });
});

describe("a deliverable's tasks", () => {
  it("are given with the deliverable alone, as the task list gives them, and not in a list", async () => {
    const { app, db } = await buildTestApp();
    db.insert(goals).values(GOAL).run();
    db.insert(deliverables).values([RACE, RACE]).run();
    const title = "Run 5 km";
    const day = "2027-03-10";
    db.insert(tasks)
      .values([
        { id: 1, title, position: 0, deliverableId: 1 },
        { id: 2, title, day, position: 1, deliverableId: 1 },
        { id: 3, title, day, position: 0, deliverableId: 2 },
      ])
      .run();
    const move = { taskId: 2, toDay: day, movedAt: "2027-03-09T09:00:00.000Z" };
    db.insert(taskMoves)
      .values([
        { ...move, fromDay: "2027-03-05", reason: "by_hand" },
        { ...move, fromDay: "2027-03-09", reason: "carry_over" },
      ])
      .run();
    const own = await app.inject({ method: "GET", url: "/api/tasks?deliverableId=1" });

    expect(own.json()).toEqual([
      expect.objectContaining({ id: 2, carryOverCount: 1, movedFrom: "2027-03-05" }),
      expect.objectContaining({ id: 1, carryOverCount: 0, movedFrom: null }),
    ]);
    for (const [method, rest, payload] of [
      ["GET", "", undefined],
      ["PATCH", "", { title: "Finish a 5 km race" }],
      ["POST", "/finish", undefined],
      ["POST", "/reopen", undefined],
    ] as const) {
      const one = await app.inject({ method, url: `/api/deliverables/1${rest}`, payload });
      expect(one.json().tasks).toEqual(own.json());
    }
    const list = await app.inject({ method: "GET", url: "/api/deliverables" });
    const goal = await app.inject({ method: "GET", url: "/api/goals/1" });
    for (const listed of [list.json(), goal.json().deliverables]) {
      expect(listed).toHaveLength(2);
      for (const deliverable of listed) {
        expect(deliverable).not.toHaveProperty("tasks");
      }
    }
    await app.close();
  });
});

describe("a deliverable's unfinished task from a past day", () => {
  it.each([
    ["reading", "GET", "", undefined],
    ["editing", "PATCH", "", { title: "Finish a 5 km race" }],
    ["finishing", "POST", "/finish", undefined],
    ["reopening", "POST", "/reopen", undefined],
  ] as const)("is given carried over by %s it", async (_what, method, rest, payload) => {
    const { app, db } = await buildTestApp({ now: () => new Date(2027, 2, 13, 9, 0) });
    db.insert(goals).values(GOAL).run();
    db.insert(deliverables).values(RACE).run();
    db.insert(tasks)
      .values({ title: "Run 5 km", day: "2027-03-10", position: 0, deliverableId: 1 })
      .run();
    const response = await app.inject({ method, url: `/api/deliverables/1${rest}`, payload });

    expect(response.statusCode).toBe(200);
    expect(response.json().tasks).toEqual([
      expect.objectContaining({ id: 1, day: "2027-03-13", carryOverCount: 3 }),
    ]);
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

describe.each([
  ["goals that aren't dropped", null],
  ["dropped goals", "2027-03-08T09:00:00.000Z"],
])("moving a deliverable between %s", (_which, droppedAt) => {
  const TODAY = "2027-03-10";
  const DONE = "2027-03-02";

  // Each pair is the goal it leaves, then the goal it goes to.
  it.each([
    {
      what: "an unfinished one, from finished ones to an achieved goal",
      finishedOn: null,
      others: [[DONE], [DONE]],
      before: [null, "2027-03-05"],
      after: [TODAY, null],
    },
    {
      what: "a finished one, from an achieved goal with another to an achieved goal",
      finishedOn: DONE,
      others: [[DONE], [DONE]],
      before: ["2027-03-04", "2027-03-05"],
      after: ["2027-03-04", "2027-03-05"],
    },
    {
      what: "the only one, finished, to a goal with none",
      finishedOn: DONE,
      others: [[], []],
      before: ["2027-03-04", null],
      after: [null, TODAY],
    },
  ])("updates whether both are achieved: $what", async ({ finishedOn, others, before, after }) => {
    const { app, db } = await buildTestApp();
    db.insert(goals)
      .values(before.map((achievedOn) => ({ ...GOAL, droppedAt, achievedOn })))
      .run();
    const rest = others.flatMap((days, index) =>
      days.map((day) => ({ ...RACE, goalId: index + 1, finishedOn: day })),
    );
    db.insert(deliverables)
      .values([{ ...RACE, finishedOn }, ...rest])
      .run();
    const payload = { goalId: 2 };
    const moved = await app.inject({ method: "PATCH", url: "/api/deliverables/1", payload });

    expect(moved.statusCode).toBe(200);
    for (const [index, achievedOn] of after.entries()) {
      const goal = await app.inject({ method: "GET", url: `/api/goals/${index + 1}` });
      const open = achievedOn === null ? "active" : "achieved";
      const status = droppedAt === null ? open : "dropped";
      expect(goal.json()).toEqual(expect.objectContaining({ achievedOn, droppedAt, status }));
    }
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
