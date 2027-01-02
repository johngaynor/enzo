import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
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
import { createLocalModel } from "../ai/model/local.ts";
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

/** The model on this Mac, with no file for its key. */
const GEMMA = {
  id: "made-up/gemma",
  name: "Gemma",
  address: "http://127.0.0.1:8000",
  keyFile: "/made-up/local-model-key",
};

/** The key that a call to a model was made with. */
const keySentIn = (init: RequestInit | undefined) =>
  new Headers(init?.headers as Record<string, string>)
    .get("authorization")
    ?.replace(/^Bearer /, "");

/** Picks the chat's model, as Settings does. */
const pickModel = (app: FastifyInstance, value: string) =>
  app.inject({ method: "PUT", url: "/api/settings/chat-model", payload: { value } });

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

/** What Anthropic streams for an answer of these blocks. The shapes are its own, with made-up content. */
function streamed(stopReason: string, ...blocks: object[]): Response {
  const events = [
    { type: "message_start", message: { usage: { input_tokens: 1, output_tokens: 1 } } },
    ...blocks.flatMap((block, index) => [
      { type: "content_block_start", index, content_block: block },
      { type: "content_block_stop", index },
    ]),
    { type: "message_delta", delta: { stop_reason: stopReason }, usage: { output_tokens: 1 } },
    { type: "message_stop" },
  ];
  return new Response(
    events.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join(""),
    { headers: { "content-type": "text/event-stream" } },
  );
}

/** A tool that any model may have. */
const readGoals = defineChatTool({
  name: "read_goals",
  description: "Reads made-up goals.",
  access: "read",
  data: "plans",
  input: z.strictObject({}),
  status: () => "Reading your goals",
  run: () => ({ text: "Learn to sail", source: "your goals" }),
});

/** A tool that no model that sends data out may have. */
const readHours = defineChatTool({
  name: "read_hours",
  description: "Reads made-up hours.",
  access: "read",
  data: "work",
  input: z.strictObject({}),
  status: () => "Reading your hours",
  run: () => ({ text: "40", source: "your hours" }),
});

