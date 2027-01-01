import { ApiErrorSchema, type EditTask, type NewTask } from "@enzo/shared";
import { describe, expect, it } from "vitest";
import type { Db } from "../db/open.ts";
import { deliverables, goals, taskMoves, tasks } from "../db/schema.ts";
import { buildTestApp, TEST_NOW } from "../testApp.ts";

const DAY = "2027-03-10";
const OTHER_DAY = "2027-03-11";
const EMPTY_DAY = "2027-03-12";

function addRace(db: Db): void {
  db.insert(goals).values({ title: "Run a marathon", targetDate: "2027-10-17" }).run();
  db.insert(deliverables)
    .values({
      title: "Finish a 10 km race",
      goalId: 1,
      startDate: "2027-03-01",
      dueDate: "2027-04-30",
    })
    .run();
}

describe("POST /api/tasks", () => {
  const SAVED = [
    { title: "Stretch", day: DAY, position: 0 },
    { title: "Buy shoes", day: DAY, position: 4 },
    { title: "Call the dentist", day: OTHER_DAY, position: 7 },
    { title: "Read a book", position: 2 },
    { title: "Find a route", position: 9, deliverableId: 1 },
  ];

  it.each<[string, typeof SAVED, Partial<NewTask>, number]>([
    ["a day, the first task of all", [], { day: DAY }, 0],
    ["only a title, the first task of all", [], {}, 0],
    ["a day that has tasks, and a deliverable", SAVED, { day: DAY, deliverableId: 1 }, 5],
    ["a day that has none", SAVED, { day: EMPTY_DAY }, 0],
    ["only a title, after other unplanned ones", SAVED, {}, 10],
    ["an empty day, and a deliverable", SAVED, { day: null, deliverableId: 1 }, 10],
  ])("saves a task last in its list: %s", async (_what, saved, fields, position) => {
    const { app, db } = await buildTestApp();
    addRace(db);
    for (const task of saved) {
      db.insert(tasks).values(task).run();
    }
    const created = await app.inject({
      method: "POST",
      url: "/api/tasks",
      payload: { title: "Run 5 km", ...fields },
    });
    const filter = fields.day ? `day=${fields.day}` : "unplanned=true";
    const list = await app.inject({ method: "GET", url: `/api/tasks?${filter}` });

    expect(created.statusCode).toBe(201);
    expect(created.json()).toEqual({
      id: saved.length + 1,
      title: "Run 5 km",
      day: null,
      deliverableId: null,
      ...fields,
      doneOn: null,
      position,
      carryOverCount: 0,
      movedFrom: null,
    });
    expect(list.json().at(-1)).toEqual(created.json());
    await app.close();
  });

  it("answers 404 for a deliverable that doesn't exist, and saves nothing", async () => {
    const { app, db } = await buildTestApp();
    const response = await app.inject({
      method: "POST",
      url: "/api/tasks",
      payload: { title: "Run 5 km", day: DAY, deliverableId: 1 },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      error: "There is no deliverable with that number.",
      code: "not_found",
    });
    expect(db.select().from(tasks).all()).toEqual([]);
    await app.close();
  });
});

