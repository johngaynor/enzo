import { ApiErrorSchema, type NewTask } from "@enzo/shared";
import type { FastifyInstance } from "fastify";
import { describe, expect, it, vi } from "vitest";
import type { ChatModel } from "../ai/model/model.ts";
import { createScriptedModel, type ScriptedStep } from "../ai/model/scripted.ts";
import { readEveryTable } from "../db/export.ts";
import type { Db } from "../db/open.ts";
import { deliverables, goals, taskMoves, tasks } from "../db/schema.ts";
import { setSetting } from "../db/settings.ts";
import { saveTaskDoneOn } from "../db/tasks.ts";
import { addTokenUse } from "../db/tokenUses.ts";
import { runCatchUp } from "../jobs/catchUp.ts";
import { buildTestApp, openTestDatabase, TEST_NOW } from "../testApp.ts";

const TODAY = "2027-03-10";
const YESTERDAY = "2027-03-09";
const FROZEN_DAY = "2027-03-08";
const PHYSIO: NewTask = { title: "Book the physio", day: TODAY };
const PHYSIO_SUMMARY = 'Add the task "Book the physio" on Wed 10 Mar';

type Request = { tool: string; input: object };

/** A round in which the model asks for each of these. */
const requests = (...asked: Request[]): ScriptedStep => ({
  toolRequests: asked.map((request, index) => ({ id: `${index}`, ...request })),
});
/** A round in which the model asks for a new task for each input. */
const proposes = (...inputs: NewTask[]): ScriptedStep =>
  requests(...inputs.map((input) => ({ tool: "create_task", input })));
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

/**
 * A database with a task of each kind to change, caught up on what is due, so that asking
 * a question changes no plan by itself.
 */
function databaseWithTasks(): Db {
  const db = openTestDatabase();
  db.insert(goals).values({ title: "Run a half marathon", targetDate: "2027-06-01" }).run();
  const dates = { goalId: 1, startDate: "2027-03-01", dueDate: "2027-04-15" };
  db.insert(deliverables)
    .values([
      { ...dates, title: "Run 10 km" },
      { ...dates, title: "Run 18 km" },
    ])
    .run();
  db.insert(tasks)
    .values([
      { title: "Long run", day: TODAY, deliverableId: 1, position: 0 },
      { title: "Stretch", day: TODAY, position: 1 },
      { title: "Buy shoes", day: YESTERDAY, doneOn: YESTERDAY, position: 0 },
      { title: "Book a massage", day: FROZEN_DAY, doneOn: FROZEN_DAY, position: 0 },
      { title: "Water the plants", day: TODAY, doneOn: TODAY, position: 2 },
      { title: "Call the bank", position: 0 },
    ])
    .run();
  const movedAt = new Date(2027, 2, 10, 0, 0).toISOString();
  db.insert(taskMoves)
    .values({ taskId: 2, fromDay: YESTERDAY, toDay: TODAY, reason: "carry_over", movedAt })
    .run();
  runCatchUp(db, TEST_NOW);
  return db;
}

