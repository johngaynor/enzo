import {
  ApiErrorSchema,
  type ChatEvent,
  ChatEventSchema,
  ConversationDetailSchema,
} from "@enzo/shared";
import type { FastifyInstance } from "fastify";
import { describe, expect, it, vi } from "vitest";
import { createAnthropicModel } from "../ai/model/anthropic.ts";
import type { ChatModel } from "../ai/model/model.ts";
import { createScriptedModel, type ScriptedStep } from "../ai/model/scripted.ts";
import { addAnswer, addConversation, addQuestion } from "../db/conversations.ts";
import { buildTestApp, TEST_NOW } from "../testApp.ts";

const HELLO = { question: "hello" };

/** What is saved of a conversation, as its own route gives it. */
async function messagesOf(app: FastifyInstance, id: number) {
  const response = await app.inject({ method: "GET", url: `/api/conversations/${id}` });
  return ConversationDetailSchema.parse(response.json()).messages;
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
    const text =
      "This is a scripted answer. No model is set up yet, so Enzo can't answer questions.";
    expect(events[0]).toEqual({ type: "conversation", id: 1 });
    expect(events.at(-1)).toEqual({ type: "done", message: { from: "enzo", text } });
    const pieces = events.slice(1, -1);
    expect(pieces.length).toBeGreaterThan(1);
    expect(pieces.map((event) => (event.type === "text" ? event.text : "")).join("")).toBe(text);
    await app.close();
  });

  it("gives the model the saved conversation in order, with the question last", async () => {
    const model = createScriptedModel([{ text: ["3 of 5 are finished."] }, { text: ["Two."] }]);
    const { app } = await buildTestApp({ model });
    for (const payload of [
      { question: "How close am I?" },
      { conversationId: 1, question: "What is left?" },
    ]) {
      const response = await app.inject({ method: "POST", url: "/api/chat", payload });
      expect(eventsIn(response.body)[0]).toEqual({ type: "conversation", id: 1 });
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
    ["unreachable", { error: "unreachable" }, "Enzo can't reach the model."],
    ["bad_key", { error: "bad_key" }, "The model didn't accept Enzo's key."],
    ["over_limit", { error: "over_limit" }, "The model's usage limit has been reached."],
    ["refused", { stop: "refused" }, "The model declined to answer this question."],
    [
      "cut_off",
      { text: ["3 of"], stop: "cut_off" },
      "The answer was cut off because it got too long.",
    ],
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
      { type: "conversation", id: 1 },
      { type: "error", kind, message: expect.any(String) },
    ]);
    expect(response.body).not.toContain(key);
    expect(logged).toContain("/api/chat");
    expect(logged).not.toContain(key);
    await app.close();
  });
});

describe("GET /api/chat/status", () => {
  const claude = createAnthropicModel({
    apiKey: "sk-ant-made-up-key",
    model: "made-up-model",
    fetch: async () => {
      throw new Error("Asking for the status never calls the model");
    },
  });

  it.each([
    ["the stand-in", undefined, { name: "Scripted stand-in", sendsDataOut: false }],
    ["Claude", claude, { name: "Claude (made-up-model)", sendsDataOut: true }],
  ])("says that %s answers, and nothing else", async (_what, model, status) => {
    const { app } = await buildTestApp({ model });
    const response = await app.inject({ method: "GET", url: "/api/chat/status" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(status);
    await app.close();
  });
});
