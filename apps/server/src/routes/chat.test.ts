import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  ApiErrorSchema,
  type ChatCost,
  type ChatEvent,
  ChatEventSchema,
  ConversationDetailSchema,
} from "@enzo/shared";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { chatInstructions } from "../ai/instructions.ts";
import { createAnthropicModel } from "../ai/model/anthropic.ts";
import { chooseModel } from "../ai/model/choose.ts";
import type { ChatModel, ModelRequest } from "../ai/model/model.ts";
import { createScriptedModel, type ScriptedStep } from "../ai/model/scripted.ts";
import { defineChatTool } from "../ai/tools/tool.ts";
import { addAnswer, addConversation, addQuestion } from "../db/conversations.ts";
import { readEveryTable } from "../db/export.ts";
import { deliverables, goals, tasks } from "../db/schema.ts";
import { setSetting } from "../db/settings.ts";
import { addTokenUse } from "../db/tokenUses.ts";
import { runCatchUp } from "../jobs/catchUp.ts";
import { buildTestApp, openTestDatabase, TEST_NOW } from "../testApp.ts";

const HELLO = { question: "hello" };

/** What is saved of a conversation, as its own route gives it. */
async function messagesOf(app: FastifyInstance, id: number) {
  const response = await app.inject({ method: "GET", url: `/api/conversations/${id}` });
  return ConversationDetailSchema.parse(response.json()).messages;
}

/** What the last tools said, as the model got it, read back from their text. */
function lastResults(request: ModelRequest | undefined): unknown[] {
  const last = request?.conversation.at(-1);
  return last?.from === "tools" ? last.results.map(({ text }) => JSON.parse(text)) : [];
}

/** Reads a whole stream of server-sent events, and checks the shape of each. */
function eventsIn(body: string): ChatEvent[] {
  const blocks = body.split("\n\n");
  // Every event ends with a blank line, so nothing follows the last one.
  expect(blocks.pop()).toBe("");
  return blocks.map((block) => {
    expect(block).toMatch(/^data: /);
    return ChatEventSchema.parse(JSON.parse(block.slice("data: ".length)));
  });
}