/** Each change to a task of `databaseWithTasks` that the chat can propose, and its summary. */
const TASK_CHANGES: [string, Request, string][] = [
  [
    "a new title",
    { tool: "edit_task", input: { id: 1, title: "Short run" } },
    'Rename the task "Long run" to "Short run"',
  ],
  [
    "a later day",
    { tool: "edit_task", input: { id: 1, day: "2027-03-11" } },
    'Move the task "Long run" from Wed 10 Mar to Thu 11 Mar',
  ],
  [
    // It is open until noon, and the task is carried straight back.
    "yesterday as its day",
    { tool: "edit_task", input: { id: 1, day: YESTERDAY } },
    'Move the task "Long run" from Wed 10 Mar to Tue 9 Mar',
  ],
  [
    "no day any more",
    { tool: "edit_task", input: { id: 1, day: null } },
    'Move the task "Long run" from Wed 10 Mar to no day',
  ],
  [
    "a first day",
    { tool: "edit_task", input: { id: 6, day: TODAY } },
    'Move the task "Call the bank" from no day to Wed 10 Mar',
  ],
  [
    "a deliverable",
    { tool: "edit_task", input: { id: 2, deliverableId: 1 } },
    'Put the task "Stretch" under the deliverable "Run 10 km"',
  ],
  [
    "no deliverable any more",
    { tool: "edit_task", input: { id: 1, deliverableId: null } },
    'Take the task "Long run" out of the deliverable "Run 10 km"',
  ],
  [
    "a title, a day and a deliverable",
    {
      tool: "edit_task",
      input: { id: 1, title: "Short run", day: "2027-03-11", deliverableId: 2 },
    },
    'Rename the task "Long run" to "Short run", move it from Wed 10 Mar to Thu 11 Mar, and put it under the deliverable "Run 18 km"',
  ],
  [
    "done on today's list",
    { tool: "complete_task", input: { id: 1, day: TODAY } },
    'Mark the task "Long run" as done for Wed 10 Mar',
  ],
  [
    // It goes back to yesterday, as if never carried over.
    "done on yesterday's list",
    { tool: "complete_task", input: { id: 2, day: YESTERDAY } },
    'Mark the task "Stretch" as done for Tue 9 Mar',
  ],
  [
    "done on no list",
    { tool: "complete_task", input: { id: 6 } },
    'Mark the task "Call the bank" as done for Wed 10 Mar',
  ],
  [
    "open again on today's list",
    { tool: "reopen_task", input: { id: 5, day: TODAY } },
    'Reopen the task "Water the plants"',
  ],
  [
    // It is carried over at once.
    "open again on yesterday's list",
    { tool: "reopen_task", input: { id: 3, day: YESTERDAY } },
    'Reopen the task "Buy shoes"',
  ],
];