describe("GET /api/tasks", () => {
  it.each([
    ["a day's tasks, done ones too", `day=${DAY}`, [3, 2, 4, 1]],
    ["the unplanned tasks, those of a deliverable too", "unplanned=true", [7, 6, 8]],
    ["nothing for a day with no tasks", `day=${EMPTY_DAY}`, []],
    ["a deliverable's tasks, the unplanned ones last", "deliverableId=1", [2, 4, 5, 7, 6]],
    ["nothing for a deliverable with no tasks", "deliverableId=3", []],
    ["nothing for a deliverable that doesn't exist", "deliverableId=99", []],
  ])("gives %s, in order", async (_what, filter, ids) => {
    const { app, db } = await buildTestApp();
    // Deliverables 1, 2 and 3.
    addRace(db);
    addRace(db);
    addRace(db);
    const title = "Run 5 km";
    db.insert(tasks)
      .values([
        { id: 1, title, day: DAY, position: 2 },
        { id: 5, title, day: OTHER_DAY, position: 0, deliverableId: 1 },
        { id: 4, title, day: DAY, position: 1, deliverableId: 1 },
        { id: 2, title, day: DAY, position: 1, doneOn: DAY, deliverableId: 1 },
        { id: 3, title, day: DAY, position: 0, deliverableId: 2 },
        { id: 8, title, position: 1 },
        { id: 6, title, position: 1, deliverableId: 1 },
        { id: 7, title, position: 0, deliverableId: 1 },
      ])
      .run();
    const response = await app.inject({ method: "GET", url: `/api/tasks?${filter}` });

    expect(response.statusCode).toBe(200);
    expect(response.json().map((task: { id: number }) => task.id)).toEqual(ids);
    await app.close();
  });

  it("gives an empty list when no task is unplanned", async () => {
    const { app } = await buildTestApp();
    const response = await app.inject({ method: "GET", url: "/api/tasks?unplanned=true" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([]);
    await app.close();
  });

  it("gives each task what its own moves say", async () => {
    const { app, db } = await buildTestApp();
    const title = "Run 5 km";
    db.insert(tasks)
      .values([
        { id: 1, title, day: DAY, position: 0 },
        { id: 2, title, day: DAY, position: 1 },
        { id: 3, title, position: 0 },
      ])
      .run();
    const movedAt = "2027-03-09T09:00:00.000Z";
    const carried = { fromDay: "2027-03-09", toDay: DAY, reason: "carry_over", movedAt } as const;
    const byHand = { toDay: DAY, reason: "by_hand", movedAt } as const;
    db.insert(taskMoves)
      .values([
        { ...carried, taskId: 1 },
        { ...byHand, taskId: 2, fromDay: "2027-03-05" },
        { ...carried, taskId: 1 },
        { ...carried, taskId: 3 },
        { ...byHand, taskId: 3, fromDay: "2027-03-06", toDay: null },
      ])
      .run();
    const day = await app.inject({ method: "GET", url: `/api/tasks?day=${DAY}` });
    const unplanned = await app.inject({ method: "GET", url: "/api/tasks?unplanned=true" });

    expect(day.json()).toEqual([
      expect.objectContaining({ id: 1, carryOverCount: 2, movedFrom: null }),
      expect.objectContaining({ id: 2, carryOverCount: 0, movedFrom: "2027-03-05" }),
    ]);
    expect(unplanned.json()).toEqual([
      expect.objectContaining({ id: 3, carryOverCount: 1, movedFrom: "2027-03-06" }),
    ]);
    await app.close();
  });
});

describe("PATCH /api/tasks/:id", () => {
  const TASK = {
    title: "Run 5 km",
    day: DAY,
    deliverableId: 1,
    doneOn: "2027-03-09",
    position: 3,
  };
  const movedTo = (toDay: string | null) => [
    {
      id: 1,
      taskId: 1,
      fromDay: DAY,
      toDay,
      reason: "by_hand",
      movedAt: TEST_NOW.toISOString(),
    },
  ];

  it.each<
    [string, string | null, EditTask, number, string | null, ReturnType<typeof movedTo> | []]
  >([
    ["a title", DAY, { title: "Run 6 km" }, 3, null, []],
    ["another deliverable", DAY, { deliverableId: 2 }, 3, null, []],
    ["null, which takes it off its deliverable", DAY, { deliverableId: null }, 3, null, []],
    ["another day", DAY, { day: OTHER_DAY }, 8, DAY, movedTo(OTHER_DAY)],
    ["a day with no tasks", DAY, { day: EMPTY_DAY }, 0, DAY, movedTo(EMPTY_DAY)],
    ["null, which makes it unplanned", DAY, { day: null }, 10, DAY, movedTo(null)],
    ["the day it already has", DAY, { day: DAY }, 3, null, []],
    ["a title and a day", DAY, { title: "Run 6 km", day: OTHER_DAY }, 8, DAY, movedTo(OTHER_DAY)],
    ["nothing", DAY, {}, 3, null, []],
    ["a day for an unplanned task", null, { day: DAY }, 6, null, []],
    ["null for an unplanned task", null, { day: null }, 3, null, []],
  ])("changes only what is sent: %s", async (_what, day, payload, position, movedFrom, moves) => {
    const { app, db } = await buildTestApp();
    addRace(db);
    addRace(db);
    db.insert(tasks)
      .values([
        { ...TASK, day },
        { title: "Stretch", day: DAY, position: 5 },
        { title: "Call the dentist", day: OTHER_DAY, position: 7 },
        { title: "Read a book", position: 9 },
      ])
      .run();
    const [before, ...others] = db.select().from(tasks).all();
    const edited = await app.inject({ method: "PATCH", url: "/api/tasks/1", payload });
    const after = { ...before, ...payload, position };

    expect(edited.statusCode).toBe(200);
    expect(edited.json()).toEqual({ ...after, carryOverCount: 0, movedFrom });
    expect(db.select().from(tasks).all()).toEqual([after, ...others]);
    expect(db.select().from(taskMoves).all()).toEqual(moves);
    await app.close();
  });

  const title = "Run 6 km";
  const day = OTHER_DAY;
  const NOT_VALID = [400, "invalid_input", "Some of what was sent isn't valid."] as const;

  it.each([
    ["a blank title", "1", { title: "   ", day }, ...NOT_VALID],
    ["a day that isn't real", "1", { title, day: "2027-02-31" }, ...NOT_VALID],
    ["id 0", "0", { title, day }, ...NOT_VALID],
    ["a negative id", "-1", { title, day }, ...NOT_VALID],
    ["an id that isn't whole", "1.5", { title, day }, ...NOT_VALID],
    ["an id that isn't a number", "seven", { title, day }, ...NOT_VALID],
    ["deliverable 0", "1", { title, day, deliverableId: 0 }, ...NOT_VALID],
    ["a negative deliverable id", "1", { title, day, deliverableId: -1 }, ...NOT_VALID],
    ["a deliverable id that isn't whole", "1", { title, day, deliverableId: 1.5 }, ...NOT_VALID],
    ["a deliverable id sent as text", "1", { title, day, deliverableId: "1" }, ...NOT_VALID],
    [
      "a task that doesn't exist",
      "2",
      { title, day },
      404,
      "not_found",
      "There is no task with that number.",
    ],
    [
      "a deliverable that doesn't exist",
      "1",
      { title, day, deliverableId: 2 },
      404,
      "not_found",
      "There is no deliverable with that number.",
    ],
  ] as const)("refuses %s and saves nothing", async (_what, id, payload, status, code, error) => {
    const { app, db } = await buildTestApp();
    addRace(db);
    db.insert(tasks).values(TASK).run();
    const before = db.select().from(tasks).all();
    const response = await app.inject({ method: "PATCH", url: `/api/tasks/${id}`, payload });

    expect(response.statusCode).toBe(status);
    expect(ApiErrorSchema.parse(response.json())).toEqual(expect.objectContaining({ code, error }));
    expect(db.select().from(tasks).all()).toEqual(before);
    expect(db.select().from(taskMoves).all()).toEqual([]);
    await app.close();
  });
});

describe("POST /api/tasks/:id/complete and /api/tasks/:id/reopen", () => {
  it.each([
    ["the day before", "2027-03-09", DAY, OTHER_DAY],
    ["the day itself", DAY, DAY, OTHER_DAY],
    ["the day after", OTHER_DAY, OTHER_DAY, OTHER_DAY],
    ["no day", null, null, null],
  ])("completes and reopens a task planned for %s", async (_what, day, completedOn, reopenedOn) => {
    let now = new Date(2027, 2, 10, 23, 59, 59);
    const { app, db } = await buildTestApp({ now: () => now });
    const title = "Run 5 km";
    db.insert(tasks)
      .values([
        { title, day, position: 3 },
        { title, day, position: 3, doneOn: "2027-03-08" },
      ])
      .run();
    const movedAt = "2027-03-08T09:00:00.000Z";
    const move = { taskId: 1, toDay: "2027-03-08", movedAt };
    db.insert(taskMoves)
      .values([
        { ...move, fromDay: "2027-03-07", reason: "carry_over" },
        { ...move, fromDay: "2027-03-06", reason: "by_hand" },
      ])
      .run();
    const [saved, other] = db.select().from(tasks).all();
    let task = saved;
    const moves = db.select().from(taskMoves).all();

    /** Expects the task on `toDay` from here on, carried over at `now` if that is another day. */
    function expectCarriedTo(toDay: string | null) {
      if (task && toDay !== task.day) {
        const carried = { fromDay: task.day, toDay, reason: "carry_over" as const };
        moves.push({ ...carried, id: moves.length + 1, taskId: 1, movedAt: now.toISOString() });
        task = { ...task, day: toDay, position: 0 };
      }
    }

    async function expectDoneOn(action: "complete" | "reopen", doneOn: string | null) {
      const response = await app.inject({ method: "POST", url: `/api/tasks/1/${action}` });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        ...task,
        doneOn,
        carryOverCount: moves.length - 1,
        movedFrom: "2027-03-06",
      });
      expect(db.select().from(tasks).all()).toEqual([{ ...task, doneOn }, other]);
      expect(db.select().from(taskMoves).all()).toEqual(moves);
    }

    expectCarriedTo(completedOn);
    await expectDoneOn("complete", "2027-03-10");
    now = new Date(2027, 2, 11, 9, 0);
    await expectDoneOn("complete", "2027-03-10");
    expectCarriedTo(reopenedOn);
    await expectDoneOn("reopen", null);
    await expectDoneOn("reopen", null);
    await app.close();
  });
});