describe("POST /api/chat", () => {
  it("streams the stand-in's answer when no model is set up", async () => {
    const { app } = await buildTestApp();
    const response = await app.inject({ method: "POST", url: "/api/chat", payload: HELLO });

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toMatch(/^text\/event-stream/);
    expect(response.headers["cache-control"]).toBe("no-cache");
    const events = eventsIn(response.body);
    expect(events[0]).toEqual({ type: "conversation", id: 1, turn: 1 });
    const pieces = events.slice(1, -1);
    expect(pieces.length).toBeGreaterThan(1);
    const text = pieces.map((event) => (event.type === "text" ? event.text : "")).join("");
    expect(text).toMatch(
      /^This is a scripted answer\. No model is set up yet, so Enzo can't answer questions\.\n\n/,
    );
    expect(events.at(-1)).toEqual({ type: "done", message: { from: "enzo", text } });
    await app.close();
  });

  it("gives the model the saved conversation in order, with the question last", async () => {
    const model = createScriptedModel([{ text: ["3 of 5 are finished."] }, { text: ["Two."] }]);
    const { app } = await buildTestApp({ model });
    for (const [payload, turn] of [
      [{ question: "How close am I?" }, 1],
      [{ conversationId: 1, question: "What is left?" }, 2],
    ] as const) {
      const response = await app.inject({ method: "POST", url: "/api/chat", payload });
      expect(eventsIn(response.body)[0]).toEqual({ type: "conversation", id: 1, turn });
    }

    expect(model.requests.map((request) => request.conversation)).toEqual([
      [{ from: "john", text: "How close am I?" }],
      [
        { from: "john", text: "How close am I?" },
        { from: "enzo", text: "3 of 5 are finished.", toolRequests: [] },
        { from: "john", text: "What is left?" },
      ],
    ]);
    await app.close();
  });

  it("offers the model its three tools, and instructions with the day on its own clock", async () => {
    const now = new Date(2027, 3, 2, 9, 0);
    const model = createScriptedModel([{ text: ["Two."] }]);
    const { app } = await buildTestApp({ model, now: () => now });
    await app.inject({ method: "POST", url: "/api/chat", payload: HELLO });

    expect(model.requests[0]?.tools.map(({ name }) => name)).toEqual([
      "list_goals",
      "get_goal",
      "get_day",
    ]);
    expect(model.requests[0]?.instructions).toBe(chatInstructions(now));
    expect(model.requests[0]?.instructions).toContain("Today is Fri 2 Apr, written 2027-04-02.");
    await app.close();
  });

  it.each([
    ["offers a tool that reads work to a model on the Mac Studio", false, ["read_hours"]],
    ["keeps a tool that reads work from a model that sends data out", true, []],
  ])("%s", async (_what, sendsDataOut, offered) => {
    const readHours = defineChatTool({
      name: "read_hours",
      description: "Reads made-up hours.",
      access: "read",
      data: "work",
      input: z.strictObject({}),
      status: () => "Reading your hours",
      run: () => ({ text: "40", source: "your hours" }),
    });
    const scripted = createScriptedModel([{ text: ["Two."] }]);
    const { app } = await buildTestApp({
      model: { ...scripted, sendsDataOut },
      tools: [readHours],
    });
    await app.inject({ method: "POST", url: "/api/chat", payload: HELLO });

    expect(scripted.requests).toHaveLength(1);
    expect(scripted.requests[0]?.tools.map(({ name }) => name)).toEqual(offered);
    await app.close();
  });

  it("answers from the tools, says which it read, and changes nothing but the chat's tables", async () => {
    const db = openTestDatabase();
    const title = "Run a half marathon";
    db.insert(goals).values({ title, targetDate: "2027-06-01" }).run();
    db.insert(deliverables)
      .values({ goalId: 1, title: "Run 10 km", startDate: "2027-03-01", dueDate: "2027-04-15" })
      .run();
    db.insert(tasks)
      .values({ title: "Run 8 km", deliverableId: 1, day: "2027-03-09", position: 0 })
      .run();
    // What the clock has made due is saved first, so that only the chat could write after it.
    runCatchUp(db, TEST_NOW);
    const readOtherTables = () => {
      const { conversations, conversationMessages, tokenUses, ...others } = readEveryTable(db);
      return others;
    };
    const before = readOtherTables();
    const model = createScriptedModel([
      { toolRequests: [{ id: "a", tool: "list_goals", input: {} }] },
      { toolRequests: [{ id: "b", tool: "get_goal", input: { id: 1 } }] },
      { text: ["0 of 1 is finished."] },
    ]);
    const { app } = await buildTestApp({ db, model });
    const response = await app.inject({ method: "POST", url: "/api/chat", payload: HELLO });

    expect(eventsIn(response.body)).toEqual([
      { type: "conversation", id: 1, turn: 1 },
      { type: "status", text: "Reading your goals" },
      { type: "status", text: "Reading Run a half marathon" },
      { type: "text", text: "0 of 1 is finished." },
      {
        type: "done",
        message: {
          from: "enzo",
          text: "0 of 1 is finished.",
          source: "From: your goals, and the deliverables of Run a half marathon",
        },
      },
    ]);
    expect(lastResults(model.requests[1])).toEqual([
      { goals: [expect.objectContaining({ id: 1, title, progress: "0 of 1" })] },
    ]);
    expect(lastResults(model.requests[2])).toEqual([
      expect.objectContaining({
        title,
        deliverables: [
          expect.objectContaining({ openTasks: [{ title: "Run 8 km", day: "2027-03-10" }] }),
        ],
      }),
    ]);
    expect(readOtherTables()).toEqual(before);
    expect((await messagesOf(app, 1)).at(-1)).toMatchObject({
      from: "enzo",
      source: "From: your goals, and the deliverables of Run a half marathon",
    });
    await app.close();
  });

  it("has a task left unfinished yesterday on today's list, though no job ran", async () => {
    const model = createScriptedModel([
      { toolRequests: [{ id: "a", tool: "get_day", input: { day: "2027-03-10" } }] },
      { text: ["One task."] },
    ]);
    const { app, db } = await buildTestApp({ model });
    db.insert(tasks).values({ title: "Run 8 km", day: "2027-03-09", position: 0 }).run();
    await app.inject({ method: "POST", url: "/api/chat", payload: HELLO });

    expect(lastResults(model.requests[1])).toEqual([
      {
        day: "2027-03-10",
        tasks: [expect.objectContaining({ title: "Run 8 km", timesCarriedOver: 1 })],
      },
    ]);
    await app.close();
  });

  it.each([
    ["finished", { text: ["3 of ", "5."] }, "3 of 5."],
    ["failed", { text: ["3 of"], stop: "cut_off" }, "3 of"],
  ] satisfies [string, ScriptedStep, string][])(
    "saves an answer that %s, and the tokens of its call",
    async (state, step, text) => {
      const model = createScriptedModel([{ ...step, tokensIn: 1200, tokensOut: 34 }]);
      const { app, db } = await buildTestApp({ model });
      await app.inject({ method: "POST", url: "/api/chat", payload: HELLO });

      expect(await messagesOf(app, 1)).toEqual([
        expect.objectContaining({ turn: 1, from: "john", text: "hello", state: null }),
        expect.objectContaining({ turn: 1, from: "enzo", text, state }),
      ]);
      expect(db.$client.prepare("select * from token_uses").all()).toEqual([
        {
          id: 1,
          called_at: TEST_NOW.getTime(),
          model: "Scripted stand-in",
          tokens_in: 1200,
          tokens_out: 34,
        },
      ]);
      await app.close();
    },
  );

  it("gives the model all 39 earlier turns, and refuses a question after 40", async () => {
    const model = createScriptedModel([{ text: ["The 40th."] }]);
    const { app, db } = await buildTestApp({ model });
    const { id } = addConversation(db, TEST_NOW.toISOString());
    for (let turn = 1; turn <= 39; turn += 1) {
      addQuestion(db, id, turn, `Question ${turn}`);
      addAnswer(db, id, turn, { text: `Answer ${turn}`, source: null, state: "finished" });
    }
    const ask = (question: string) =>
      app.inject({ method: "POST", url: "/api/chat", payload: { conversationId: id, question } });

    expect((await ask("Question 40")).statusCode).toBe(200);
    const given = model.requests[0]?.conversation ?? [];
    expect(given).toHaveLength(79);
    expect(given[0]).toEqual({ from: "john", text: "Question 1" });
    expect(given.at(-1)).toEqual({ from: "john", text: "Question 40" });

    const refused = await ask("Question 41");
    expect(refused.statusCode).toBe(409);
    expect(ApiErrorSchema.parse(refused.json())).toEqual({
      error: "This conversation has reached its limit of 40 questions. Start a new one to go on.",
      code: "conversation_full",
    });
    expect(model.requests).toHaveLength(1);
    expect(await messagesOf(app, id)).toHaveLength(80);
    await app.close();
  });

  it("answers 404 for a conversation that isn't there, and saves nothing", async () => {
    const model = createScriptedModel([{ text: ["Two."] }]);
    const { app, db } = await buildTestApp({ model });
    const payload = { conversationId: 7, question: "hello" };
    const response = await app.inject({ method: "POST", url: "/api/chat", payload });

    expect(response.statusCode).toBe(404);
    expect(ApiErrorSchema.parse(response.json()).code).toBe("not_found");
    expect(model.requests).toEqual([]);
    expect(db.$client.prepare("select * from conversation_messages").all()).toEqual([]);
    await app.close();
  });

  describe("with a monthly limit", () => {
    /** An app whose chat has cost some dollars this month, at $2 for each million tokens in. */
    async function appThatCost(dollars: number, limit: string, now = () => TEST_NOW) {
      const model = createScriptedModel([{ text: ["Two."] }]);
      const { app, db } = await buildTestApp({ model, now });
      addTokenUse(db, {
        calledAt: now().toISOString(),
        model: "Claude (claude-sonnet-5-6)",
        tokensIn: Math.round(dollars * 500_000),
        tokensOut: 0,
      });
      const setLimit = async (value: string) => {
        const url = "/api/settings/ai-monthly-limit";
        const response = await app.inject({ method: "PUT", url, payload: { value } });
        expect(response.statusCode).toBe(200);
      };
      await setLimit(limit);
      const ask = () => app.inject({ method: "POST", url: "/api/chat", payload: HELLO });
      return { app, db, model, setLimit, ask };
    }

    it.each([
      { how: "above", dollars: 5.02, shown: "$5.02" },
      { how: "exactly at", dollars: 5, shown: "$5.00" },
    ])("refuses a question when the cost is $how it, and saves nothing", async (row) => {
      const { app, db, model, ask } = await appThatCost(row.dollars, "5");
      const response = await ask();

      expect(response.statusCode).toBe(409);
      expect(ApiErrorSchema.parse(response.json())).toEqual({
        error: `The chat has reached its limit of $5.00 for this month. It has cost ${row.shown}. Change the limit in Settings.`,
        code: "over_monthly_limit",
      });
      expect(model.requests).toEqual([]);
      const { conversations, conversationMessages, tokenUses } = readEveryTable(db);
      expect({ conversations, conversationMessages }).toEqual({
        conversations: [],
        conversationMessages: [],
      });
      expect(tokenUses).toHaveLength(1);
      await app.close();
    });

    it.each([
      // It reads $5.00 once it is rounded.
      { what: "the cost is just under it", dollars: 4.999, limit: "5" },
      { what: "there is none", dollars: 5.02, limit: "off" },
    ])("answers when $what", async ({ dollars, limit }) => {
      const { app, model, ask } = await appThatCost(dollars, limit);

      expect((await ask()).statusCode).toBe(200);
      expect(model.requests).toHaveLength(1);
      await app.close();
    });

    it.each([
      { when: "the next month begins", nextMonth: true },
      { when: "the limit is raised above the cost", nextMonth: false },
    ])("answers again once $when", async ({ nextMonth }) => {
      let now = new Date(2027, 2, 31, 23, 59);
      const { app, model, setLimit, ask } = await appThatCost(5.02, "5", () => now);
      expect((await ask()).statusCode).toBe(409);

      if (nextMonth) {
        now = new Date(2027, 3, 1, 0, 0);
      } else {
        await setLimit("5.03");
      }

      expect((await ask()).statusCode).toBe(200);
      expect(model.requests).toHaveLength(1);
      await app.close();
    });
  });

  it("answers 500 when the question can't be saved, and doesn't log what it was", async () => {
    const lines: string[] = [];
    const logger = { level: "info", stream: { write: (line: string) => lines.push(line) } };
    const model = createScriptedModel([{ text: ["Two."] }]);
    const { app, db } = await buildTestApp({ model, logger });
    db.$client.exec("drop table conversation_messages");
    const payload = { question: "A made-up secret" };
    const response = await app.inject({ method: "POST", url: "/api/chat", payload });

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      error: "Something went wrong on the server.",
      code: "internal",
    });
    expect(model.requests).toEqual([]);
    expect(lines.join("")).toContain("A question couldn't be saved");
    expect(lines.join("")).not.toContain("made-up secret");
    await app.close();
  });

  it.each([
    ["a blank question", { question: " " }, "/question"],
    ["an id that no conversation has", { ...HELLO, conversationId: 0 }, "/conversationId"],
  ])("answers 400 to %s, and asks the model nothing", async (_what, payload, path) => {
    const model = createScriptedModel([{ text: ["Two."] }]);
    const { app } = await buildTestApp({ model });
    const response = await app.inject({ method: "POST", url: "/api/chat", payload });

    expect(response.statusCode).toBe(400);
    const body = ApiErrorSchema.parse(response.json());
    expect(body.code).toBe("invalid_input");
    expect(body.issues?.map((issue) => issue.path)).toEqual([path]);
    expect(model.requests).toEqual([]);
    await app.close();
  });

  it.each([
    [
      "unreachable",
      { error: "unreachable" },
      "Can't reach the model. The rest of Enzo works as before.",
    ],
    ["bad_key", { error: "bad_key" }, "The model didn't accept Enzo's key."],
    ["over_limit", { error: "over_limit" }, "The model's usage limit has been reached."],
    ["refused", { stop: "refused" }, "The model declined to answer that."],
    ["cut_off", { text: ["3 of"], stop: "cut_off" }, "The answer was cut off."],
    [
      "too_many_rounds",
      { toolRequests: [{ id: "a", tool: "read_goals", input: {} }] },
      "Enzo stopped after 6 rounds without reaching an answer.",
    ],
    ["failed", {}, "Something went wrong on the server."],
  ] satisfies [string, ScriptedStep, string][])(
    "sends %s as its own event, and no finished answer",
    async (kind, step, message) => {
      const { app } = await buildTestApp({ model: createScriptedModel([step]) });
      const response = await app.inject({ method: "POST", url: "/api/chat", payload: HELLO });

      expect(response.statusCode).toBe(200);
      const events = eventsIn(response.body);
      expect(events.at(-1)).toEqual({ type: "error", kind, message });
      expect(events.slice(1, -1).every((event) => event.type === "text")).toBe(true);
      await app.close();
    },
  );

  it.each<{ which: string; make: () => { model: ChatModel; calls: () => number } }>([
    {
      which: "the scripted stand-in",
      make: () => {
        const model = createScriptedModel([{ text: ["Two."] }]);
        return { model, calls: () => model.requests.length };
      },
    },
    {
      which: "Claude",
      make: () => {
        let calls = 0;
        const model = createAnthropicModel({
          apiKey: "sk-ant-made-up-key",
          model: "made-up-model",
          fetch: async () => {
            calls += 1;
            return Response.json({}, { status: 401 });
          },
        });
        return { model, calls: () => calls };
      },
    },
  ])("answers 409 while the AI is off, and saves and sends nothing to $which", async (row) => {
    const { model, calls } = row.make();
    const { app, db } = await buildTestApp({ model });
    const ask = () => app.inject({ method: "POST", url: "/api/chat", payload: HELLO });

    setSetting(db, "use-ai", "off");
    const refused = await ask();
    expect(refused.statusCode).toBe(409);
    expect(ApiErrorSchema.parse(refused.json())).toEqual({
      error: "The AI is off. Turn it on in Settings.",
      code: "ai_off",
    });
    expect(calls()).toBe(0);
    expect(readEveryTable(db)).toMatchObject({
      conversations: [],
      conversationMessages: [],
      tokenUses: [],
    });

    setSetting(db, "use-ai", "on");
    expect((await ask()).statusCode).toBe(200);
    expect(calls()).toBe(1);
    await app.close();
  });

  it.each<{ what: string; during: "tool" | "call"; calls: number; last: object; state: string }>([
    {
      what: "asks the model nothing more when the AI is turned off while a tool runs",
      during: "tool",
      calls: 1,
      last: { type: "error", kind: "ai_off", message: "The AI is off. Turn it on in Settings." },
      state: "failed",
    },
    {
      what: "finishes an answer when the AI is turned off after its last call has begun",
      during: "call",
      calls: 2,
      last: {
        type: "done",
        message: { from: "enzo", text: "Let me look.\n\nTwo.", source: "From: your goals" },
      },
      state: "finished",
    },
  ])("$what", async ({ during, calls, last, state }) => {
    const db = openTestDatabase();
    const turnOff = () => setSetting(db, "use-ai", "off");
    const readGoals = defineChatTool({
      name: "read_goals",
      description: "Reads made-up goals.",
      access: "read",
      data: "plans",
      input: z.strictObject({}),
      status: () => "Reading your goals",
      run: () => {
        if (during === "tool") {
          turnOff();
        }
        return { text: "Two", source: "your goals" };
      },
    });
    const scripted = createScriptedModel([
      { text: ["Let me look."], toolRequests: [{ id: "a", tool: "read_goals", input: {} }] },
      { text: ["Two."] },
    ]);
    const model: ChatModel = {
      ...scripted,
      answer: (request, signal) => {
        const parts = scripted.answer(request, signal);
        if (during === "call" && scripted.requests.length === 2) {
          turnOff();
        }
        return parts;
      },
    };
    const { app } = await buildTestApp({ db, model, tools: [readGoals] });
    const response = await app.inject({ method: "POST", url: "/api/chat", payload: HELLO });

    expect(response.statusCode).toBe(200);
    expect(eventsIn(response.body).at(-1)).toEqual(last);
    expect(scripted.requests).toHaveLength(calls);
    expect(readEveryTable(db).tokenUses).toHaveLength(calls);
    expect((await messagesOf(app, 1)).at(-1)).toMatchObject({ from: "enzo", state });
    await app.close();
  });

  it("stops the model and saves what it said when the client goes away in the middle", async () => {
    const scripted = createScriptedModel([{ text: ["3 of"], waits: true }]);
    let given: AbortSignal | undefined;
    const model: ChatModel = {
      ...scripted,
      answer: (request, signal) => {
        given = signal;
        return scripted.answer(request, signal);
      },
    };
    const { app } = await buildTestApp({ model });
    const response = await app.inject({
      method: "POST",
      url: "/api/chat",
      payload: HELLO,
      payloadAsStream: true,
    });
    let received = "";
    response.stream().on("data", (chunk) => {
      received += chunk;
    });
    await vi.waitFor(() => expect(received).toContain("3 of"));
    expect(given?.aborted).toBe(false);

    response.raw.res.destroy();

    await vi.waitFor(() => expect(given?.aborted).toBe(true));
    expect(scripted.requests).toHaveLength(1);
    await vi.waitFor(async () =>
      expect(await messagesOf(app, 1)).toEqual([
        expect.objectContaining({ from: "john", text: "hello" }),
        expect.objectContaining({ from: "enzo", text: "3 of", state: "stopped" }),
      ]),
    );
    await app.close();
  });

  it.each([
    [401, "authentication_error", "bad_key"],
    [400, "invalid_request_error", "failed"],
  ])("keeps the key out of the log and the answer after a %i", async (status, type, kind) => {
    const key = "sk-ant-made-up-key";
    const model = createAnthropicModel({
      apiKey: key,
      model: "made-up-model",
      fetch: async () =>
        Response.json(
          { type: "error", error: { type, message: `Made up, with ${key} in it.` } },
          { status },
        ),
    });
    let logged = "";
    const write = (line: string) => {
      logged += line;
    };
    const { app } = await buildTestApp({ model, logger: { level: "trace", stream: { write } } });
    const response = await app.inject({ method: "POST", url: "/api/chat", payload: HELLO });

    const events = eventsIn(response.body);
    expect(events).toEqual([
      { type: "conversation", id: 1, turn: 1 },
      { type: "error", kind, message: expect.any(String) },
    ]);
    expect(response.body).not.toContain(key);
    expect(logged).toContain("/api/chat");
    expect(logged).not.toContain(key);
    await app.close();
  });
});

