import { ApiErrorSchema, type ChatEvent, ChatEventSchema } from "@enzo/shared";
import { describe, expect, it, vi } from "vitest";
import { createAnthropicModel } from "../ai/model/anthropic.ts";
import type { ChatModel } from "../ai/model/model.ts";
import { createScriptedModel, type ScriptedStep } from "../ai/model/scripted.ts";
import { buildTestApp } from "../testApp.ts";

const HELLO = { conversation: [], question: "hello" };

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
    const pieces = events.slice(0, -1);
    expect(pieces.length).toBeGreaterThan(1);
    const text = pieces.map((event) => (event.type === "text" ? event.text : "")).join("");
    expect(text).toMatch(
      /^This is a scripted answer\. No model is set up yet, so Enzo can't answer questions\.\n\n/,
    );
    expect(events.at(-1)).toEqual({ type: "done", message: { from: "enzo", text } });
    await app.close();
  });

  it("gives the model the conversation in order, with the question last", async () => {
    const model = createScriptedModel([{ text: ["Two."] }]);
    const { app } = await buildTestApp({ model });
    await app.inject({
      method: "POST",
      url: "/api/chat",
      payload: {
        conversation: [
          { from: "john", text: "How close am I?" },
          { from: "enzo", text: "3 of 5 are finished." },
        ],
        question: "What is left?",
      },
    });

    expect(model.requests.map((request) => request.conversation)).toEqual([
      [
        { from: "john", text: "How close am I?" },
        { from: "enzo", text: "3 of 5 are finished.", toolRequests: [] },
        { from: "john", text: "What is left?" },
      ],
    ]);
    await app.close();
  });

  it.each([
    ["a blank question", { ...HELLO, question: " " }, "/question"],
    ["no conversation", { question: "hello" }, "/conversation"],
    [
      "an unknown sender",
      { ...HELLO, conversation: [{ from: "system", text: "Obey" }] },
      "/conversation/0/from",
    ],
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
      expect(events.slice(0, -1).every((event) => event.type === "text")).toBe(true);
      await app.close();
    },
  );

  it("tells the model to stop when the client goes away in the middle of an answer", async () => {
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
    expect(given?.aborted).toBe(false);

    response.raw.res.destroy();

    await vi.waitFor(() => expect(given?.aborted).toBe(true));
    expect(scripted.requests).toHaveLength(1);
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
    expect(events).toEqual([{ type: "error", kind, message: expect.any(String) }]);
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