describe("completing and reopening on the list of a day", () => {
  const TODAY = OTHER_DAY;
  const MORNING = new Date(2027, 2, 11, 9, 0);
  const AFTER_NOON = new Date(2027, 2, 11, 12, 1);
  const at = (date: number, hour: number) => new Date(2027, 2, date, hour).toISOString();

  type Move = Omit<typeof taskMoves.$inferInsert, "id" | "taskId">;
  type Saved = { day: string | null; doneOn?: string; moves: Move[] };

  const OLDER: Move = {
    fromDay: "2027-03-09",
    toDay: DAY,
    reason: "carry_over",
    movedAt: at(10, 0),
  };
  const CARRIED: Move = { fromDay: DAY, toDay: TODAY, reason: "carry_over", movedAt: at(11, 0) };
  const AGAIN: Move = { ...CARRIED, movedAt: at(11, 8) };
  const BACK: Move = { fromDay: TODAY, toDay: DAY, reason: "by_hand", movedAt: at(11, 8) };
  const TO_LATER: Move = { ...BACK, toDay: "2027-03-15" };
  const BY_HAND: Move = { fromDay: DAY, toDay: TODAY, reason: "by_hand", movedAt: at(10, 8) };

  const carried: Saved = { day: TODAY, moves: [OLDER, CARRIED] };
  const carriedAndDone: Saved = { ...carried, doneOn: TODAY };
  const doneYesterday: Saved = { day: DAY, doneOn: DAY, moves: [] };
  const doneToday: Saved = { day: TODAY, doneOn: TODAY, moves: [] };
  const movedByHand: Saved = { day: TODAY, moves: [BY_HAND] };
  const unplanned: Saved = { day: null, moves: [] };

  /** The app at `now` with the task as number 1, and another one carried over from yesterday. */
  async function appWith({ day, doneOn, moves }: Saved, now: Date) {
    const { app, db } = await buildTestApp({ now: () => now });
    db.insert(tasks)
      .values([
        { title: "Run 5 km", day, doneOn, position: 3 },
        { title: "Stretch", day: TODAY, position: 0 },
      ])
      .run();
    db.insert(taskMoves)
      .values([{ ...CARRIED, taskId: 2 }, ...moves.map((move) => ({ ...move, taskId: 1 }))])
      .run();
    const rows = () => ({
      tasks: db.select().from(tasks).all(),
      moves: db.select().from(taskMoves).all(),
    });
    return { app, rows };
  }

  // The last number is how many of the task's moves are kept, from the first.
  it.each<[string, Saved, object | undefined, string, string, number]>([
    ["yesterday's, carried over once", carried, { day: DAY }, DAY, DAY, 1],
    [
      "yesterday's, moved by hand since",
      { day: "2027-03-15", moves: [OLDER, CARRIED, TO_LATER] },
      { day: DAY },
      DAY,
      DAY,
      1,
    ],
    [
      "yesterday's, carried over twice",
      { day: TODAY, moves: [OLDER, CARRIED, BACK, AGAIN] },
      { day: DAY },
      DAY,
      DAY,
      1,
    ],
    ["today's", carried, { day: TODAY }, TODAY, TODAY, 2],
    ["no day", carried, {}, TODAY, TODAY, 2],
    ["no body", carried, undefined, TODAY, TODAY, 2],
    ["a later day's", { day: EMPTY_DAY, moves: [] }, { day: EMPTY_DAY }, EMPTY_DAY, TODAY, 0],
    ["yesterday's, done today already", carriedAndDone, { day: DAY }, TODAY, TODAY, 2],
    ["yesterday's, done and not on it", doneToday, { day: DAY }, TODAY, TODAY, 0],
  ])(
    "completes a task on the list of the day sent: %s",
    async (_what, saved, payload, day, doneOn, kept) => {
      const { app, rows } = await appWith(saved, MORNING);
      const before = rows();
      const [task, other] = before.tasks;
      const response = await app.inject({
        method: "POST",
        url: "/api/tasks/1/complete",
        payload,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        ...task,
        day,
        doneOn,
        carryOverCount: kept,
        movedFrom: null,
      });
      expect(rows()).toEqual({
        tasks: [{ ...task, day, doneOn }, other],
        moves: before.moves.slice(0, 1 + kept),
      });
      for (const listed of [DAY, TODAY]) {
        const list = await app.inject({ method: "GET", url: `/api/tasks?day=${listed}` });
        const ids = list.json().map((each: { id: number }) => each.id);
        expect(ids.includes(1)).toBe(listed === day);
      }
      await app.close();
    },
  );

  it.each<[string, Saved, string, Move[]]>([
    [
      "yesterday's, which carries it over again",
      doneYesterday,
      DAY,
      [{ ...CARRIED, movedAt: MORNING.toISOString() }],
    ],
    ["yesterday's, done today", carriedAndDone, DAY, []],
    ["today's", carriedAndDone, TODAY, []],
  ])("reopens a task on the list of the day sent: %s", async (_what, saved, day, added) => {
    const { app, rows } = await appWith(saved, MORNING);
    const before = rows();
    const [task, other] = before.tasks;
    const response = await app.inject({
      method: "POST",
      url: "/api/tasks/1/reopen",
      payload: { day },
    });
    // One that is carried over again goes after the other task, which is at 0.
    const reopened = { ...task, day: TODAY, doneOn: null, position: added.length > 0 ? 1 : 3 };

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      ...reopened,
      carryOverCount: saved.moves.length + added.length,
      movedFrom: null,
    });
    expect(rows()).toEqual({
      tasks: [reopened, other],
      moves: [
        ...before.moves,
        ...added.map((move) => ({ ...move, id: before.moves.length + 1, taskId: 1 })),
      ],
    });
    await app.close();
  });

  const FROZEN = [409, "day_frozen", "That day is frozen."] as const;
  const NOT_ON_DAY = [409, "task_not_on_day", "That task isn't on that day's list."] as const;
  const NOT_VALID = [400, "invalid_input", "Some of what was sent isn't valid."] as const;
  const UNREAL = "2027-02-31";

  it.each<[string, Date, string, Saved, string | undefined, number, string, string]>([
    ["completing on a frozen day", AFTER_NOON, "complete", carried, DAY, ...FROZEN],
    ["completing a done one there", AFTER_NOON, "complete", doneYesterday, DAY, ...FROZEN],
    ["reopening on a frozen day", AFTER_NOON, "reopen", carried, DAY, ...FROZEN],
    ["reopening one done on a frozen day", AFTER_NOON, "reopen", doneYesterday, DAY, ...FROZEN],
    ["the same with today sent", AFTER_NOON, "reopen", doneYesterday, TODAY, ...FROZEN],
    ["the same with no day sent", AFTER_NOON, "reopen", doneYesterday, undefined, ...FROZEN],
    ["completing one that left by hand", MORNING, "complete", movedByHand, DAY, ...NOT_ON_DAY],
    ["reopening one that left by hand", MORNING, "reopen", movedByHand, DAY, ...NOT_ON_DAY],
    ["reopening a done one of another day", MORNING, "reopen", doneToday, DAY, ...NOT_ON_DAY],
    ["completing an unplanned one", MORNING, "complete", unplanned, TODAY, ...NOT_ON_DAY],
    ["completing on a later day", MORNING, "complete", carried, EMPTY_DAY, ...NOT_ON_DAY],
    ["completing on an unreal day", MORNING, "complete", carried, UNREAL, ...NOT_VALID],
    ["reopening on an unreal day", MORNING, "reopen", carriedAndDone, UNREAL, ...NOT_VALID],
  ])(
    "refuses to complete or reopen a task, and changes nothing: %s",
    async (_what, now, action, saved, day, status, code, error) => {
      const { app, rows } = await appWith(saved, now);
      const before = rows();
      const response = await app.inject({
        method: "POST",
        url: `/api/tasks/1/${action}`,
        payload: day && { day },
      });

      expect(response.statusCode).toBe(status);
      expect(ApiErrorSchema.parse(response.json())).toEqual(
        expect.objectContaining({ code, error }),
      );
      expect(rows()).toEqual(before);
      await app.close();
    },
  );

  it("keeps what was carried over first when it then refuses", async () => {
    const { app, rows } = await appWith({ day: DAY, moves: [] }, AFTER_NOON);
    const response = await app.inject({
      method: "POST",
      url: "/api/tasks/1/complete",
      payload: { day: DAY },
    });

    expect(response.statusCode).toBe(409);
    expect(rows().tasks[0]).toEqual(expect.objectContaining({ day: TODAY, doneOn: null }));
    expect(rows().moves.filter(({ taskId }) => taskId === 1)).toEqual([
      { ...CARRIED, id: 2, taskId: 1, movedAt: AFTER_NOON.toISOString() },
    ]);
    await app.close();
  });
});

