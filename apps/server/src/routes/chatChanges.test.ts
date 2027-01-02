import { ApiErrorSchema, type NewTask } from "@enzo/shared";
import type { FastifyInstance } from "fastify";
import { describe, expect, it, vi } from "vitest";
import type { ChatModel } from "../ai/model/model.ts";
import { createScriptedModel, type ScriptedStep } from "../ai/model/scripted.ts";
import { readEveryTable } from "../db/export.ts";
import type { Db } from "../db/open.ts";
import { deliverables, goals, tasks } from "../db/schema.ts";
import { setSetting } from "../db/settings.ts";
import { addTokenUse } from "../db/tokenUses.ts";
import { buildTestApp, openTestDatabase, TEST_NOW } from "../testApp.ts";

const TODAY = "2027-03-10";
const YESTERDAY = "2027-03-09";
const PHYSIO: NewTask = { title: "Book the physio", day: TODAY };
const PHYSIO_SUMMARY = 'Add the task "Book the physio" on Wed 10 Mar';

/** A round in which the model calls a tool once for each input. */
const calls = (tool: string, ...inputs: object[]): ScriptedStep => ({
  toolRequests: inputs.map((input, index) => ({ id: `${index}`, tool, input })),
});
/** A round in which the model asks for a new task for each input. */
const proposes = (...inputs: NewTask[]): ScriptedStep => calls("create_task", ...inputs);
const SAYS_SO: ScriptedStep = { text: ["It waits for your yes."] };

/** A database with a deliverable, and a task on today's list already. */
function filledDatabase(): Db {
  const db = openTestDatabase();
  db.insert(goals).values({ title: "Run a half marathon", targetDate: "2027-06-01" }).run();
  db.insert(deliverables)
    .values({ goalId: 1, title: "Run 10 km", startDate: "2027-03-01", dueDate: "2027-04-15" })
    .run();
  db.insert(tasks).values({ title: "Stretch", day: TODAY, position: 0 }).run();
  return db;
}

/** A goal with an open deliverable, an achieved one with a finished deliverable, and a dropped one. */
function goalsDatabase(): Db {
  const db = openTestDatabase();
  db.insert(goals)
    .values([
      { title: "Run a half marathon", targetDate: "2027-06-01" },
      // Finished today, since an earlier day would have the question itself save snapshots.
      { title: "Learn to sail", targetDate: "2027-08-01", achievedOn: TODAY },
      { title: "Learn the ukulele", targetDate: "2027-09-01", droppedAt: TEST_NOW.toISOString() },
    ])
    .run();
  const dates = { startDate: "2027-03-01", dueDate: "2027-04-15" };
  db.insert(deliverables)
    .values([
      { goalId: 1, title: "Run 10 km", ...dates },
      { goalId: 2, title: "Rig a boat", ...dates, finishedOn: TODAY },
    ])
    .run();
  return db;
}

async function appWith(steps: ScriptedStep[], now = () => TEST_NOW, filled = filledDatabase()) {
  const model = createScriptedModel(steps);
  const { app, db } = await buildTestApp({ db: filled, model, now });
  return { app, db, model };
}

/** Every table but those of the chat. */
function readPlans(db: Db) {
  const {
    conversations: _conversations,
    conversationMessages: _messages,
    chatChanges: _changes,
    chatUndoRecords: _records,
    tokenUses: _uses,
    ...rest
  } = readEveryTable(db);
  return rest;
}

const post = (app: FastifyInstance, url: string, payload: object) =>
  app.inject({ method: "POST", url, payload });
const ask = (app: FastifyInstance, conversationId?: number) =>
  post(app, "/api/chat", { question: "Add a task.", conversationId });
const decide = (
  app: FastifyInstance,
  action: "confirm" | "cancel" | "undo",
  turn = 1,
  conversationId = 1,
) => post(app, `/api/chat/changes/${action}`, { conversationId, turn });
const read = async (app: FastifyInstance, url: string) =>
  (await app.inject({ method: "GET", url })).json();

/** The answer of a turn, as the API gives it. */
async function answerOf(app: FastifyInstance, turn = 1) {
  const { messages } = await read(app, "/api/conversations/1");
  return messages.find(
    (message: { turn: number; from: string }) => message.turn === turn && message.from === "enzo",
  );
}