describe("GET /api/chat/cost", () => {
  // Auckland is ahead of UTC, so a month that goes by UTC would begin and end later.
  beforeEach(() => {
    vi.stubEnv("TZ", "Pacific/Auckland");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const SONNET = "Claude (claude-sonnet-5-6)";
  const OPUS = "Claude (claude-opus-5-6)";
  const HAIKU = "Claude (claude-haiku-5-5)";
  // Each time has Auckland's own offset, since the table is made before the zone is set.
  const NOON = "2027-04-09T12:00:00+12:00";

  it.each<{
    what: string;
    calls: { at: string; model: string; tokensIn: number; tokensOut: number }[];
    cost: ChatCost;
  }>([
    { what: "nothing when no call was made", calls: [], cost: { dollars: 0, unpricedModels: [] } },
    {
      what: "the tokens at the server's own prices, and the model that has none",
      calls: [
        { at: NOON, model: SONNET, tokensIn: 120_000, tokensOut: 100_000 },
        { at: NOON, model: OPUS, tokensIn: 50_000, tokensOut: 100_000 },
        { at: NOON, model: HAIKU, tokensIn: 3_000_000, tokensOut: 1_000_000 },
        { at: NOON, model: "Claude (made-up)", tokensIn: 5_000, tokensOut: 50 },
      ],
      cost: { dollars: 4.24, unpricedModels: ["made-up"] },
    },
    {
      what: "only the calls of the month, by local time",
      calls: [
        { at: "2027-03-31T23:59:00+13:00", model: SONNET, tokensIn: 500_000, tokensOut: 0 },
        { at: "2027-04-01T00:00:00+13:00", model: SONNET, tokensIn: 1_000_000, tokensOut: 0 },
        { at: "2027-04-30T23:59:00+12:00", model: SONNET, tokensIn: 2_000_000, tokensOut: 0 },
        { at: "2027-05-01T00:00:00+12:00", model: SONNET, tokensIn: 4_000_000, tokensOut: 0 },
      ],
      cost: { dollars: 6, unpricedModels: [] },
    },
  ])("gives $what", async ({ calls, cost }) => {
    const { app, db } = await buildTestApp({ now: () => new Date(2027, 3, 10, 9, 0) });
    for (const { at, ...use } of calls) {
      addTokenUse(db, { calledAt: new Date(at).toISOString(), ...use });
    }
    const response = await app.inject({ method: "GET", url: "/api/chat/cost" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ...cost, dollars: expect.closeTo(cost.dollars, 10) });
    await app.close();
  });
});

describe("GET /api/chat/status", () => {
  const KEY = "sk-ant-made-up-key";
  const standIn = {
    name: "Scripted stand-in",
    displayName: "Scripted stand-in",
    provider: null,
    sendsDataOut: false,
  };
  const claude = {
    name: "Claude (claude-sonnet-5-6)",
    displayName: "Claude Sonnet 5.6",
    provider: "Anthropic",
    sendsDataOut: true,
  };

  it.each([
    { keyState: "present", inFile: KEY, says: claude },
    { keyState: "missing", inFile: undefined, says: standIn },
    { keyState: "unusable", inFile: `${KEY}\nmade-up-note`, says: standIn },
  ])("says which model answers with a key that is $keyState, and never the key", async (row) => {
    const keyFile = join(mkdtempSync(join(tmpdir(), "enzo-key-")), "anthropic-key");
    if (row.inFile !== undefined) {
      writeFileSync(keyFile, row.inFile);
    }
    const { model, keyState } = chooseModel({ keyFile, model: "claude-sonnet-5-6" });
    const answer = () => {
      throw new Error("Asking for the status never calls the model");
    };
    const { app } = await buildTestApp({ model: { ...model, answer }, keyState, keyFile });
    const response = await app.inject({ method: "GET", url: "/api/chat/status" });

    expect(response.statusCode).toBe(200);
    // The whole answer, so it holds nothing of what is in the file.
    expect(response.json()).toEqual({ ...row.says, keyState: row.keyState, keyFile });
    await app.close();
  });
});