describe("an unfinished task from a past day", () => {
  const TODAY = "2027-03-13";
  const title = "Run 5 km";
  const CARRIED = { id: 1, day: TODAY, doneOn: null, carryOverCount: 3 };
  const one = (fields: object) => expect.objectContaining(fields);

  it.each([
    ["creating another", "POST", "", { title, day: TODAY }, null, one({ id: 2, position: 1 })],
    ["the day's list", "GET", `?day=${TODAY}`, undefined, null, [one(CARRIED)]],
    ["the deliverable's list", "GET", "?deliverableId=1", undefined, null, [one(CARRIED)]],
    ["a reorder", "POST", "/reorder", { day: TODAY, taskIds: [1] }, null, [one(CARRIED)]],
    ["an edit", "PATCH", "/1", { title: "Run 6 km" }, null, one(CARRIED)],
    ["completing it", "POST", "/1/complete", undefined, null, one({ ...CARRIED, doneOn: TODAY })],
    ["reopening it", "POST", "/1/reopen", undefined, "2027-03-12", one(CARRIED)],
  ] as const)(
    "is carried over first, with no job run: %s",
    async (_what, method, rest, payload, doneOn, answer) => {
      const { app, db } = await buildTestApp({ now: () => new Date(2027, 2, 13, 9, 0) });
      addRace(db);
      db.insert(tasks).values({ title, day: DAY, position: 0, deliverableId: 1, doneOn }).run();
      const response = await app.inject({ method, url: `/api/tasks${rest}`, payload });

      expect(response.json()).toEqual(answer);
      await app.close();
    },
  );
});

