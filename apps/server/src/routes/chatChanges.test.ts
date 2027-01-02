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

/** A round in which the model asks for a new task for each input. */
const proposes = (...inputs: NewTask[]): ScriptedStep => ({
  toolRequests: inputs.map((input, index) => ({ id: `${index}`, tool: "create_task", input })),
});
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

async function appWith(steps: ScriptedStep[], now = () => TEST_NOW) {
  const model = createScriptedModel(steps);
  const { app, db } = await buildTestApp({ db: filledDatabase(), model, now });
  return { app, db, model };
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

describe("POST /api/chat/changes/undo", () => {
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
