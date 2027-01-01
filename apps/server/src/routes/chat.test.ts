import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ApiErrorSchema, type ChatEvent, ChatEventSchema } from "@enzo/shared";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { chatInstructions } from "../ai/instructions.ts";
import { createAnthropicModel } from "../ai/model/anthropic.ts";
import type { ChatModel, ModelRequest } from "../ai/model/model.ts";
import { createScriptedModel, type ScriptedStep } from "../ai/model/scripted.ts";
import { defineChatTool } from "../ai/tools/tool.ts";
import { runMigrations } from "../db/migrate.ts";
import { openDatabase } from "../db/open.ts";
import { deliverables, goals, tasks } from "../db/schema.ts";
import { runCatchUp } from "../jobs/catchUp.ts";
import { buildTestApp, TEST_NOW } from "../testApp.ts";

const HELLO = { conversation: [], question: "hello" };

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

  it("answers from the tools, says which it read, and leaves the database file as it was", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "enzo-chat-")), "enzo.db");
    const db = openDatabase(path);
    runMigrations(db);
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
    const readFiles = () => [readFileSync(path), readFileSync(`${path}-wal`)];
    const before = readFiles();
    const model = createScriptedModel([
      { toolRequests: [{ id: "a", tool: "list_goals", input: {} }] },
      { toolRequests: [{ id: "b", tool: "get_goal", input: { id: 1 } }] },
      { text: ["0 of 1 is finished."] },
    ]);
    const { app } = await buildTestApp({ db, model });
    const response = await app.inject({ method: "POST", url: "/api/chat", payload: HELLO });

    expect(eventsIn(response.body)).toEqual([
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
    const after = readFiles();
    expect(after.map((bytes, index) => before[index]?.equals(bytes))).toEqual([true, true]);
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