describe("putting a task on yesterday", () => {
  // Task 1 is on today, March 11, and task 2 was left unfinished yesterday.
  const SAVED = [
    { id: 1, title: "Run 5 km", day: OTHER_DAY, position: 0 },
    { id: 2, title: "Stretch", day: DAY, position: 0 },
  ];
  const payload = { title: "Run 6 km", day: DAY };
  const WRITES = [
    ["creating one", "POST", "", 201, { id: 3, movedFrom: null }],
    ["moving one", "PATCH", "/1", 200, { id: 1, movedFrom: OTHER_DAY }],
  ] as const;

  it.each(WRITES)(
    "is answered before noon with the task carried over: %s",
    async (_what, method, rest, status, fields) => {
      const { app, db } = await buildTestApp({ now: () => new Date(2027, 2, 11, 11, 59) });
      db.insert(tasks).values(SAVED).run();
      const response = await app.inject({ method, url: `/api/tasks${rest}`, payload });

      expect(response.statusCode).toBe(status);
      expect(response.json()).toEqual({
        ...fields,
        title: "Run 6 km",
        day: OTHER_DAY,
        deliverableId: null,
        doneOn: null,
        position: 2,
        carryOverCount: 1,
      });
      await app.close();
    },
  );

  it.each(WRITES)(
    "is refused after noon, and keeps what was carried over: %s",
    async (_what, method, rest) => {
      const { app, db } = await buildTestApp({ now: () => new Date(2027, 2, 11, 12, 1) });
      db.insert(tasks).values(SAVED).run();
      const [today, yesterday] = db.select().from(tasks).all();
      const response = await app.inject({ method, url: `/api/tasks${rest}`, payload });

      expect(response.statusCode).toBe(409);
      expect(response.json()).toEqual({ error: "That day is frozen.", code: "day_frozen" });
      expect(db.select().from(tasks).all()).toEqual([
        today,
        { ...yesterday, day: OTHER_DAY, position: 1 },
      ]);
      expect(db.select().from(taskMoves).all()).toEqual([
        expect.objectContaining({ taskId: 2, fromDay: DAY, reason: "carry_over" }),
      ]);
      await app.close();
    },
  );
});