/** Makes a change to a task by its API route, and not by the chat. */
function changeByHand(app: FastifyInstance, { tool, input }: Request) {
  const { id, ...payload } = input as { id: number };
  const url = `/api/tasks/${id}`;
  return tool === "edit_task"
    ? app.inject({ method: "PATCH", url, payload })
    : post(app, `${url}/${tool === "complete_task" ? "complete" : "reopen"}`, payload);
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

async function appWith(steps: ScriptedStep[], now = () => TEST_NOW, filled = filledDatabase()) {
  const model = createScriptedModel(steps);
  const { app, db } = await buildTestApp({ db: filled, model, now });
  return { app, db, model };
}

/** An app that is asked for one change to a task, among those of `databaseWithTasks`. */
const appWithTasks = (request: Request) =>
  appWith([requests(request), SAYS_SO], undefined, databaseWithTasks());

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

  const FROZEN = "That day is frozen.";
  const NO_TASK = "There is no task with that number.";
  const NOT_ON_DAY = "That task isn't on that day's list.";

  it.each<[string, string, object, string]>([
    ["a new task on a frozen day", "create_task", { ...PHYSIO, day: FROZEN_DAY }, FROZEN],
    ["a move to a frozen day", "edit_task", { id: 1, day: FROZEN_DAY }, FROZEN],
    ["a move from a frozen day", "edit_task", { id: 4, day: TODAY }, FROZEN],
    ["an edit of no task", "edit_task", { id: 99, title: "Short run" }, NO_TASK],
    ["completing no task", "complete_task", { id: 99, day: TODAY }, NO_TASK],
    ["reopening no task", "reopen_task", { id: 99, day: TODAY }, NO_TASK],
    ["completing on a frozen day", "complete_task", { id: 1, day: FROZEN_DAY }, FROZEN],
    ["reopening one done on a frozen day", "reopen_task", { id: 4 }, FROZEN],
    ["completing on another list", "complete_task", { id: 1, day: YESTERDAY }, NOT_ON_DAY],
    ["reopening on another list", "reopen_task", { id: 5, day: YESTERDAY }, NOT_ON_DAY],
  ])(
    "is refused for %s, which the model reads, and the answer has no change",
    async (_what, tool, input, text) => {
      const { app, db, model } = await appWithTasks({ tool, input });
      const before = readPlans(db);
      await ask(app);

      expect(model.requests[1]?.conversation.at(-1)).toEqual({
        from: "tools",
        results: [{ requestId: "0", text, failed: true }],
      });
      const answer = await answerOf(app);
      expect(answer.state).toBe("finished");
      expect(answer).not.toHaveProperty("changes");
      expect(readEveryTable(db)).toMatchObject({ chatChanges: [] });
      expect(readPlans(db)).toEqual(before);
      await app.close();
    },
  );

  // The confirm would reopen it first, and then complete it for the other day.
  it.each<[string, number, string | undefined, string, string]>([
    ["today and is completed for yesterday", 2, YESTERDAY, "Stretch", "Wed 10 Mar"],
    ["yesterday and is completed for today", 3, TODAY, "Buy shoes", "Tue 9 Mar"],
    ["yesterday and is completed on no list", 3, undefined, "Buy shoes", "Tue 9 Mar"],
  ])(
    "only reopens a task that is done for %s in the same answer",
    async (_what, id, day, title, doneFor) => {
      const filled = databaseWithTasks();
      // Number 2 was carried over from yesterday, so it is on the lists of both days.
      saveTaskDoneOn(filled, 2, TODAY);
      const { app, db, model } = await appWith(
        [
          requests(
            { tool: "reopen_task", input: { id } },
            { tool: "complete_task", input: { id, day } },
          ),
          SAYS_SO,
        ],
        undefined,
        filled,
      );
      await ask(app);

      expect(model.requests[1]?.conversation.at(-1)).toMatchObject({
        results: [
          { failed: false },
          {
            text: `That task is done for ${doneFor} already. John has to confirm that it is reopened before you propose another day.`,
            failed: true,
          },
        ],
      });
      expect((await decide(app, "confirm")).json()).toEqual([
        change(1, `Reopen the task "${title}"`, "confirmed"),
      ]);
      expect(readPlans(db).tasks).toContainEqual(expect.objectContaining({ id, doneOn: null }));
      await app.close();
    },
  );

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

  it.each(TASK_CHANGES)(
    "gives a task %s just as its API route does, and not before",
    async (_what, request, summary) => {
      const { app, db } = await appWithTasks(request);
      const before = readPlans(db);
      await ask(app);

      expect((await answerOf(app)).changes).toEqual([change(1, summary, "waiting")]);
      expect(readPlans(db)).toEqual(before);

      const response = await decide(app, "confirm");
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual([change(1, summary, "confirmed")]);

      const byHand = await buildTestApp({ db: databaseWithTasks() });
      expect((await changeByHand(byHand.app, request)).statusCode).toBe(200);
      expect(readPlans(db)).not.toEqual(before);
      expect(readPlans(db)).toEqual(readPlans(byHand.db));
      await app.close();
      await byHand.app.close();
    },
  );

  it("moves a task and completes it in one answer, when the complete has no day", async () => {
    const { app } = await appWith(
      [
        requests(
          { tool: "edit_task", input: { id: 1, day: "2027-03-11" } },
          { tool: "complete_task", input: { id: 1 } },
        ),
        SAYS_SO,
      ],
      undefined,
      databaseWithTasks(),
    );
    await ask(app);

    expect((await decide(app, "confirm")).statusCode).toBe(200);
    expect(await read(app, "/api/tasks?day=2027-03-11")).toMatchObject([
      { title: "Long run", doneOn: TODAY },
    ]);
    await app.close();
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

describe("POST /api/chat/changes/undo", () => {
  it.each(TASK_CHANGES)(
    "puts every row back after giving a task %s",
    async (_what, request, summary) => {
      const { app, db } = await appWithTasks(request);
      await ask(app);
      const before = readPlans(db);
      await decide(app, "confirm");
      expect(readPlans(db)).not.toEqual(before);
      const response = await decide(app, "undo");

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual([change(1, summary, "undone")]);
      expect(readPlans(db)).toEqual(before);
      await app.close();
    },
  );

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