/** Another that no model that sends data out may have. */
const readStress = defineChatTool({
  name: "read_stress",
  description: "Reads made-up stress check-ins.",
  access: "read",
  data: "mentals",
  input: z.strictObject({}),
  status: () => "Reading your stress",
  run: () => ({ text: "3", source: "your stress" }),
});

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

  it("offers the model its nineteen tools, and instructions with the day on its own clock", async () => {
    const now = new Date(2027, 3, 2, 9, 0);
    const model = createScriptedModel([{ text: ["Two."] }]);
    const { app } = await buildTestApp({ model, now: () => now });
    await app.inject({ method: "POST", url: "/api/chat", payload: HELLO });

    expect(model.requests[0]?.tools.map(({ name }) => name)).toEqual([
      "list_goals",
      "get_goal",
      "list_deadlines",
      "get_day",
      "create_goal",
      "edit_goal",
      "drop_goal",
      "restore_goal",
      "delete_goal",
      "create_deliverable",
      "edit_deliverable",
      "finish_deliverable",
      "reopen_deliverable",
      "delete_deliverable",
      "create_task",
      "edit_task",
      "complete_task",
      "reopen_task",
      "delete_task",
    ]);
    expect(model.requests[0]?.instructions).toBe(chatInstructions(now));
    expect(model.requests[0]?.instructions).toContain("Today is Fri 2 Apr, written 2027-04-02.");
    await app.close();
  });

  it.each([
    [
      "offers tools that read plans, work and Mentals to a model on the Mac Studio",
      false,
      ["read_goals", "read_hours", "read_stress"],
    ],
    ["offers only tools that read plans to a model that sends data out", true, ["read_goals"]],
  ])("%s", async (_what, sendsDataOut, offered) => {
    const scripted = createScriptedModel([{ text: ["Two."] }]);
    const { app } = await buildTestApp({
      model: { ...scripted, sendsDataOut },
      tools: [readGoals, readHours, readStress],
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
          expect.objectContaining({ openTasks: [{ id: 1, title: "Run 8 km", day: "2027-03-10" }] }),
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

    it("answers with the model on this Mac, and still refuses Claude", async () => {
      const asked: string[] = [];
      const { app, db, keyFile } = await buildTestApp({
        localModel: GEMMA,
        fetch: async (url) => {
          asked.push(String(url));
          return streamed("end_turn", { type: "text", text: "Two." });
        },
      });
      writeFileSync(keyFile, "sk-ant-made-up-key");
      setSetting(db, "ai-monthly-limit", "5");
      addTokenUse(db, {
        calledAt: TEST_NOW.toISOString(),
        model: "Claude (claude-sonnet-5-6)",
        tokensIn: 2_510_000,
        tokensOut: 0,
      });
      const ask = () => app.inject({ method: "POST", url: "/api/chat", payload: HELLO });
      const saved = () => {
        const { conversations, conversationMessages, tokenUses } = readEveryTable(db);
        return { conversations, conversationMessages, tokenUses };
      };

      expect((await pickModel(app, "local:made-up/gemma")).statusCode).toBe(200);
      const answer = await ask();
      expect(answer.statusCode).toBe(200);
      expect(eventsIn(answer.body).at(-1)).toEqual({
        type: "done",
        message: { from: "enzo", text: "Two." },
      });
      expect(asked).toEqual(["http://127.0.0.1:8000/v1/messages"]);

      expect((await pickModel(app, "claude-sonnet-5-6")).statusCode).toBe(200);
      const before = saved();
      const refused = await ask();
      expect(refused.statusCode).toBe(409);
      expect(ApiErrorSchema.parse(refused.json()).code).toBe("over_monthly_limit");
      expect(asked).toHaveLength(1);
      expect(saved()).toEqual(before);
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

  it.each<[kind: string, step: ScriptedStep, message: string, runsOnThisMac?: boolean]>([
    [
      "unreachable",
      { error: "unreachable" },
      "Can't reach the model. The rest of Enzo works as before.",
    ],
    [
      "unreachable",
      { text: ["3 of"], breaksOff: true },
      "Can't reach the model. The rest of Enzo works as before.",
    ],
    [
      "unreachable",
      { error: "unreachable" },
      "Can't reach the model on this Mac. Check that oMLX is running.",
      true,
    ],
    [
      "unreachable",
      { text: ["3 of"], breaksOff: true },
      "Can't reach the model on this Mac. Check that oMLX is running.",
      true,
    ],
    ["bad_key", { error: "bad_key" }, "The model didn't accept Enzo's key."],
    ["bad_key", { error: "bad_key" }, "The model on this Mac didn't accept its key.", true],
    ["over_limit", { error: "over_limit" }, "The model's usage limit has been reached."],
    ["refused", { stop: "refused" }, "The model declined to answer that."],
    ["cut_off", { text: ["3 of"], stop: "cut_off" }, "The answer was cut off."],
    [
      "too_many_rounds",
      { toolRequests: [{ id: "a", tool: "read_goals", input: {} }] },
      "Enzo stopped after 6 rounds without reaching an answer.",
    ],
    ["failed", {}, "Something went wrong on the server."],
  ])(
    "sends %s as its own event, and no finished answer",
    async (kind, step, message, runsOnThisMac = false) => {
      const model = { ...createScriptedModel([step]), runsOnThisMac };
      const { app } = await buildTestApp({ model });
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
    {
      which: "the local model",
      make: () => {
        let calls = 0;
        const model = createLocalModel(GEMMA, async () => {
          calls += 1;
          return Response.json({}, { status: 401 });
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
    runsOnThisMac: false,
  };
  const claude = {
    name: "Claude (claude-sonnet-5-6)",
    displayName: "Claude Sonnet 5.6",
    provider: "Anthropic",
    sendsDataOut: true,
    runsOnThisMac: false,
  };
  const models = [
    { id: "claude-sonnet-5-6", name: "Claude Sonnet 5.6" },
    { id: "claude-opus-5-6", name: "Claude Opus 5.6" },
    { id: "claude-haiku-5-5", name: "Claude Haiku 5.5" },
  ];

  it.each([
    { keyState: "present", inFile: KEY, says: claude },
    { keyState: "missing", inFile: undefined, says: standIn },
    { keyState: "unusable", inFile: `${KEY}\nmade-up-note`, says: standIn },
  ])("says which model answers with a key that is $keyState, and never the key", async (row) => {
    const keyFile = join(mkdtempSync(join(tmpdir(), "enzo-key-")), "anthropic-key");
    if (row.inFile !== undefined) {
      writeFileSync(keyFile, row.inFile);
    }
    const fetch = vi.fn<typeof globalThis.fetch>();
    const { app } = await buildTestApp({ keyFile, fetch });
    const response = await app.inject({ method: "GET", url: "/api/chat/status" });

    expect(response.statusCode).toBe(200);
    expect(fetch).not.toHaveBeenCalled();
    // The whole answer, so it holds nothing of what is in the file.
    expect(response.json()).toEqual({
      ...row.says,
      keyState: row.keyState,
      keyFile,
      models,
      canTranscribe: false,
    });
    await app.close();
  });

  describe("canTranscribe", () => {
    /** A folder with a made-up program and model, and a run that no status may need. */
    function whisperFiles() {
      const folder = mkdtempSync(join(tmpdir(), "enzo-whisper-"));
      const [bin, model] = [join(folder, "whisper-cli"), join(folder, "model.bin")];
      writeFileSync(bin, "");
      writeFileSync(model, "");
      const run = async () => {
        throw new Error("A status runs nothing");
      };
      return { folder, bin, model, missing: join(folder, "missing"), run };
    }

    const askStatus = async (app: FastifyInstance) =>
      (await app.inject({ method: "GET", url: "/api/chat/status" })).json().canTranscribe;

    type Files = ReturnType<typeof whisperFiles>;
    it.each<[what: string, pick: (files: Files) => { bin?: string; model?: string }, can: boolean]>(
      [
        ["both files are there", ({ bin, model }) => ({ bin, model }), true],
        ["no program is set", ({ model }) => ({ model }), false],
        ["no model is set", ({ bin }) => ({ bin }), false],
        ["the program is missing", ({ missing, model }) => ({ bin: missing, model }), false],
        ["the model is missing", ({ bin, missing }) => ({ bin, model: missing }), false],
        ["the model is a folder", ({ bin, folder }) => ({ bin, model: folder }), false],
      ],
    )("when %s", async (_what, pick, can) => {
      const files = whisperFiles();
      const { app } = await buildTestApp({ whisper: { ...pick(files), run: files.run } });

      expect(await askStatus(app)).toBe(can);
      await app.close();
    });

    it("turns false once the model's file is gone, with no restart", async () => {
      const { bin, model, run } = whisperFiles();
      const { app } = await buildTestApp({ whisper: { bin, model, run } });
      expect(await askStatus(app)).toBe(true);
      rmSync(model);

      expect(await askStatus(app)).toBe(false);
      await app.close();
    });
  });

  it("still names the stand-in after a model is picked with no key", async () => {
    const { app } = await buildTestApp();
    const picked = await pickModel(app, "claude-haiku-5-5");
    expect(picked.statusCode).toBe(200);

    const response = await app.inject({ method: "GET", url: "/api/chat/status" });
    expect(response.json()).toMatchObject(standIn);
    await app.close();
  });
});

describe("the model on this Mac", () => {
  it.each([
    { keyState: "present", inFile: "sk-ant-made-up-key" },
    { keyState: "missing", inFile: undefined },
  ])("answers the next question once picked, for free, with a key $keyState", async (row) => {
    const keyFile = join(mkdtempSync(join(tmpdir(), "enzo-key-")), "anthropic-key");
    if (row.inFile !== undefined) {
      writeFileSync(keyFile, row.inFile);
    }
    const asked: string[] = [];
    const { app, db } = await buildTestApp({
      keyFile,
      localModel: GEMMA,
      fetch: async (url) => {
        asked.push(String(url));
        return streamed(
          "end_turn",
          { type: "thinking", thinking: "A made-up thought.", signature: "made-up-signature" },
          { type: "text", text: "Two." },
        );
      },
    });
    const picked = await pickModel(app, "local:made-up/gemma");
    expect(picked.statusCode).toBe(200);
    expect(picked.json()).toEqual({ name: "chat-model", value: "local:made-up/gemma" });

    const status = await app.inject({ method: "GET", url: "/api/chat/status" });
    expect(status.json()).toMatchObject({
      name: "Local (made-up/gemma)",
      displayName: "Gemma",
      provider: null,
      sendsDataOut: false,
      runsOnThisMac: true,
      keyState: row.keyState,
    });

    const answer = await app.inject({ method: "POST", url: "/api/chat", payload: HELLO });
    expect(eventsIn(answer.body)).toEqual([
      { type: "conversation", id: 1, turn: 1 },
      { type: "text", text: "Two." },
      { type: "done", message: { from: "enzo", text: "Two." } },
    ]);
    expect(answer.body).not.toMatch(/made-up thought|made-up-signature/);
    expect(asked).toEqual(["http://127.0.0.1:8000/v1/messages"]);

    expect(readEveryTable(db).tokenUses).toEqual([
      expect.objectContaining({ model: "Local (made-up/gemma)", tokensIn: 1, tokensOut: 1 }),
    ]);
    const cost = await app.inject({ method: "GET", url: "/api/chat/cost" });
    expect(cost.json()).toEqual({ dollars: 0, unpricedModels: [] });
    await app.close();
  });

  it("is asked with the key that is in its file at each question, with no restart", async () => {
    const keyFile = join(mkdtempSync(join(tmpdir(), "enzo-key-")), "local-model-key");
    const sent: (string | undefined)[] = [];
    const { app } = await buildTestApp({
      localModel: { ...GEMMA, keyFile },
      fetch: async (_url, init) => {
        sent.push(keySentIn(init));
        return streamed("end_turn", { type: "text", text: "Two." });
      },
    });
    expect((await pickModel(app, "local:made-up/gemma")).statusCode).toBe(200);
    const ask = () => app.inject({ method: "POST", url: "/api/chat", payload: HELLO });

    await ask();
    writeFileSync(keyFile, "made-up-local-key\n");
    await ask();
    writeFileSync(keyFile, "made-up-newer-key\n");
    await ask();

    expect(sent).toEqual(["not-needed", "made-up-local-key", "made-up-newer-key"]);
    await app.close();
  });
});

describe("PUT and DELETE /api/chat/key", () => {
  const KEY = "sk-ant-made-up-key";

  const save = (app: FastifyInstance, key: unknown) =>
    app.inject({ method: "PUT", url: "/api/chat/key", payload: { key } });

  const remove = (app: FastifyInstance) => app.inject({ method: "DELETE", url: "/api/chat/key" });

  const ask = (app: FastifyInstance) =>
    app.inject({ method: "POST", url: "/api/chat", payload: HELLO });

  const saysTwo = () => streamed("end_turn", { type: "text", text: "Two." });

  const wideFile = (path: string) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, "sk-ant-made-up-key-that-is-older-and-longer\n");
    chmodSync(path, 0o644);
  };

  it.each<{ what: string; prepare: (keyFile: string) => void }>([
    { what: "there is no file", prepare: (keyFile) => mkdirSync(dirname(keyFile)) },
    { what: "there is no folder either", prepare: () => {} },
    { what: "the file is there for all to read", prepare: wideFile },
    { what: "half a save was left behind", prepare: (keyFile) => wideFile(`${keyFile}.new`) },
  ])("saves the key for John alone when $what", async ({ prepare }) => {
    const keyFile = join(mkdtempSync(join(tmpdir(), "enzo-key-")), "keys", "anthropic-key");
    prepare(keyFile);
    const { app } = await buildTestApp({ keyFile });
    const response = await save(app, KEY);

    expect(response.statusCode).toBe(204);
    expect(response.body).toBe("");
    expect(readFileSync(keyFile, "utf8")).toBe(KEY);
    expect(statSync(keyFile).mode & 0o777).toBe(0o600);
    expect(readdirSync(dirname(keyFile))).toEqual(["anthropic-key"]);
    await app.close();
  });

  it.each([
    ["an empty key", ""],
    ["a space inside", "sk-ant made-up-key"],
    ["a space before it", ` ${KEY}`],
    ["a line break after it", `${KEY}\n`],
    ["a letter that isn't ASCII", `${KEY}-ø`],
    ["513 characters", "k".repeat(513)],
    ["a number", 7],
  ])("refuses %s, and leaves the file as it was", async (_what, key) => {
    const { app, keyFile } = await buildTestApp();
    writeFileSync(keyFile, "sk-ant-made-up-old-key");
    const response = await save(app, key);

    expect(response.statusCode).toBe(400);
    const { code, issues } = ApiErrorSchema.parse(response.json());
    expect(code).toBe("invalid_input");
    expect(issues?.map(({ path }) => path)).toEqual(["/key"]);
    expect(readFileSync(keyFile, "utf8")).toBe("sk-ant-made-up-old-key");
    expect(readdirSync(dirname(keyFile))).toEqual(["anthropic-key"]);
    await app.close();
  });

  it("says that the key couldn't be saved, and leaves no copy of it behind", async () => {
    const { app, keyFile } = await buildTestApp();
    mkdirSync(keyFile);
    const response = await save(app, KEY);

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ error: "The key couldn't be saved.", code: "internal" });
    expect(readdirSync(dirname(keyFile))).toEqual(["anthropic-key"]);
    await app.close();
  });

  it("answers the next question with Claude and only the tools it may have, with no restart", async () => {
    const calls: { key: string | undefined; body: unknown }[] = [];
    const { app } = await buildTestApp({
      tools: [readHours],
      fetch: async (_url, init) => {
        calls.push({ key: keySentIn(init), body: JSON.parse(String(init?.body)) });
        return saysTwo();
      },
    });
    expect((await ask(app)).body).toContain("This is a scripted answer.");
    expect(calls).toEqual([]);

    expect((await save(app, KEY)).statusCode).toBe(204);

    const status = await app.inject({ method: "GET", url: "/api/chat/status" });
    expect(status.json()).toMatchObject({
      displayName: "Claude Sonnet 5.6",
      sendsDataOut: true,
      keyState: "present",
    });
    expect(eventsIn((await ask(app)).body).at(-1)).toEqual({
      type: "done",
      message: { from: "enzo", text: "Two." },
    });
    expect(calls.map(({ key }) => key)).toEqual([KEY]);
    expect(calls[0]?.body).not.toHaveProperty("tools");
    await app.close();
  });

  it("removes the key and half a save, and answers the next question by the script", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    const { app, keyFile } = await buildTestApp({ fetch });
    expect((await save(app, KEY)).statusCode).toBe(204);
    wideFile(`${keyFile}.new`);
    const response = await remove(app);

    expect(response.statusCode).toBe(204);
    expect(response.body).toBe("");
    expect(readdirSync(dirname(keyFile))).toEqual([]);
    const status = await app.inject({ method: "GET", url: "/api/chat/status" });
    expect(status.json()).toMatchObject({
      name: "Scripted stand-in",
      sendsDataOut: false,
      keyState: "missing",
    });
    expect((await ask(app)).body).toContain("This is a scripted answer.");
    expect(fetch).not.toHaveBeenCalled();
    await app.close();
  });

  it("has nothing to remove when there is no file", async () => {
    const { app, keyFile } = await buildTestApp();

    expect((await remove(app)).statusCode).toBe(204);
    expect(readdirSync(dirname(keyFile))).toEqual([]);
    await app.close();
  });

  it("says that the key couldn't be removed, and leaves what is there", async () => {
    const { app, keyFile } = await buildTestApp();
    mkdirSync(keyFile);
    const response = await remove(app);

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ error: "The key couldn't be removed.", code: "internal" });
    expect(readdirSync(dirname(keyFile))).toEqual(["anthropic-key"]);
    await app.close();
  });

  it.each<{
    what: string;
    change: (app: FastifyInstance) => ReturnType<typeof save>;
    /** The key that the question after it is sent with. Without one the script answers. */
    next: string[];
  }>([
    { what: "replaced", change: (app) => save(app, "made-up-key-b"), next: ["made-up-key-b"] },
    { what: "removed", change: remove, next: [] },
  ])("keeps the key that a question started with when it is $what meanwhile", async (row) => {
    const keys: (string | undefined)[] = [];
    let duringFirstCall = async () => {};
    const { app } = await buildTestApp({
      fetch: async (_url, init) => {
        keys.push(keySentIn(init));
        if (keys.length > 1) {
          return saysTwo();
        }
        await duringFirstCall();
        return streamed("tool_use", { type: "tool_use", id: "a", name: "list_goals", input: {} });
      },
    });
    duringFirstCall = async () => {
      expect((await row.change(app)).statusCode).toBe(204);
    };
    await save(app, "made-up-key-a");

    const during = (await ask(app)).body;
    expect(eventsIn(during).at(-1)).toMatchObject({ type: "done", message: { text: "Two." } });
    const after = (await ask(app)).body;
    expect(eventsIn(after).at(-1)?.type).toBe("done");
    expect(after.includes("This is a scripted answer.")).toBe(row.next.length === 0);
    expect(keys).toEqual(["made-up-key-a", "made-up-key-a", ...row.next]);
    await app.close();
  });

  it("keeps the model that a question started with, and asks the next one of the new pick", async () => {
    const asked: string[] = [];
    let duringFirstCall = async () => {};
    const { app, db } = await buildTestApp({
      fetch: async (_url, init) => {
        asked.push(JSON.parse(String(init?.body)).model);
        if (asked.length > 1) {
          return saysTwo();
        }
        await duringFirstCall();
        return streamed("tool_use", { type: "tool_use", id: "a", name: "list_goals", input: {} });
      },
    });
    duringFirstCall = async () => {
      expect((await pickModel(app, "claude-haiku-5-5")).statusCode).toBe(200);
    };
    await save(app, KEY);

    for (const _question of ["during the pick", "after it"]) {
      expect(eventsIn((await ask(app)).body).at(-1)?.type).toBe("done");
    }
    const models = ["claude-sonnet-5-6", "claude-sonnet-5-6", "claude-haiku-5-5"];
    expect(asked).toEqual(models);
    expect(readEveryTable(db).tokenUses.map(({ model }) => model)).toEqual(
      models.map((id) => `Claude (${id})`),
    );
    const status = await app.inject({ method: "GET", url: "/api/chat/status" });
    expect(status.json()).toMatchObject({
      name: "Claude (claude-haiku-5-5)",
      displayName: "Claude Haiku 5.5",
    });
    await app.close();
  });

  it("never gives a key back, in an answer or in the log", async () => {
    // Nothing else says any 6 characters of these.
    const saved = "Zq7vXw-41-Lm0Kp9";
    const refused = "Rt5bNc 83-Hj2Gd6";
    const unreadable = "Wf9kYs-27-Pv4Bx8";
    const unsaved = "Ux3mQz-65-Ct1Nj7";
    const asModel = "Ga8dTr-72-Xe5Lw3";
    const local = "Nb6hPy-58-Kd9Vs4";
    const localKeyFile = join(mkdtempSync(join(tmpdir(), "enzo-key-")), "local-model-key");
    writeFileSync(localKeyFile, local);
    const sent: (string | undefined)[] = [];
    let logged = "";
    const write = (line: string) => {
      logged += line;
    };
    const { app, keyFile } = await buildTestApp({
      logger: { level: "trace", stream: { write } },
      localModel: { ...GEMMA, keyFile: localKeyFile },
      fetch: async (_url, init) => {
        const key = keySentIn(init);
        sent.push(key);
        const error = { type: "authentication_error", message: `Made up, with ${key} in it.` };
        return Response.json({ type: "error", error }, { status: 401 });
      },
    });

    const answers = [
      await save(app, saved),
      await save(app, refused),
      // JSON.parse quotes what it can't read in its error.
      await app.inject({
        method: "PUT",
        url: "/api/chat/key",
        headers: { "content-type": "application/json" },
        payload: unreadable,
      }),
      await app.inject({ method: "GET", url: "/api/chat/status" }),
      await app.inject({ method: "GET", url: "/api/chat/cost" }),
      await ask(app),
      await pickModel(app, "claude-haiku-5-5"),
      // A key that was pasted in the wrong place.
      await pickModel(app, asModel),
      await app.inject({ method: "GET", url: "/api/settings" }),
      await app.inject({ method: "GET", url: "/api/chat/status" }),
    ];
    expect(answers.at(-1)?.json()).toMatchObject({ name: "Claude (claude-haiku-5-5)" });
    answers.push(
      await pickModel(app, "local:made-up/gemma"),
      await ask(app),
      await app.inject({ method: "GET", url: "/api/settings" }),
      await app.inject({ method: "GET", url: "/api/chat/status" }),
    );
    expect(answers.at(-1)?.json()).toMatchObject({ name: "Local (made-up/gemma)" });
    answers.push(await remove(app));
    mkdirSync(keyFile);
    answers.push(await save(app, unsaved), await remove(app));

    expect(answers.map(({ statusCode }) => statusCode)).toEqual([
      204, 400, 400, 200, 200, 200, 200, 400, 200, 200, 200, 200, 200, 200, 204, 500, 500,
    ]);
    expect(sent).toEqual([saved, local]);
    expect(logged).toContain("/api/chat/key");
    expect(logged).toContain('"errorCode":"EISDIR"');
    expect(logged).toContain("The key couldn't be removed");
    const everything = [logged, ...answers.map(({ body }) => body)].join("\n");
    const parts = [saved, refused, unreadable, unsaved, asModel, local].flatMap((key) =>
      Array.from({ length: key.length - 5 }, (_, start) => key.slice(start, start + 6)),
    );
    expect(parts.filter((part) => everything.includes(part))).toEqual([]);
    await app.close();
  });
});