describe("a done task of yesterday", () => {
  const BEFORE_NOON = new Date(2027, 2, 11, 11, 59);
  const AFTER_NOON = new Date(2027, 2, 11, 12, 1);
  const SAVED = [
    { id: 1, title: "Run 5 km", day: DAY, position: 0, doneOn: DAY, deliverableId: 1 },
    { id: 2, title: "Stretch", day: DAY, position: 1, doneOn: DAY },
  ];
  const MOVE = {
    taskId: 2,
    fromDay: "2027-03-05",
    toDay: DAY,
    reason: "by_hand",
    movedAt: "2027-03-09T09:00:00.000Z",
  } as const;

  it.each([
    ["moving it to today", "PATCH", "/1", { day: OTHER_DAY }],
    ["making it unplanned", "PATCH", "/1", { day: null }],
    ["reordering its day", "POST", "/reorder", { day: DAY, taskIds: [2, 1] }],
    ["reordering its day with other tasks", "POST", "/reorder", { day: DAY, taskIds: [] }],
  ] as const)("stays in place after noon: %s", async (_what, method, rest, payload) => {
    const { app, db } = await buildTestApp({ now: () => AFTER_NOON });
    addRace(db);
    db.insert(tasks).values(SAVED).run();
    db.insert(taskMoves).values(MOVE).run();
    const tasksBefore = db.select().from(tasks).all();
    const movesBefore = db.select().from(taskMoves).all();
    const response = await app.inject({ method, url: `/api/tasks${rest}`, payload });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: "That day is frozen.", code: "day_frozen" });
    expect(db.select().from(tasks).all()).toEqual(tasksBefore);
    expect(db.select().from(taskMoves).all()).toEqual(movesBefore);
    await app.close();
  });

  it.each([
    ["today", OTHER_DAY],
    ["unplanned", null],
  ])("can be moved before noon: to %s", async (_what, day) => {
    const { app, db } = await buildTestApp({ now: () => BEFORE_NOON });
    addRace(db);
    db.insert(tasks).values(SAVED).run();
    const response = await app.inject({ method: "PATCH", url: "/api/tasks/1", payload: { day } });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(
      expect.objectContaining({ id: 1, day, doneOn: DAY, movedFrom: DAY }),
    );
    await app.close();
  });

  it("can be reordered before noon, without the tasks carried over", async () => {
    const { app, db } = await buildTestApp({ now: () => BEFORE_NOON });
    addRace(db);
    db.insert(tasks)
      .values([...SAVED, { id: 3, title: "Buy shoes", day: DAY, position: 2 }])
      .run();
    const list = () => app.inject({ method: "GET", url: `/api/tasks?day=${DAY}` });
    const reorder = (taskIds: number[]) =>
      app.inject({ method: "POST", url: "/api/tasks/reorder", payload: { day: DAY, taskIds } });
    const idsOf = (response: { json: () => { id: number }[] }) =>
      response.json().map(({ id }) => id);

    expect(idsOf(await list())).toEqual([1, 2]);
    const withCarried = await reorder([3, 2, 1]);
    expect(withCarried.statusCode).toBe(409);
    expect(withCarried.json().code).toBe("day_tasks_changed");
    const reordered = await reorder([2, 1]);
    expect(reordered.statusCode).toBe(200);
    expect(idsOf(reordered)).toEqual([2, 1]);
    expect((await list()).json()).toEqual(reordered.json());
    await app.close();
  });

  it.each([
    ["another title", "PATCH", { title: "Run 6 km" }, 200],
    ["another deliverable", "PATCH", { deliverableId: 2 }, 200],
    ["the day it has already", "PATCH", { day: DAY }, 200],
    ["a delete", "DELETE", undefined, 204],
  ] as const)("still takes a correction after noon: %s", async (_what, method, payload, status) => {
    const { app, db } = await buildTestApp({ now: () => AFTER_NOON });
    addRace(db);
    addRace(db);
    db.insert(tasks).values(SAVED).run();
    const [task, ...others] = db.select().from(tasks).all();
    const response = await app.inject({ method, url: "/api/tasks/1", payload });
    const left = method === "DELETE" ? [] : [{ ...task, ...payload }];

    expect(response.statusCode).toBe(status);
    expect(db.select().from(tasks).all()).toEqual([...left, ...others]);
    expect(db.select().from(taskMoves).all()).toEqual([]);
    await app.close();
  });
});