const titlesOn = async (app: FastifyInstance, day: string) =>
  (await read(app, `/api/tasks?day=${day}`)).map(({ title }: { title: string }) => title);

/** A change as the API gives it. Every one that is confirmed here has a record. */
const change = (id: number, summary: string, state: string) => ({
  id,
  summary,
  state,
  ...(state === "confirmed" ? { canUndo: true } : {}),
});
const NOTHING_WAITS = { error: "Nothing is waiting for your answer.", code: "conflict" };
const NOTHING_TO_UNDO = { error: "There is nothing to undo.", code: "conflict" };

/** Turns the AI off, and has the month cost more than its limit. */
function stopTheChat(db: Db): void {
  setSetting(db, "use-ai", "off");
  setSetting(db, "ai-monthly-limit", "1");
  addTokenUse(db, {
    calledAt: TEST_NOW.toISOString(),
    model: "Claude (claude-sonnet-5-6)",
    tokensIn: 5_000_000,
    tokensOut: 0,
  });
}

describe("a proposed task", () => {
  it("is saved on the answer and waits, and isn't on its day's list", async () => {
    const { app, model } = await appWith([proposes(PHYSIO), SAYS_SO]);
    const response = await ask(app);

    const changes = [change(1, PHYSIO_SUMMARY, "waiting")];
    const events = response.body
      .split("\n\n")
      .filter((block) => block !== "")
      .map((block) => JSON.parse(block.slice("data: ".length)));
    expect(events.slice(1)).toEqual([
      { type: "status", text: "Proposing a new task" },
      { type: "text", text: "It waits for your yes." },
      { type: "done", message: { from: "enzo", text: "It waits for your yes.", changes } },
    ]);
    expect(model.requests[1]?.conversation.at(-1)).toEqual({
      from: "tools",
      results: [
        {
          requestId: "0",
          text: "Proposed. Nothing is changed until John confirms it.",
          failed: false,
        },
      ],
    });
    expect(await answerOf(app)).toMatchObject({ state: "finished", source: null, changes });
    expect(await titlesOn(app, TODAY)).toEqual(["Stretch"]);
    await app.close();
  });

  it("is refused for a frozen day, which the model reads, and the answer has no change", async () => {
    const { app, db, model } = await appWith([
      proposes({ title: "Book the physio", day: "2027-03-08" }),
      { text: ["That day is frozen."] },
    ]);
    await ask(app);

    expect(model.requests[1]?.conversation.at(-1)).toEqual({
      from: "tools",
      results: [{ requestId: "0", text: "That day is frozen.", failed: true }],
    });
    const answer = await answerOf(app);
    expect(answer.state).toBe("finished");
    expect(answer).not.toHaveProperty("changes");
    expect(readEveryTable(db)).toMatchObject({ chatChanges: [] });
    await app.close();
  });

  it("isn't kept by an answer that failed", async () => {
    const { app, db } = await appWith([proposes(PHYSIO), { text: ["It"], stop: "cut_off" }]);
    await ask(app);

    expect(await answerOf(app)).toMatchObject({ state: "failed", text: "It" });
    expect(readEveryTable(db)).toMatchObject({ chatChanges: [] });
    await app.close();
  });

  it("isn't kept by an answer that was stopped", async () => {
    const { app, db } = await appWith([proposes(PHYSIO), { text: ["It waits"], waits: true }]);
    const payload = { question: "Add a task." };
    const response = await app.inject({
      method: "POST",
      url: "/api/chat",
      payload,
      payloadAsStream: true,
    });
    let received = "";
    response.stream().on("data", (chunk) => {
      received += chunk;
    });
    await vi.waitFor(() => expect(received).toContain("It waits"));
    response.raw.res.destroy();

    await vi.waitFor(async () => expect(await answerOf(app)).toMatchObject({ state: "stopped" }));
    expect(readEveryTable(db)).toMatchObject({ chatChanges: [] });
    await app.close();
  });

  it("is cancelled by the next question, and the model is told so", async () => {
    const { app, db, model } = await appWith([proposes(PHYSIO), SAYS_SO, { text: ["Yes."] }]);
    await ask(app);
    await ask(app, 1);

    expect((await answerOf(app)).changes).toEqual([change(1, PHYSIO_SUMMARY, "cancelled")]);
    expect(readEveryTable(db)).toMatchObject({
      chatChanges: [{ decidedAt: TEST_NOW.toISOString() }],
    });
    expect(model.requests[2]?.conversation).toEqual([
      { from: "john", text: "Add a task." },
      {
        from: "enzo",
        text: `It waits for your yes.\n\n[Proposed: ${PHYSIO_SUMMARY}. John cancelled it.]`,
        toolRequests: [],
      },
      { from: "john", text: "Add a task." },
    ]);
    expect((await decide(app, "confirm")).statusCode).toBe(409);
    await app.close();
  });

  it("is saved as cancelled when the next question came before its answer had ended", async () => {
    const scripted = createScriptedModel([proposes(PHYSIO), SAYS_SO, { text: ["Two."] }]);
    let goOn = () => {};
    const gate = new Promise<void>((resolve) => {
      goOn = resolve;
    });
    const model: ChatModel = {
      ...scripted,
      async *answer(request, signal) {
        const parts = scripted.answer(request, signal);
        if (scripted.requests.length === 2) {
          await gate;
        }
        yield* parts;
      },
    };
    const { app } = await buildTestApp({ db: filledDatabase(), model });
    const first = ask(app).then((response) => response);
    await vi.waitFor(() => expect(scripted.requests).toHaveLength(2));
    await ask(app, 1);
    goOn();
    await first;

    expect((await answerOf(app)).changes).toEqual([change(1, PHYSIO_SUMMARY, "cancelled")]);
    const confirmed = await decide(app, "confirm");
    expect(confirmed.statusCode).toBe(409);
    expect(confirmed.json()).toEqual(NOTHING_WAITS);
    expect(await titlesOn(app, TODAY)).toEqual(["Stretch"]);
    await app.close();
  });
});