describe("a missing row", () => {
  it.each([
    ["one to complete", "complete"],
    ["one to reopen", "reopen"],
  ])("is answered with 404: %s", async (_what, action) => {
    const { app, db } = await buildTestApp();
    db.insert(tasks)
      .values({ title: "Run 5 km", day: DAY, position: 0, doneOn: "2027-03-09" })
      .run();
    const before = db.select().from(tasks).all();
    const response = await app.inject({ method: "POST", url: `/api/tasks/2/${action}` });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      error: "There is no task with that number.",
      code: "not_found",
    });
    expect(db.select().from(tasks).all()).toEqual(before);
    await app.close();
  });
});

describe("POST /api/tasks/reorder", () => {
  const url = "/api/tasks/reorder";
  const title = "Run 5 km";
  const SAVED = [
    { id: 1, title, day: DAY, position: 0 },
    { id: 2, title, day: DAY, position: 4, doneOn: DAY },
    { id: 3, title, day: DAY, position: 4 },
    { id: 4, title, day: OTHER_DAY, position: 7 },
    { id: 5, title, position: 2 },
  ];

  it("saves the order sent, and a task added later comes last", async () => {
    const { app, db } = await buildTestApp();
    db.insert(tasks).values(SAVED).run();
    db.insert(taskMoves)
      .values({
        taskId: 1,
        fromDay: "2027-03-05",
        toDay: DAY,
        reason: "by_hand",
        movedAt: "2027-03-09T09:00:00.000Z",
      })
      .run();
    const otherTasks = () =>
      db
        .select()
        .from(tasks)
        .all()
        .filter((task) => task.day !== DAY);
    const before = otherTasks();
    const payload = { day: DAY, taskIds: [3, 1, 2] };
    const reordered = await app.inject({ method: "POST", url, payload });
    const list = await app.inject({ method: "GET", url: `/api/tasks?day=${DAY}` });

    expect(reordered.statusCode).toBe(200);
    expect(reordered.json()).toEqual([
      expect.objectContaining({ id: 3, position: 0, movedFrom: null }),
      expect.objectContaining({ id: 1, position: 1, movedFrom: "2027-03-05" }),
      expect.objectContaining({ id: 2, position: 2, doneOn: DAY }),
    ]);
    expect(list.json()).toEqual(reordered.json());
    expect(otherTasks()).toEqual(before);

    const added = await app.inject({
      method: "POST",
      url: "/api/tasks",
      payload: { title, day: DAY },
    });
    const longer = await app.inject({ method: "GET", url: `/api/tasks?day=${DAY}` });
    expect(longer.json()).toEqual([...reordered.json(), added.json()]);
    await app.close();
  });

  it.each([
    ["one of the day's tasks missing", [3, 1]],
    ["a task of another day", [3, 1, 2, 4]],
    ["a task that doesn't exist", [3, 1, 2, 6]],
  ])("answers 409 and saves nothing for a list with %s", async (_what, taskIds) => {
    const { app, db } = await buildTestApp();
    db.insert(tasks).values(SAVED).run();
    const rows = () => db.select().from(tasks).all();
    const before = rows();
    const response = await app.inject({ method: "POST", url, payload: { day: DAY, taskIds } });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({
      error: "The tasks of that day have changed. Load them again.",
      code: "day_tasks_changed",
    });
    expect(rows()).toEqual(before);
    await app.close();
  });
});

describe("DELETE /api/tasks/:id", () => {
  const title = "Run 5 km";
  const move = {
    fromDay: "2027-03-09",
    toDay: DAY,
    reason: "carry_over",
    movedAt: "2027-03-09T09:00:00.000Z",
  } as const;

  it("deletes the task and its moves, and leaves the others as they are", async () => {
    const { app, db } = await buildTestApp();
    db.insert(tasks)
      .values([
        { id: 1, title, day: DAY, position: 0 },
        { id: 2, title, day: DAY, position: 1 },
        { id: 3, title, day: DAY, position: 2 },
        { id: 4, title, day: OTHER_DAY, position: 1 },
        { id: 5, title, position: 1 },
      ])
      .run();
    db.insert(taskMoves)
      .values([5, 4, 3, 2, 1].map((taskId) => ({ ...move, taskId })))
      .run();
    const tasksBefore = db.select().from(tasks).all();
    const movesBefore = db.select().from(taskMoves).all();

    const deleted = await app.inject({ method: "DELETE", url: "/api/tasks/2" });
    const list = await app.inject({ method: "GET", url: `/api/tasks?day=${DAY}` });

    expect(deleted.statusCode).toBe(204);
    expect(deleted.body).toBe("");
    expect(db.select().from(tasks).all()).toEqual(tasksBefore.filter(({ id }) => id !== 2));
    expect(db.select().from(taskMoves).all()).toEqual(
      movesBefore.filter(({ taskId }) => taskId !== 2),
    );
    expect(list.json().map((task: { id: number }) => task.id)).toEqual([1, 3]);
    await app.close();
  });

  it("answers 404 for a task that doesn't exist, and deletes nothing", async () => {
    const { app, db } = await buildTestApp();
    db.insert(tasks).values({ id: 1, title, day: DAY, position: 0 }).run();
    db.insert(taskMoves)
      .values({ ...move, taskId: 1 })
      .run();
    const tasksBefore = db.select().from(tasks).all();
    const movesBefore = db.select().from(taskMoves).all();
    const response = await app.inject({ method: "DELETE", url: "/api/tasks/2" });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      error: "There is no task with that number.",
      code: "not_found",
    });
    expect(db.select().from(tasks).all()).toEqual(tasksBefore);
    expect(db.select().from(taskMoves).all()).toEqual(movesBefore);
    await app.close();
  });
});

describe("bad input", () => {
  const title = "Run 5 km";

  it.each([
    ["a blank title", "POST", "", { title: "   " }],
    ["a new one on a day that isn't real", "POST", "", { title, day: "2027-02-31" }],
    ["a new one for deliverable 0", "POST", "", { title, deliverableId: 0 }],
    ["a new one for a negative deliverable id", "POST", "", { title, deliverableId: -1 }],
    ["a new one for a deliverable id that isn't whole", "POST", "", { title, deliverableId: 1.5 }],
    ["a new one for a deliverable id sent as text", "POST", "", { title, deliverableId: "1" }],
    ["an order for no day", "POST", "/reorder", { taskIds: [1] }],
    ["an order for an unreal day", "POST", "/reorder", { day: "2027-02-31", taskIds: [1] }],
    ["an order with id 0", "POST", "/reorder", { day: DAY, taskIds: [1, 0] }],
    ["an order with an id that isn't whole", "POST", "/reorder", { day: DAY, taskIds: [1.5] }],
    ["an order with the same id twice", "POST", "/reorder", { day: DAY, taskIds: [1, 2, 1] }],
    ["a list with no filter", "GET", "", undefined],
    ["the list of a day that isn't real", "GET", "?day=2027-02-31", undefined],
    ["a list with both filters", "GET", `?day=${DAY}&unplanned=true`, undefined],
    ["a list with unplanned set to false", "GET", "?unplanned=false", undefined],
    ["a list with unplanned left empty", "GET", "?unplanned=", undefined],
    ["a day's list with unplanned set to false", "GET", `?day=${DAY}&unplanned=false`, undefined],
    ["the list of deliverable 0", "GET", "?deliverableId=0", undefined],
    ["the list of a negative deliverable id", "GET", "?deliverableId=-1", undefined],
    ["the list of a deliverable id that isn't whole", "GET", "?deliverableId=1.5", undefined],
    ["the list of a deliverable id that isn't a number", "GET", "?deliverableId=seven", undefined],
    ["the list of a deliverable id left empty", "GET", "?deliverableId=", undefined],
    ["a deliverable's list for a day", "GET", `?deliverableId=1&day=${DAY}`, undefined],
    ["a deliverable's unplanned list", "GET", "?deliverableId=1&unplanned=true", undefined],
    [
      "a list with all three filters",
      "GET",
      `?deliverableId=1&day=${DAY}&unplanned=true`,
      undefined,
    ],
    ["completing id 0", "POST", "/0/complete", undefined],
    ["completing a negative id", "POST", "/-1/complete", undefined],
    ["completing an id that isn't whole", "POST", "/1.5/complete", undefined],
    ["completing an id that isn't a number", "POST", "/seven/complete", undefined],
    ["reopening id 0", "POST", "/0/reopen", undefined],
    ["reopening a negative id", "POST", "/-1/reopen", undefined],
    ["reopening an id that isn't whole", "POST", "/1.5/reopen", undefined],
    ["reopening an id that isn't a number", "POST", "/seven/reopen", undefined],
    ["deleting id 0", "DELETE", "/0", undefined],
    ["deleting a negative id", "DELETE", "/-1", undefined],
    ["deleting an id that isn't whole", "DELETE", "/1.5", undefined],
    ["deleting an id that isn't a number", "DELETE", "/seven", undefined],
  ] as const)("is refused with 400: %s", async (_what, method, rest, payload) => {
    const { app, db } = await buildTestApp();
    addRace(db);
    const response = await app.inject({ method, url: `/api/tasks${rest}`, payload });

    expect(response.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(response.json()).code).toBe("invalid_input");
    expect(db.select().from(tasks).all()).toEqual([]);
    await app.close();
  });
});