describe("POST /api/chat/changes/confirm", () => {
  it.each<[string, NewTask]>([
    ["for today", PHYSIO],
    // It is open until noon, and the task is carried over at once.
    ["for yesterday", { title: "Book the physio", day: YESTERDAY }],
    ["with no day", { title: "Book the physio" }],
    ["under a deliverable", { ...PHYSIO, deliverableId: 1 }],
  ])("adds a task %s just as POST /api/tasks does, and only once", async (_what, input) => {
    const { app, db } = await appWith([proposes(input), SAYS_SO]);
    await ask(app);
    const response = await decide(app, "confirm");

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([change(1, expect.any(String) as never, "confirmed")]);
    expect((await answerOf(app)).changes).toEqual(response.json());

    const byHand = await buildTestApp({ db: filledDatabase() });
    expect((await post(byHand.app, "/api/tasks", input)).statusCode).toBe(201);
    for (const query of [`day=${TODAY}`, "unplanned=true", "deliverableId=1"]) {
      const url = `/api/tasks?${query}`;
      expect(await read(app, url)).toEqual(await read(byHand.app, url));
    }
    const { tasks, taskMoves } = readEveryTable(db);
    expect(tasks).toHaveLength(2);
    expect({ tasks, taskMoves }).toEqual({
      tasks: readEveryTable(byHand.db).tasks,
      taskMoves: readEveryTable(byHand.db).taskMoves,
    });

    const again = await decide(app, "confirm");
    expect(again.statusCode).toBe(409);
    expect(again.json()).toEqual(NOTHING_WAITS);
    expect(readEveryTable(db).tasks).toHaveLength(2);
    await app.close();
    await byHand.app.close();
  });

  it("adds every task of the answer in order, with the AI off and the limit reached", async () => {
    const { app, db } = await appWith([
      proposes(PHYSIO, { title: "Buy new shoes", day: TODAY }),
      SAYS_SO,
    ]);
    await ask(app);
    stopTheChat(db);
    const response = await decide(app, "confirm");

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([
      change(1, PHYSIO_SUMMARY, "confirmed"),
      change(2, 'Add the task "Buy new shoes" on Wed 10 Mar', "confirmed"),
    ]);
    expect(await titlesOn(app, TODAY)).toEqual(["Stretch", "Book the physio", "Buy new shoes"]);
    await app.close();
  });

  it("adds none when one is refused, and all of them still wait", async () => {
    const { app, db } = await appWith([proposes(PHYSIO, { ...PHYSIO, deliverableId: 1 }), SAYS_SO]);
    await ask(app);
    await app.inject({ method: "DELETE", url: "/api/deliverables/1" });
    const before = readEveryTable(db);
    const response = await decide(app, "confirm");

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({
      error: "There is no deliverable with that number.",
      code: "conflict",
    });
    expect(readEveryTable(db)).toEqual(before);
    expect((await answerOf(app)).changes).toMatchObject([
      { state: "waiting" },
      { state: "waiting" },
    ]);
    await app.close();
  });

  it("is refused once the day is frozen, after catching up on what is due", async () => {
    let now = TEST_NOW;
    const { app, db } = await appWith(
      [proposes({ title: "Book the physio", day: YESTERDAY }), SAYS_SO],
      () => now,
    );
    db.insert(tasks).values({ title: "Run 4 km", day: YESTERDAY, position: 0 }).run();
    await ask(app);
    now = new Date(2027, 2, 10, 12, 0);
    const response = await decide(app, "confirm");

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: "That day is frozen.", code: "day_frozen" });
    expect(readEveryTable(db).snapshots).toHaveLength(1);
    await app.close();
  });

  it("answers 500 to a surprise, and logs nothing of the task", async () => {
    let logged = "";
    const write = (line: string) => {
      logged += line;
    };
    const model = createScriptedModel([proposes(PHYSIO), SAYS_SO]);
    const logger = { level: "trace", stream: { write } };
    const { app, db } = await buildTestApp({ db: filledDatabase(), model, logger });
    await ask(app);
    db.$client.exec(
      "create trigger made_up before insert on tasks begin select raise(abort, 'made up'); end",
    );
    const response = await decide(app, "confirm");

    expect(response.statusCode).toBe(500);
    expect(ApiErrorSchema.parse(response.json()).error).toBe("Something went wrong on the server.");
    expect(logged).toContain("A proposed change couldn't be saved");
    expect(logged).not.toContain("physio");
    await app.close();
  });
});

describe("POST /api/chat/changes/cancel", () => {
  it("adds no task, also with the AI off", async () => {
    const { app, db } = await appWith([proposes(PHYSIO), SAYS_SO]);
    await ask(app);
    setSetting(db, "use-ai", "off");
    const response = await decide(app, "cancel");

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([change(1, PHYSIO_SUMMARY, "cancelled")]);
    expect((await answerOf(app)).changes).toEqual(response.json());
    expect(await titlesOn(app, TODAY)).toEqual(["Stretch"]);
    expect((await decide(app, "confirm")).json()).toEqual(NOTHING_WAITS);
    await app.close();
  });
});

describe("a proposed change to a goal or a deliverable", () => {
  const SAILING = { title: "Join a club", startDate: TODAY, dueDate: "2027-05-01" };

  it.each<{
    what: string;
    tool: string;
    input: object;
    summary: string;
    byHand: { method: "POST" | "PATCH"; url: string; payload?: object };
  }>([
    {
      what: "a new goal",
      tool: "create_goal",
      input: { title: "Read 12 books", why: "To slow down", targetDate: "2027-12-31" },
      summary: 'Add the goal "Read 12 books", for 31 Dec 2027',
      byHand: {
        method: "POST",
        url: "/api/goals",
        payload: { title: "Read 12 books", why: "To slow down", targetDate: "2027-12-31" },
      },
    },
    {
      what: "a goal's title",
      tool: "edit_goal",
      input: { id: 1, title: "Run a marathon" },
      summary: 'Rename the goal "Run a half marathon" to "Run a marathon"',
      byHand: { method: "PATCH", url: "/api/goals/1", payload: { title: "Run a marathon" } },
    },
    {
      what: "a goal's target date",
      tool: "edit_goal",
      input: { id: 1, targetDate: "2027-07-01" },
      summary: 'Move the goal "Run a half marathon" from 1 Jun 2027 to 1 Jul 2027',
      byHand: { method: "PATCH", url: "/api/goals/1", payload: { targetDate: "2027-07-01" } },
    },
    {
      what: "a goal to drop",
      tool: "drop_goal",
      input: { id: 1 },
      summary: 'Drop the goal "Run a half marathon"',
      byHand: { method: "POST", url: "/api/goals/1/drop" },
    },
    {
      what: "a goal to restore",
      tool: "restore_goal",
      input: { id: 3 },
      summary: 'Restore the goal "Learn the ukulele"',
      byHand: { method: "POST", url: "/api/goals/3/restore" },
    },
    {
      // Its goal isn't achieved any more.
      what: "a new deliverable",
      tool: "create_deliverable",
      input: { ...SAILING, goalId: 2 },
      summary:
        'Add the deliverable "Join a club" to the goal "Learn to sail", from 10 Mar to 1 May',
      byHand: { method: "POST", url: "/api/deliverables", payload: { ...SAILING, goalId: 2 } },
    },
    {
      what: "a deliverable's title",
      tool: "edit_deliverable",
      input: { id: 1, title: "Run 12 km" },
      summary: 'Rename the deliverable "Run 10 km" to "Run 12 km"',
      byHand: { method: "PATCH", url: "/api/deliverables/1", payload: { title: "Run 12 km" } },
    },
    {
      what: "a deliverable's due date",
      tool: "edit_deliverable",
      input: { id: 1, dueDate: "2027-04-30" },
      summary: 'Move the deliverable "Run 10 km" to 1 Mar until 30 Apr',
      byHand: { method: "PATCH", url: "/api/deliverables/1", payload: { dueDate: "2027-04-30" } },
    },
    {
      // The goal that it goes to isn't achieved any more.
      what: "a deliverable's goal",
      tool: "edit_deliverable",
      input: { id: 1, goalId: 2 },
      summary: 'Move the deliverable "Run 10 km" to the goal "Learn to sail"',
      byHand: { method: "PATCH", url: "/api/deliverables/1", payload: { goalId: 2 } },
    },
    {
      what: "a deliverable to finish, the last open one of its goal",
      tool: "finish_deliverable",
      input: { id: 1 },
      summary: 'Finish the deliverable "Run 10 km"',
      byHand: { method: "POST", url: "/api/deliverables/1/finish" },
    },
    {
      what: "a deliverable to reopen",
      tool: "reopen_deliverable",
      input: { id: 2 },
      summary: 'Reopen the deliverable "Rig a boat"',
      byHand: { method: "POST", url: "/api/deliverables/2/reopen" },
    },
  ])("waits, is made as the API makes it, and is undone: $what", async (row) => {
    const { app, db } = await appWith(
      [calls(row.tool, row.input), SAYS_SO],
      undefined,
      goalsDatabase(),
    );
    const before = readPlans(db);
    await ask(app);

    expect((await answerOf(app)).changes).toEqual([change(1, row.summary, "waiting")]);
    expect(readPlans(db)).toEqual(before);

    const confirmed = await decide(app, "confirm");
    expect(confirmed.json()).toEqual([change(1, row.summary, "confirmed")]);
    const byHand = await buildTestApp({ db: goalsDatabase() });
    expect((await byHand.app.inject(row.byHand)).statusCode).toBeLessThan(300);
    expect(readPlans(db)).toEqual(readPlans(byHand.db));
    expect(readPlans(db)).not.toEqual(before);

    const undone = await decide(app, "undo");
    expect(undone.json()).toEqual([change(1, row.summary, "undone")]);
    expect(readPlans(db)).toEqual(before);
    await app.close();
    await byHand.app.close();
  });

  it.each<{ what: string; tool: string; input: object; url: string; byHand: object; is: object }>([
    {
      what: "a goal",
      tool: "edit_goal",
      input: { id: 1, title: "Run a half marathon", why: null, targetDate: "2027-07-01" },
      url: "/api/goals/1",
      byHand: { title: "Run a marathon", why: "To feel strong" },
      is: { title: "Run a marathon", why: "To feel strong", targetDate: "2027-07-01" },
    },
    {
      what: "a deliverable",
      tool: "edit_deliverable",
      input: {
        id: 1,
        title: "Run 10 km",
        goalId: 1,
        startDate: "2027-03-01",
        dueDate: "2027-04-30",
        notes: null,
      },
      url: "/api/deliverables/1",
      byHand: { title: "Run 12 km", goalId: 2, startDate: "2027-03-08", notes: "By the river" },
      is: {
        title: "Run 12 km",
        goalId: 2,
        startDate: "2027-03-08",
        dueDate: "2027-04-30",
        notes: "By the river",
      },
    },
  ])("writes only what its summary names, when John edits $what while it waits", async (row) => {
    const { app } = await appWith(
      [calls(row.tool, row.input), SAYS_SO],
      undefined,
      goalsDatabase(),
    );
    await ask(app);
    await app.inject({ method: "PATCH", url: row.url, payload: row.byHand });

    expect((await decide(app, "confirm")).statusCode).toBe(200);
    expect(await read(app, row.url)).toMatchObject(row.is);
    await app.close();
  });

  const DATES = "The due date can't be before the start date";
  const NO_GOAL = "There is no goal with that number.";
  const NO_DELIVERABLE = "There is no deliverable with that number.";
  const NO_CHANGE = "That edit changes nothing.";

  it.each<[what: string, tool: string, input: object, says: string]>([
    [
      "a new deliverable due before it starts",
      "create_deliverable",
      { ...SAILING, goalId: 1, dueDate: YESTERDAY },
      DATES,
    ],
    [
      "both dates, the due one first",
      "edit_deliverable",
      { id: 1, startDate: TODAY, dueDate: YESTERDAY },
      DATES,
    ],
    [
      "a due date before the saved start",
      "edit_deliverable",
      { id: 1, dueDate: "2027-02-28" },
      DATES,
    ],
    ["an edit of no goal", "edit_goal", { id: 9, title: "Run" }, NO_GOAL],
    ["no goal to drop", "drop_goal", { id: 9 }, NO_GOAL],
    ["no goal to restore", "restore_goal", { id: 9 }, NO_GOAL],
    ["a deliverable of no goal", "create_deliverable", { ...SAILING, goalId: 9 }, NO_GOAL],
    ["a move to no goal", "edit_deliverable", { id: 1, goalId: 9 }, NO_GOAL],
    ["an edit of no deliverable", "edit_deliverable", { id: 9, title: "Run" }, NO_DELIVERABLE],
    ["no deliverable to finish", "finish_deliverable", { id: 9 }, NO_DELIVERABLE],
    ["no deliverable to reopen", "reopen_deliverable", { id: 9 }, NO_DELIVERABLE],
    ["a goal dropped already", "drop_goal", { id: 3 }, "That goal is dropped already."],
    ["a goal that isn't dropped", "restore_goal", { id: 1 }, "That goal isn't dropped."],
    [
      "a deliverable finished already",
      "finish_deliverable",
      { id: 2 },
      "That deliverable is finished already.",
    ],
    [
      "a deliverable that isn't finished",
      "reopen_deliverable",
      { id: 1 },
      "That deliverable isn't finished.",
    ],
    ["an empty edit of a goal", "edit_goal", { id: 1 }, NO_CHANGE],
    [
      "the saved values of a goal",
      "edit_goal",
      { id: 1, title: "Run a half marathon", why: null, targetDate: "2027-06-01" },
      NO_CHANGE,
    ],
    ["an empty edit of a deliverable", "edit_deliverable", { id: 1 }, NO_CHANGE],
    [
      "the saved values of a deliverable",
      "edit_deliverable",
      {
        id: 1,
        title: "Run 10 km",
        goalId: 1,
        startDate: "2027-03-01",
        dueDate: "2027-04-15",
        notes: null,
      },
      NO_CHANGE,
    ],
  ])("is refused, and the model reads why: %s", async (_what, tool, input, says) => {
    const { app, db, model } = await appWith(
      [calls(tool, input), { text: ["I can't."] }],
      undefined,
      goalsDatabase(),
    );
    await ask(app);

    expect(model.requests[1]?.conversation.at(-1)).toEqual({
      from: "tools",
      results: [{ requestId: "0", text: says, failed: true }],
    });
    expect(readEveryTable(db)).toMatchObject({ chatChanges: [] });
    await app.close();
  });
});

describe("POST /api/chat/changes/undo", () => {
  it.each<[string, NewTask]>([
    ["for today", PHYSIO],
    // Confirming it also carries it over.
    ["for yesterday", { title: "Book the physio", day: YESTERDAY }],
    ["with no day", { title: "Book the physio" }],
    ["under a deliverable", { ...PHYSIO, deliverableId: 1 }],
  ])("puts every row back after a task %s, with the chat stopped", async (_what, input) => {
    const { app, db } = await appWith([proposes(input), SAYS_SO]);
    await ask(app);
    stopTheChat(db);
    const before = readPlans(db);
    await decide(app, "confirm");
    expect(readPlans(db)).not.toEqual(before);
    const response = await decide(app, "undo");

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([change(1, expect.any(String) as never, "undone")]);
    expect((await answerOf(app)).changes).toEqual(response.json());
    expect(readPlans(db)).toEqual(before);
    await app.close();
  });

  it.each<{
    what: string;
    act: (app: FastifyInstance) => Promise<unknown>;
    at?: Date;
    title?: string;
  }>([
    {
      what: "was renamed",
      act: (app) =>
        app.inject({
          method: "PATCH",
          url: "/api/tasks/2",
          payload: { title: "Ring the physio" },
        }),
      title: "Ring the physio",
    },
    {
      what: "was deleted",
      act: (app) => app.inject({ method: "DELETE", url: "/api/tasks/2" }),
    },
    {
      what: "went to another day and back",
      act: async (app) => {
        for (const day of ["2027-03-11", TODAY]) {
          await app.inject({ method: "PATCH", url: "/api/tasks/2", payload: { day } });
        }
      },
    },
    {
      what: "was carried over",
      // Reading the export catches up, so that what the undo finds is read first.
      act: (app) => read(app, "/api/export"),
      at: new Date(2027, 2, 11, 9, 0),
    },
  ])("is refused and changes no row once the task $what", async ({ act, at, title }) => {
    let now = TEST_NOW;
    const { app, db } = await appWith([proposes(PHYSIO), SAYS_SO], () => now);
    await ask(app);
    await decide(app, "confirm");
    now = at ?? now;
    await act(app);
    const before = readEveryTable(db);
    const response = await decide(app, "undo");

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({
      error: `Can't undo: the task "${title ?? PHYSIO.title}" has changed since.`,
      code: "conflict",
    });
    expect(readEveryTable(db)).toEqual(before);
    await app.close();
  });

  const TOMORROW = "2027-03-11";
  const TOMORROW_AT_9 = new Date(2027, 2, 11, 9, 0);
  const SWIM = { title: "Swim 1 km", startDate: TODAY, dueDate: "2027-05-01" };
  const added = (goalId: number): [string, object] => ["/api/deliverables", { ...SWIM, goalId }];
  const finished = (id: number): [string, object] => [`/api/deliverables/${id}/finish`, {}];
  const reopened = (id: number): [string, object] => [`/api/deliverables/${id}/reopen`, {}];

  // The goals start as in goalsDatabase: the first is active, and the second achieved today.
  it.each<{
    what: string;
    first: [string, object][];
    tool: string;
    input: object;
    /** What John does by hand after the confirm, and then undoes at `at`, or on the same day. */
    later: [string, object][];
    at?: Date;
    achieved: (string | null)[];
  }>([
    {
      what: "a new deliverable of an achieved goal a day later",
      first: [],
      tool: "create_deliverable",
      input: { ...SWIM, goalId: 2 },
      later: [],
      at: TOMORROW_AT_9,
      achieved: [null, TODAY],
    },
    {
      what: "a new deliverable of an achieved goal, once the other one is finished again",
      first: [],
      tool: "create_deliverable",
      input: { ...SWIM, goalId: 2 },
      later: [reopened(2), finished(2)],
      at: TOMORROW_AT_9,
      achieved: [null, TOMORROW],
    },
    {
      what: "a reopening, once the other deliverable is finished again",
      first: [added(2), finished(3)],
      tool: "reopen_deliverable",
      input: { id: 2 },
      later: [reopened(3), finished(3)],
      at: TOMORROW_AT_9,
      achieved: [null, TOMORROW],
    },
    {
      what: "a move to an achieved goal, once the other one there is finished again",
      first: [],
      tool: "edit_deliverable",
      input: { id: 1, goalId: 2 },
      later: [reopened(2), finished(2)],
      at: TOMORROW_AT_9,
      achieved: [null, TOMORROW],
    },
    {
      what: "a finish, once the other deliverable is finished too",
      first: [added(1)],
      tool: "finish_deliverable",
      input: { id: 1 },
      later: [finished(3)],
      achieved: [null, TODAY],
    },
    {
      what: "a new deliverable, once the other one is finished",
      first: [],
      tool: "create_deliverable",
      input: { ...SWIM, goalId: 1 },
      later: [finished(1)],
      achieved: [TODAY, TODAY],
    },
    {
      what: "a reopening, once the other deliverable is reopened too",
      first: [added(2), finished(3)],
      tool: "reopen_deliverable",
      input: { id: 2 },
      later: [reopened(3)],
      achieved: [null, null],
    },
    {
      what: "a new deliverable of an achieved goal, once the other one is reopened",
      first: [],
      tool: "create_deliverable",
      input: { ...SWIM, goalId: 2 },
      later: [reopened(2)],
      achieved: [null, null],
    },
    {
      what: "a move, once the others of both goals are finished",
      first: [added(1), added(2)],
      tool: "edit_deliverable",
      input: { id: 1, goalId: 2 },
      later: [finished(3), finished(4)],
      achieved: [null, TODAY],
    },
  ])("leaves the achieved days that fit the deliverables after undoing $what", async (row) => {
    let now = TEST_NOW;
    const { app, db } = await appWith(
      [calls(row.tool, row.input), SAYS_SO],
      () => now,
      goalsDatabase(),
    );
    const send = async (requests: [string, object][]) => {
      for (const [url, payload] of requests) {
        expect((await post(app, url, payload)).statusCode).toBeLessThan(300);
      }
    };
    await send(row.first);
    await ask(app);
    await decide(app, "confirm");
    now = row.at ?? now;
    await send(row.later);

    expect((await decide(app, "undo")).statusCode).toBe(200);
    const achieved = readEveryTable(db).goals.map(({ achievedOn }) => achievedOn);
    expect(achieved.slice(0, 2)).toEqual(row.achieved);
    await app.close();
  });

  it.each<[string, (app: FastifyInstance, db: Db) => unknown]>([
    ["that waits", () => {}],
    ["that was cancelled", (app) => decide(app, "cancel")],
    [
      "that was undone already",
      async (app) => {
        await decide(app, "confirm");
        expect((await decide(app, "undo")).statusCode).toBe(200);
      },
    ],
    [
      "that was confirmed before there were records",
      async (app, db) => {
        await decide(app, "confirm");
        db.$client.exec("delete from chat_undo_records");
        expect((await answerOf(app)).changes).toEqual([
          { id: 1, summary: PHYSIO_SUMMARY, state: "confirmed" },
        ]);
      },
    ],
  ])("has nothing to undo for a change %s", async (_what, act) => {
    const { app, db } = await appWith([proposes(PHYSIO), SAYS_SO]);
    await ask(app);
    await act(app, db);
    const before = readEveryTable(db);
    const response = await decide(app, "undo");

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual(NOTHING_TO_UNDO);
    expect(readEveryTable(db)).toEqual(before);
    await app.close();
  });

  it("is told to the model with the next question", async () => {
    const { app, model } = await appWith([proposes(PHYSIO), SAYS_SO, { text: ["Yes."] }]);
    await ask(app);
    await decide(app, "confirm");
    await decide(app, "undo");
    await ask(app, 1);

    expect(model.requests[2]?.conversation[1]).toEqual({
      from: "enzo",
      text: `It waits for your yes.\n\n[Proposed: ${PHYSIO_SUMMARY}. John confirmed it, and then undid it.]`,
      toolRequests: [],
    });
    await app.close();
  });
});

describe.each(["confirm", "cancel", "undo"] as const)("every route: %s", (action) => {
  const nothing = action === "undo" ? NOTHING_TO_UNDO : NOTHING_WAITS;
  it.each([
    ["bad input", { conversationId: 1, turn: 0 }, 400, "invalid_input", expect.any(String)],
    [
      "a conversation that isn't there",
      { conversationId: 7, turn: 1 },
      404,
      "not_found",
      "There is no conversation with that number.",
    ],
    [
      "a turn that isn't there",
      { conversationId: 1, turn: 2 },
      404,
      "not_found",
      "There is no question with that number in this conversation.",
    ],
    ["an answer with no change", { conversationId: 1, turn: 1 }, 409, nothing.code, nothing.error],
  ])("refuses %s", async (_what, body, status, code, error) => {
    const { app } = await appWith([{ text: ["Two."] }]);
    await ask(app);
    const response = await post(app, `/api/chat/changes/${action}`, body);

    expect(response.statusCode).toBe(status);
    expect(ApiErrorSchema.parse(response.json())).toMatchObject({ code, error });
    await app.close();
  });
});
